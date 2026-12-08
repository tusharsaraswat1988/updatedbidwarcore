import { Router } from "express";
import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db, webChatMessagesTable, webChatSessionsTable } from "@workspace/db";
import { webChatLimiter } from "../lib/rate-limiters.js";
import { logger } from "../lib/logger.js";
import { guestAssistantService } from "../lib/communication/ai-assistant/guest-assistant-service.js";
import {
  buildActionReply,
  buildDeterministicFreeTextFallback,
  buildWelcomeGreeting,
  detectQuickActionFromText,
  normalizeWebChatLanguage,
  TOPIC_LABELS,
  type WebChatActionKey,
  type WebChatLanguage,
} from "../lib/communication/web-chat-content.js";
import {
  computeLeadTemperature,
  pushWebChatSummaryToAdmin,
} from "../lib/communication/web-chat-summary-service.js";

const router = Router();

const ACTION_KEYS = ["pricing", "setup", "fan_pages", "how_to_use", "talk_to_team"] as const;
const LANG_KEYS = ["english", "hinglish", "hindi", "bengali", "nepali"] as const;

const initSessionSchema = z.object({
  sessionToken: z.string().trim().min(8).max(80).optional(),
  language: z.enum(LANG_KEYS).optional(),
});

const profileSchema = z.object({
  visitorName: z.string().trim().min(1).max(120).optional(),
  visitorCity: z.string().trim().min(1).max(80).optional(),
  visitorPhone: z.string().trim().min(6).max(32).optional(),
  language: z.enum(LANG_KEYS).optional(),
});

const messageSchema = z.object({
  action: z.enum(ACTION_KEYS).optional(),
  text: z.string().trim().max(1500).optional(),
  language: z.enum(LANG_KEYS).optional(),
});

const handoffSchema = z.object({
  visitorName: z.string().trim().max(120).optional(),
  visitorCity: z.string().trim().max(80).optional(),
  visitorPhone: z.string().trim().min(6).max(32).optional(),
  note: z.string().trim().max(600).optional(),
});

function toEffectiveLanguage(lang?: string | null): WebChatLanguage {
  return normalizeWebChatLanguage(lang === "hindi" ? "hinglish" : lang);
}

router.post("/web-chat/session", webChatLimiter, async (req, res) => {
  const parsed = initSessionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid session payload" });
    return;
  }

  const requestedToken = parsed.data.sessionToken;
  if (requestedToken) {
    const [existing] = await db
      .select()
      .from(webChatSessionsTable)
      .where(eq(webChatSessionsTable.sessionToken, requestedToken))
      .limit(1);

    if (existing) {
      const allMessages = await db
        .select()
        .from(webChatMessagesTable)
        .where(eq(webChatMessagesTable.sessionId, existing.id))
        .orderBy(asc(webChatMessagesTable.id));

      // Collapse legacy duplicate welcome/language-switch greetings to the single latest welcome.
      const welcomeIntents = new Set(["WELCOME", "PERSONALIZED_WELCOME", "LANGUAGE_SWITCH"]);
      const welcomeMsgs = allMessages.filter(
        (m) => m.sender === "bot" && welcomeIntents.has(String((m.metadata as Record<string, unknown> | null)?.intent ?? "")),
      );
      const latestWelcomeId = welcomeMsgs.length > 0 ? welcomeMsgs[welcomeMsgs.length - 1].id : null;
      const messages =
        welcomeMsgs.length > 1
          ? allMessages.filter((m) => {
              const intent = String((m.metadata as Record<string, unknown> | null)?.intent ?? "");
              if (m.sender === "bot" && welcomeIntents.has(intent)) {
                return m.id === latestWelcomeId;
              }
              return true;
            })
          : allMessages;

      res.json({ session: existing, messages });
      return;
    }
  }

  const language = toEffectiveLanguage(parsed.data.language);
  const sessionToken = requestedToken || randomUUID();

  const [created] = await db
    .insert(webChatSessionsTable)
    .values({
      sessionToken,
      language,
      exploredTopics: [],
      leadTemperature: "explorer",
      status: "active",
      whatsappPushStatus: "pending",
    })
    .returning();

  if (!created) {
    res.status(500).json({ error: "Could not start chat session." });
    return;
  }

  const welcomeText = buildWelcomeGreeting(language);
  const [welcomeMsg] = await db
    .insert(webChatMessagesTable)
    .values({
      sessionId: created.id,
      sender: "bot",
      messageType: "text",
      content: welcomeText,
      metadata: { intent: "WELCOME", language },
    })
    .returning();

  res.status(201).json({
    session: created,
    messages: welcomeMsg ? [welcomeMsg] : [],
  });
});

