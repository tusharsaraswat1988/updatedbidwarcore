import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import {
  commLogsTable,
  db,
  webChatMessagesTable,
  webChatSessionsTable,
  type WebChatMessage,
  type WebChatSession,
} from "@workspace/db";
import { sendWhatsApp } from "../comm-sender.js";
import { getAdminNotificationSettings } from "../admin-notifications/settings-service.js";
import { notifyAdminWebChatLead } from "../admin-notifications/triggers.js";
import { getPublicOrigin } from "../runtime-env.js";
import { logger, maskPhoneNumber } from "../logger.js";
import { TOPIC_LABELS, type WebChatActionKey } from "./web-chat-content.js";

function normalizeAdminWhatsAppNumber(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

export function computeLeadTemperature(session: {
  visitorName?: string | null;
  visitorCity?: string | null;
  visitorPhone?: string | null;
  exploredTopics?: string[] | null;
  status?: string | null;
}): "explorer" | "warm" | "hot" {
  const topics = Array.isArray(session.exploredTopics) ? session.exploredTopics : [];
  if (
    session.visitorPhone?.trim() ||
    session.status === "handed_off" ||
    (topics.includes("pricing") && topics.includes("talk_to_team"))
  ) {
    return "hot";
  }
  if (session.visitorName?.trim() && session.visitorCity?.trim() && topics.length > 0) {
    return "warm";
  }
  return "explorer";
}

/**
 * Deterministic, zero-API-cost conversation summary builder.
 * Extracts explored topics, phone intent, and key user messages cleanly.
 */
export function buildDeterministicSessionSummary(
  session: WebChatSession,
  messages: WebChatMessage[],
): string {
  const topics = (session.exploredTopics ?? []).map(
    (k) => TOPIC_LABELS[k as WebChatActionKey] ?? k,
  );
  const userFreeTexts = messages
    .filter((m) => m.sender === "user" && m.messageType === "text")
    .map((m) => m.content.trim())
    .filter((c) => c.length > 2 && !/^name\s*:/i.test(c))
    .slice(-3);

  const parts: string[] = [];
  if (topics.length > 0) {
    parts.push(`Explored: ${topics.join(", ")}.`);
  } else {
    parts.push("Started a Talk to us chat.");
  }
  if (session.visitorPhone) {
    parts.push(`Requested callback / shared phone (${session.visitorPhone}).`);
  }
  if (userFreeTexts.length > 0) {
    const snippet = userFreeTexts.join(" | ");
    parts.push(`User notes: "${snippet.length > 180 ? `${snippet.slice(0, 177)}...` : snippet}"`);
  }
  return parts.join(" ");
}

function resolveAppOrigin(): string {
  if (process.env.APP_URL?.trim()) {
    return process.env.APP_URL.trim().replace(/\/$/, "");
  }
  try {
    return getPublicOrigin().replace(/\/$/, "");
  } catch {
    return "https://bidwar.in";
  }
}

export function formatAdminWhatsAppSummary(
  session: WebChatSession,
  summary: string,
): string {
  const origin = resolveAppOrigin();
  const leadUrl = `${origin}/admin/leads?lead=${session.id}`;
  const tempBadge =
    session.leadTemperature === "hot"
      ? "🔥 HOT LEAD"
      : session.leadTemperature === "warm"
        ? "⚡ WARM LEAD"
        : "💬 NEW CHAT";
  const topics = (session.exploredTopics ?? [])
    .map((k) => TOPIC_LABELS[k as WebChatActionKey] ?? k)
    .join(", ");

  return [
    `${tempBadge} — *BidWar Talk to Us*`,
    `👤 *Name:* ${session.visitorName || "Not shared yet"}`,
    `📍 *City:* ${session.visitorCity || "Not shared yet"}`,
    `🌐 *Language:* ${session.language}`,
    `📱 *Phone:* ${session.visitorPhone || "Not shared yet"}`,
    `🧭 *Topics:* ${topics || "General"}`,
    `📝 *Summary:* ${summary}`,
    `🔗 *Full Transcript:* ${leadUrl}`,
  ].join("\n");
}

/**
 * Summarize a web chat session, emit Admin Notification (in-app/SSE/email),
 * and push the structured lead summary to Admin's WhatsApp (`adminMobile`).
 *
 * Works at ₹0 AI cost (deterministic summary). Safe to call multiple times:
 * skips duplicate WhatsApp pushes unless `force = true` or visitorPhone was newly added.
 */
export async function pushWebChatSummaryToAdmin(
  sessionId: number,
  options: { force?: boolean; triggerReason?: "handoff" | "phone_added" | "idle" | "manual" } = {},
): Promise<{
  summary: string;
  whatsappStatus: "sent" | "failed" | "skipped";
  whatsappError?: string;
}> {
  const [session] = await db
    .select()
    .from(webChatSessionsTable)
    .where(eq(webChatSessionsTable.id, sessionId))
    .limit(1);

  if (!session) {
    return { summary: "", whatsappStatus: "skipped", whatsappError: "Session not found" };
  }

  const messages = await db
    .select()
    .from(webChatMessagesTable)
    .where(eq(webChatMessagesTable.sessionId, session.id))
    .orderBy(asc(webChatMessagesTable.id));

  const summary = buildDeterministicSessionSummary(session, messages);
  const nextTemp = computeLeadTemperature(session);

  // Persist refreshed summary & temperature
  await db
    .update(webChatSessionsTable)
    .set({
      summaryText: summary,
      leadTemperature: nextTemp,
      updatedAt: new Date(),
    })
    .where(eq(webChatSessionsTable.id, session.id));

  // Idempotency guard: avoid pushing twice unless forced or newly enriched with phone
  const alreadySent = session.whatsappPushStatus === "sent" && Boolean(session.whatsappPushedAt);
  if (alreadySent && !options.force && options.triggerReason !== "phone_added") {
    return { summary, whatsappStatus: "sent" };
  }

  // Emit in-app / SSE Admin Notification on first push or handoff
  if (!alreadySent || options.triggerReason === "handoff" || options.triggerReason === "phone_added") {
    try {
      notifyAdminWebChatLead({
        sessionId: session.id,
        visitorName: session.visitorName,
        visitorCity: session.visitorCity,
        visitorPhone: session.visitorPhone,
        language: session.language,
        leadTemperature: nextTemp,
        exploredTopics: session.exploredTopics ?? [],
        summary,
      });
    } catch (err) {
      logger.warn({ err, sessionId: session.id }, "web-chat: notifyAdminWebChatLead failed");
    }
  }

  const settings = await getAdminNotificationSettings();
  if (!settings.whatsappLeadSummaryEnabled) {
    await db
      .update(webChatSessionsTable)
      .set({
        whatsappPushStatus: "skipped",
        whatsappPushError: "Admin WhatsApp lead summary disabled in settings",
      })
      .where(eq(webChatSessionsTable.id, session.id));
    return { summary, whatsappStatus: "skipped", whatsappError: "Disabled in settings" };
  }

  const adminMobile = normalizeAdminWhatsAppNumber(settings.adminMobile);
  if (!adminMobile) {
    await db
      .update(webChatSessionsTable)
      .set({
        whatsappPushStatus: "skipped",
        whatsappPushError: "Admin Mobile Number is not configured in Admin Notification Settings",
      })
      .where(eq(webChatSessionsTable.id, session.id));
    return { summary, whatsappStatus: "skipped", whatsappError: "Admin mobile not configured" };
  }

  const refreshedSession: WebChatSession = {
    ...session,
    summaryText: summary,
    leadTemperature: nextTemp,
  };
  const waText = formatAdminWhatsAppSummary(refreshedSession, summary);
  const templateName = process.env.ADMIN_LEAD_SUMMARY_WA_TEMPLATE?.trim();

  let result;
  if (templateName) {
    result = await sendWhatsApp(adminMobile, waText, undefined, {
      type: "template",
      templateName,
      templateLanguage: "en",
      templateComponents: [
        {
          type: "body",
          parameters: [
            { type: "text", text: session.visitorName || "Visitor" },
            { type: "text", text: session.visitorCity || "Unknown" },
            { type: "text", text: session.visitorPhone || "Not provided" },
            { type: "text", text: summary.slice(0, 450) },
          ],
        },
      ],
    });
  } else {
    result = await sendWhatsApp(adminMobile, waText);
  }

  const status: "sent" | "failed" = result.success ? "sent" : "failed";

  await db
    .update(webChatSessionsTable)
    .set({
      whatsappPushedAt: result.success ? new Date() : session.whatsappPushedAt,
      whatsappPushStatus: status,
      whatsappPushError: result.success ? null : (result.error ?? "WhatsApp send failed"),
      updatedAt: new Date(),
    })
    .where(eq(webChatSessionsTable.id, session.id));

  try {
    await db.insert(commLogsTable).values({
      tournamentId: null,
      recipientType: "manual",
      recipientId: session.id,
      recipientMobile: adminMobile,
      channel: "whatsapp",
      direction: "outbound",
      templateName: templateName || null,
      messageContent: waText,
      deliveryStatus: result.success ? "sent" : "failed",
      metaMessageId: result.messageSid ?? null,
      errorMessage: result.success ? null : (result.error ?? "WhatsApp send failed"),
    });
  } catch (logErr) {
    logger.warn({ logErr, sessionId: session.id }, "web-chat: failed to write comm_logs entry");
  }

  logger.info(
    {
      sessionId: session.id,
      to: maskPhoneNumber(adminMobile),
      status,
      stub: result.stub ?? false,
    },
    "web-chat: Admin WhatsApp summary push processed",
  );

  return {
    summary,
    whatsappStatus: status,
    whatsappError: result.success ? undefined : result.error,
  };
}

/**
 * Background sweep: finds qualified sessions (Name + City + >=1 explored topic)
 * idle for > 3 minutes whose WhatsApp summary has not been pushed yet.
 */
export async function sweepIdleQualifiedWebChatLeads(): Promise<number> {
  const cutoff = new Date(Date.now() - 3 * 60 * 1000);
  const candidates = await db
    .select()
    .from(webChatSessionsTable)
    .where(
      and(
        eq(webChatSessionsTable.whatsappPushStatus, "pending"),
        lt(webChatSessionsTable.lastActivityAt, cutoff),
        or(isNull(webChatSessionsTable.whatsappPushedAt)),
      ),
    )
    .limit(10);

  let pushed = 0;
  for (const s of candidates) {
    const hasProfile = Boolean(s.visitorName?.trim() && s.visitorCity?.trim());
    const hasActivity = (s.exploredTopics?.length ?? 0) > 0 || Boolean(s.visitorPhone?.trim());
    if (!hasProfile || !hasActivity) continue;

    await pushWebChatSummaryToAdmin(s.id, { triggerReason: "idle" });
    pushed++;
  }
  return pushed;
}

let sweepTimer: ReturnType<typeof setInterval> | null = null;

export function startWebChatIdleLeadSweep(): void {
  if (sweepTimer || process.env.NODE_ENV === "test") return;
  sweepTimer = setInterval(() => {
    void sweepIdleQualifiedWebChatLeads().catch((err) => {
      logger.warn({ err }, "web-chat: idle lead sweep failed");
    });
  }, 60_000);
  if (typeof sweepTimer.unref === "function") {
    sweepTimer.unref();
  }
}