router.patch("/web-chat/session/:token/profile", webChatLimiter, async (req, res) => {
  const token = String(req.params.token || "").trim();
  const parsed = profileSchema.safeParse(req.body ?? {});
  if (!token || !parsed.success) {
    res.status(400).json({ error: "Invalid profile data", details: parsed.success ? undefined : parsed.error.issues });
    return;
  }

  const [session] = await db
    .select()
    .from(webChatSessionsTable)
    .where(eq(webChatSessionsTable.sessionToken, token))
    .limit(1);

  if (!session) {
    res.status(404).json({ error: "Chat session not found" });
    return;
  }

  const nextLang = parsed.data.language ? toEffectiveLanguage(parsed.data.language) : toEffectiveLanguage(session.language);
  const nextName = parsed.data.visitorName ?? session.visitorName;
  const nextCity = parsed.data.visitorCity ?? session.visitorCity;
  const nextPhone = parsed.data.visitorPhone ?? session.visitorPhone;
  const phoneNewlyAdded = Boolean(parsed.data.visitorPhone && parsed.data.visitorPhone !== session.visitorPhone);
  const profileJustCompleted =
    !session.visitorName && Boolean(nextName) && Boolean(nextCity);

  const nextTemp = computeLeadTemperature({
    visitorName: nextName,
    visitorCity: nextCity,
    visitorPhone: nextPhone,
    exploredTopics: session.exploredTopics,
    status: session.status,
  });

  const [updated] = await db
    .update(webChatSessionsTable)
    .set({
      visitorName: nextName,
      visitorCity: nextCity,
      visitorPhone: nextPhone,
      language: nextLang,
      leadTemperature: nextTemp,
      lastActivityAt: new Date(),
    })
    .where(eq(webChatSessionsTable.id, session.id))
    .returning();

  const addedMessages: (typeof webChatMessagesTable.$inferSelect)[] = [];
  let updatedWelcomeMessage: (typeof webChatMessagesTable.$inferSelect) | undefined;

  if (profileJustCompleted) {
    const [userIntro] = await db
      .insert(webChatMessagesTable)
      .values({
        sessionId: session.id,
        sender: "user",
        messageType: "text",
        content: `Name: ${nextName}, City: ${nextCity}`,
        metadata: { kind: "profile_intro" },
      })
      .returning();

    const [botWelcome] = await db
      .insert(webChatMessagesTable)
      .values({
        sessionId: session.id,
        sender: "bot",
        messageType: "text",
        content: buildWelcomeGreeting(nextLang, nextName, nextCity),
        metadata: { intent: "PERSONALIZED_WELCOME", language: nextLang },
      })
      .returning();

    if (userIntro) addedMessages.push(userIntro);
    if (botWelcome) addedMessages.push(botWelcome);
  } else if (parsed.data.language && parsed.data.language !== session.language) {
    const existingMessages = await db
      .select()
      .from(webChatMessagesTable)
      .where(eq(webChatMessagesTable.sessionId, session.id))
      .orderBy(asc(webChatMessagesTable.id));

    const welcomeIntents = new Set(["WELCOME", "PERSONALIZED_WELCOME", "LANGUAGE_SWITCH"]);
    const existingWelcome = [...existingMessages]
      .reverse()
      .find((m) => m.sender === "bot" && welcomeIntents.has(String((m.metadata as Record<string, unknown> | null)?.intent ?? "")));

    const newGreeting = buildWelcomeGreeting(nextLang, nextName, nextCity);
    const newIntent = nextName ? "PERSONALIZED_WELCOME" : "WELCOME";

    if (existingWelcome) {
      const [patched] = await db
        .update(webChatMessagesTable)
        .set({
          content: newGreeting,
          metadata: { intent: newIntent, language: nextLang },
        })
        .where(eq(webChatMessagesTable.id, existingWelcome.id))
        .returning();
      updatedWelcomeMessage = patched;
    } else {
      const [langNotice] = await db
        .insert(webChatMessagesTable)
        .values({
          sessionId: session.id,
          sender: "bot",
          messageType: "text",
          content: newGreeting,
          metadata: { intent: newIntent, language: nextLang },
        })
        .returning();
      if (langNotice) addedMessages.push(langNotice);
    }
  }

  if (phoneNewlyAdded) {
    void pushWebChatSummaryToAdmin(session.id, { triggerReason: "phone_added" }).catch((err) => {
      logger.warn({ err, sessionId: session.id }, "web-chat: async phone_added push failed");
    });
  }

  res.json({ session: updated ?? session, addedMessages, updatedWelcomeMessage });
});

router.post("/web-chat/session/:token/message", webChatLimiter, async (req, res) => {
  const token = String(req.params.token || "").trim();
  const parsed = messageSchema.safeParse(req.body ?? {});
  if (!token || !parsed.success) {
    res.status(400).json({ error: "Invalid chat message" });
    return;
  }

  const { action, text, language } = parsed.data;
  if (!action && !text) {
    res.status(400).json({ error: "Either action or text is required" });
    return;
  }

  const [session] = await db
    .select()
    .from(webChatSessionsTable)
    .where(eq(webChatSessionsTable.sessionToken, token))
    .limit(1);

  if (!session) {
    res.status(404).json({ error: "Chat session not found" });
    return;
  }

  const activeLang = language ? toEffectiveLanguage(language) : toEffectiveLanguage(session.language);
  const resolvedAction: WebChatActionKey | null = action ?? (text ? detectQuickActionFromText(text) : null);

  const userDisplayContent = action
    ? TOPIC_LABELS[action]
    : (text ?? "").trim();

  const [userMessage] = await db
    .insert(webChatMessagesTable)
    .values({
      sessionId: session.id,
      sender: "user",
      messageType: action ? "chip_selection" : "text",
      content: userDisplayContent,
      metadata: action ? { action } : null,
    })
    .returning();

  let botContent = "";
  let botMeta: Record<string, unknown> = { language: activeLang };
  const nextTopics = new Set<string>(Array.isArray(session.exploredTopics) ? session.exploredTopics : []);

  if (resolvedAction) {
    nextTopics.add(resolvedAction);
    const structured = buildActionReply(resolvedAction, activeLang, {
      name: session.visitorName,
      city: session.visitorCity,
    });
    botContent = structured.text;
    botMeta = {
      intent: structured.intent,
      topic: structured.topic,
      card: structured.card,
      language: activeLang,
    };
  } else {
    const cleanText = (text ?? "").trim();
    const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim()) && guestAssistantService.isEnabled();

    if (hasGemini) {
      try {
        const aiResult = await guestAssistantService.handleMessage({
          mobile: `web_${session.sessionToken}`,
          from: `web_${session.sessionToken}`,
          text: cleanText,
          userContext: {
            userCategory: "guest",
            displayName: session.visitorName ?? "Visitor",
            preferredLanguage: activeLang,
          },
        });
        botContent = aiResult.text;
        botMeta = { intent: aiResult.intent ?? "GEMINI_REPLY", language: activeLang, aiUsed: true };
      } catch (err) {
        logger.warn({ err, sessionId: session.id }, "web-chat: Gemini fallback triggered");
        botContent = buildDeterministicFreeTextFallback(cleanText, activeLang, {
          name: session.visitorName,
          city: session.visitorCity,
        });
        botMeta = { intent: "DETERMINISTIC_FALLBACK", language: activeLang, aiUsed: false };
      }
    } else {
      botContent = buildDeterministicFreeTextFallback(cleanText, activeLang, {
        name: session.visitorName,
        city: session.visitorCity,
      });
      botMeta = { intent: "DETERMINISTIC_FALLBACK", language: activeLang, aiUsed: false };
    }
  }

  const topicsArray = Array.from(nextTopics);
  const nextTemp = computeLeadTemperature({
    visitorName: session.visitorName,
    visitorCity: session.visitorCity,
    visitorPhone: session.visitorPhone,
    exploredTopics: topicsArray,
    status: session.status,
  });

  const [updatedSession] = await db
    .update(webChatSessionsTable)
    .set({
      language: activeLang,
      exploredTopics: topicsArray,
      leadTemperature: nextTemp,
      lastActivityAt: new Date(),
    })
    .where(eq(webChatSessionsTable.id, session.id))
    .returning();

  const [botMessage] = await db
    .insert(webChatMessagesTable)
    .values({
      sessionId: session.id,
      sender: "bot",
      messageType: botMeta.card ? "card" : "text",
      content: botContent,
      metadata: botMeta,
    })
    .returning();

  res.json({
    session: updatedSession ?? session,
    userMessage,
    botMessage,
  });
});

router.post("/web-chat/session/:token/handoff", webChatLimiter, async (req, res) => {
  const token = String(req.params.token || "").trim();
  const parsed = handoffSchema.safeParse(req.body ?? {});
  if (!token || !parsed.success) {
    res.status(400).json({ error: "Invalid handoff details" });
    return;
  }

  const [session] = await db
    .select()
    .from(webChatSessionsTable)
    .where(eq(webChatSessionsTable.sessionToken, token))
    .limit(1);

  if (!session) {
    res.status(404).json({ error: "Chat session not found" });
    return;
  }

  const nextName = parsed.data.visitorName?.trim() || session.visitorName;
  const nextCity = parsed.data.visitorCity?.trim() || session.visitorCity;
  const nextPhone = parsed.data.visitorPhone?.trim() || session.visitorPhone;
  const nextTopics = Array.from(new Set([...(session.exploredTopics ?? []), "talk_to_team"]));
  const lang = toEffectiveLanguage(session.language);

  if (parsed.data.note?.trim()) {
    await db.insert(webChatMessagesTable).values({
      sessionId: session.id,
      sender: "user",
      messageType: "text",
      content: parsed.data.note.trim(),
      metadata: { kind: "handoff_note" },
    });
  }

  await db
    .update(webChatSessionsTable)
    .set({
      visitorName: nextName,
      visitorCity: nextCity,
      visitorPhone: nextPhone,
      exploredTopics: nextTopics,
      leadTemperature: "hot",
      status: "handed_off",
      lastActivityAt: new Date(),
    })
    .where(eq(webChatSessionsTable.id, session.id));

  const confirmTextMap: Record<WebChatLanguage, string> = {
    english: `Thank you${nextName ? `, ${nextName}` : ""}! Your details and chat summary have been sent to our BidWar team on WhatsApp. Someone will reach out shortly!`,
    hinglish: `Shukriya${nextName ? `, ${nextName}` : ""}! Aapki details aur chat summary hamari BidWar team ke WhatsApp par bhej di gayi hai. Team jaldi hi aapse connect karegi!`,
    bengali: `ধন্যবাদ${nextName ? `, ${nextName}` : ""}! আপনার তথ্য ও চ্যাট সামারি আমাদের BidWar টিমের WhatsApp-এ পাঠানো হয়েছে। খুব শীঘ্রই আমাদের টিম যোগাযোগ করবে!`,
    nepali: `धन्यवाद${nextName ? `, ${nextName}` : ""}! हजुरको विवरण र च्याट सारांश हाम्रो BidWar टिमको WhatsApp मा पठाइएको छ। छिट्टै टिमले सम्पर्क गर्नेछ!`,
  };

  const [botMessage] = await db
    .insert(webChatMessagesTable)
    .values({
      sessionId: session.id,
      sender: "bot",
      messageType: "text",
      content: confirmTextMap[lang],
      metadata: { intent: "HANDOFF_CONFIRMED", language: lang },
    })
    .returning();

  const pushResult = await pushWebChatSummaryToAdmin(session.id, {
    triggerReason: "handoff",
    force: Boolean(nextPhone),
  });

  const [finalSession] = await db
    .select()
    .from(webChatSessionsTable)
    .where(eq(webChatSessionsTable.id, session.id))
    .limit(1);

  res.json({
    session: finalSession ?? session,
    botMessage,
    summary: pushResult.summary,
    whatsappStatus: pushResult.whatsappStatus,
  });
});

export default router;
