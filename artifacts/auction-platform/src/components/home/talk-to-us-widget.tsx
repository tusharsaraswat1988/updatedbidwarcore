import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Phone,
  Radio,
  Send,
  Tag,
  User,
  X,
  Zap,
} from "lucide-react";
import { PUBLIC_ICON_STROKE_WIDTH } from "@/lib/public-icon-system";
import { useLiveFanPagesUrl } from "@/lib/initial-data/use-live-fan-pages-url";
import { waMeUrl } from "@/lib/public-site-links";

type WebChatLanguage = "english" | "hinglish" | "bengali" | "nepali";
type WebChatActionKey = "pricing" | "setup" | "fan_pages" | "how_to_use" | "talk_to_team";

interface PricingCardItem {
  id: string;
  label: string;
  teamsLabel: string;
  listPrice: number;
  sellingPrice: number;
  badge: string | null;
}

interface LinkItem {
  label: string;
  subtitle: string;
  href: string;
  external?: boolean;
}

interface ReplyCard {
  kind: "pricing" | "links" | "setup" | "handoff";
  title: string;
  pricingItems?: PricingCardItem[];
  links?: LinkItem[];
  steps?: string[];
  whatsappUrl?: string;
  phone?: string;
}

interface ChatSessionDto {
  id: number;
  sessionToken: string;
  visitorName: string | null;
  visitorCity: string | null;
  visitorPhone: string | null;
  language: string;
  exploredTopics: string[];
  status: string;
}

interface ChatMessageDto {
  id: number;
  sender: "user" | "bot" | "system";
  messageType: "text" | "chip_selection" | "card";
  content: string;
  metadata?: {
    card?: ReplyCard;
    intent?: string;
    topic?: string;
  } | null;
  createdAt: string;
}

const SESSION_STORAGE_KEY = "bidwar_talk_to_us_token_v1";

const LANGUAGE_OPTIONS: ReadonlyArray<{ id: WebChatLanguage; label: string; short: string }> = [
  { id: "english", label: "English", short: "EN" },
  { id: "hinglish", label: "हिंदी / Hinglish", short: "हिं" },
  { id: "bengali", label: "বাংলা", short: "বাং" },
  { id: "nepali", label: "नेपाली", short: "ने" },
];

const ROTATING_TEASERS = [
  "Need pricing or setup help? Chat with us!",
  "Namaste! Apne tournament ke baare mein baat karein",
  "Explore Live Fan Pages & How-To guides",
];

const QUICK_ACTIONS: ReadonlyArray<{
  key: WebChatActionKey;
  labels: Record<WebChatLanguage, string>;
  icon: typeof Tag;
}> = [
  {
    key: "pricing",
    labels: {
      english: "Pricing & Discounts",
      hinglish: "Pricing & Discounts",
      bengali: "প্রাইসিং ও ডিসকাউন্ট",
      nepali: "मूल्य र छुट",
    },
    icon: Tag,
  },
  {
    key: "setup",
    labels: {
      english: "Ease of Setup",
      hinglish: "Setup Kitna Easy Hai?",
      bengali: "সেটআপ কত সহজ?",
      nepali: "सेटअप कति सजिलो छ?",
    },
    icon: Zap,
  },
  {
    key: "fan_pages",
    labels: {
      english: "Live Fan Pages",
      hinglish: "Live Fan Pages",
      bengali: "লাইভ ফ্যান পেজ",
      nepali: "लाइभ फ्यान पेज",
    },
    icon: Radio,
  },
  {
    key: "how_to_use",
    labels: {
      english: "How to Use (Guides)",
      hinglish: "How to Use (Section-wise)",
      bengali: "ব্যবহারবিধি (গাইড)",
      nepali: "कसरी चलाउने (गाइड)",
    },
    icon: BookOpen,
  },
  {
    key: "talk_to_team",
    labels: {
      english: "Talk to BidWar Team",
      hinglish: "Talk to BidWar Team",
      bengali: "BidWar টিমের সাথে কথা",
      nepali: "BidWar टिमसँग कुरा",
    },
    icon: Phone,
  },
];

const UI_COPY: Record<
  WebChatLanguage,
  {
    introTitle: string;
    namePlaceholder: string;
    cityPlaceholder: string;
    startBtn: string;
    skipBtn: string;
    inputPlaceholder: string;
    phonePlaceholder: string;
    notePlaceholder: string;
    callbackBtn: string;
    callbackDone: string;
    waBtn: string;
  }
> = {
  english: {
    introTitle: "Tell us who you are",
    namePlaceholder: "Your Name (e.g. Rahul)",
    cityPlaceholder: "Your City (e.g. Lucknow)",
    startBtn: "Continue",
    skipBtn: "Skip for now",
    inputPlaceholder: "Ask anything about BidWar...",
    phonePlaceholder: "Your WhatsApp / Phone number",
    notePlaceholder: "Optional: sport, teams count, or date",
    callbackBtn: "Send to BidWar Team",
    callbackDone: "Sent to BidWar Team on WhatsApp!",
    waBtn: "Chat Directly on WhatsApp",
  },
  hinglish: {
    introTitle: "Apna Naam aur City batayein",
    namePlaceholder: "Aapka Naam (e.g. Rahul)",
    cityPlaceholder: "Aapki City (e.g. Varanasi)",
    startBtn: "Aage Badhein",
    skipBtn: "Abhi skip karein",
    inputPlaceholder: "Kuch bhi puchhein (Hindi / Hinglish)...",
    phonePlaceholder: "Aapka WhatsApp / Phone number",
    notePlaceholder: "Optional: sport, teams ya date batayein",
    callbackBtn: "BidWar Team ko Bhejein",
    callbackDone: "BidWar Team ke WhatsApp par bhej diya gaya!",
    waBtn: "Seedhe WhatsApp par Baat Karein",
  },
  bengali: {
    introTitle: "আপনার নাম ও শহর লিখুন",
    namePlaceholder: "আপনার নাম (যেমন: অনির্বাণ)",
    cityPlaceholder: "আপনার শহর (যেমন: কলকাতা)",
    startBtn: "এগিয়ে যান",
    skipBtn: "এখন স্কিপ করুন",
    inputPlaceholder: "যেকোনো প্রশ্ন লিখুন...",
    phonePlaceholder: "আপনার WhatsApp / ফোন নম্বর",
    notePlaceholder: "ঐচ্ছিক: খেলা, টিম সংখ্যা বা তারিখ",
    callbackBtn: "BidWar টিমকে পাঠান",
    callbackDone: "BidWar টিমের WhatsApp-এ পাঠানো হয়েছে!",
    waBtn: "সরাসরি WhatsApp-এ চ্যাট করুন",
  },
  nepali: {
    introTitle: "आफ्नो नाम र सहर लेख्नुहोस्",
    namePlaceholder: "तपाईंको नाम (जस्तै: सुमन)",
    cityPlaceholder: "तपाईंको सहर (जस्तै: काठमाडौं)",
    startBtn: "अगाडि बढ्नुहोस्",
    skipBtn: "अहिले छोड्नुहोस्",
    inputPlaceholder: "कुनै पनि प्रश्न लेख्नुहोस्...",
    phonePlaceholder: "तपाईंको WhatsApp / फोन नम्बर",
    notePlaceholder: "ऐच्छिक: खेल, टिम संख्या वा मिति",
    callbackBtn: "BidWar टिमलाई पठाउनुहोस्",
    callbackDone: "BidWar टिमको WhatsApp मा पठाइयो!",
    waBtn: "सिधै WhatsApp मा कुरा गर्नुहोस्",
  },
};

function normalizeLang(raw?: string | null): WebChatLanguage {
  if (raw === "english" || raw === "bengali" || raw === "nepali") return raw;
  return "hinglish";
}

const WELCOME_INTENTS = new Set(["WELCOME", "PERSONALIZED_WELCOME", "LANGUAGE_SWITCH"]);

function isWelcomeMessage(msg: ChatMessageDto): boolean {
  return msg.sender === "bot" && WELCOME_INTENTS.has(String(msg.metadata?.intent ?? ""));
}

/**
 * Ensures only ONE welcome message is displayed in the chat stream at any time,
 * preventing stacked multi-language welcome messages from historical language switches.
 */
function deduplicateWelcomeMessages(msgs: ChatMessageDto[]): ChatMessageDto[] {
  const welcomeMsgs = msgs.filter(isWelcomeMessage);
  if (welcomeMsgs.length <= 1) return msgs;
  const latestId = welcomeMsgs[welcomeMsgs.length - 1].id;
  return msgs.filter((m) => !isWelcomeMessage(m) || m.id === latestId);
}

function buildLocalWelcomeGreeting(lang: WebChatLanguage, name?: string | null, city?: string | null): string {
  const cleanName = name?.trim();
  const cleanCity = city?.trim();
  if (cleanName) {
    const cityNote = cleanCity ? ` (${cleanCity})` : "";
    switch (lang) {
      case "english":
        return `Great to meet you, ${cleanName}${cityNote}! Welcome to BidWar. Pick any topic below or type your question—I'm here to help you run a smooth tournament.`;
      case "bengali":
        return `স্বাগতম ${cleanName}${cityNote}! BidWar-এ আপনাকে পেয়ে খুব ভালো লাগল। নিচের যেকোনো অপশনে ক্লিক করুন বা আপনার প্রশ্ন লিখুন।`;
      case "nepali":
        return `स्वागत छ ${cleanName}${cityNote}! BidWar मा हजुरलाई स्वागत छ। तलको कुनै पनि विषय छान्नुहोस् वा आफ्नो प्रश्न लेख्नुहोस्।`;
      default:
        return `Namaste ${cleanName}${cityNote}! BidWar mein aapka swagat hai. Niche diye gaye options mein se kuch bhi choose karein ya seedhe apna sawal likhein!`;
    }
  }
  switch (lang) {
    case "english":
      return "Hi! Welcome to BidWar — India's live sports auction & scoring platform. Please share your Name & City so our team can assist you better.";
    case "bengali":
      return "নমস্কার! BidWar-এ স্বাগতম — লাইভ প্লেয়ার অকশন ও স্কোরিং প্ল্যাটফর্ম। শুরু করতে আপনার নাম ও শহরের নাম লিখুন।";
    case "nepali":
      return "नमस्ते! BidWar मा स्वागत छ — लाइभ प्लेयर अक्सन र स्कोरिङ प्लेटफर्म। सुरु गर्न कृपया आफ्नो नाम र सहर लेख्नुहोस्।";
    default:
      return "Namaste! BidWar mein aapka swagat hai. Shuru karne ke liye apna Naam aur City batayein — main turant aapki madad karta hoon!";
  }
}

export function TalkToUsWidget({
  hideFloatingCta = false,
  externalOpenSignal = 0,
}: {
  hideFloatingCta?: boolean;
  externalOpenSignal?: number;
}) {
  const [, navigate] = useLocation();
  const liveFanPagesUrl = useLiveFanPagesUrl();

  const [isOpen, setIsOpen] = useState(false);
  const [teaserDismissed, setTeaserDismissed] = useState(false);
  const [teaserIdx, setTeaserIdx] = useState(0);

  const [session, setSession] = useState<ChatSessionDto | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [language, setLanguage] = useState<WebChatLanguage>("hinglish");
  const [loadingSession, setLoadingSession] = useState(false);
  const [sending, setSending] = useState(false);

  const [nameInput, setNameInput] = useState("");
  const [cityInput, setCityInput] = useState("");
  const [profileSkipped, setProfileSkipped] = useState(false);

  const [textInput, setTextInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [handoffNote, setHandoffNote] = useState("");
  const [handoffDone, setHandoffDone] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const langReqSeqRef = useRef(0);

  useEffect(() => {
    if (externalOpenSignal > 0) {
      setIsOpen(true);
      setTeaserDismissed(true);
      if (!session) {
        void ensureSession();
      }
    }
  }, [externalOpenSignal]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTeaserIdx((prev) => (prev + 1) % ROTATING_TEASERS.length);
    }, 5500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen, sending]);

  async function ensureSession(preferredLang?: WebChatLanguage): Promise<ChatSessionDto | null> {
    if (session) return session;
    setLoadingSession(true);
    setErrorMsg(null);
    try {
      const savedToken =
        typeof window !== "undefined" ? window.localStorage.getItem(SESSION_STORAGE_KEY) : null;
      const res = await fetch("/api/web-chat/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(savedToken ? { sessionToken: savedToken } : {}),
          language: preferredLang ?? language,
        }),
      });
      if (!res.ok) throw new Error("Could not connect to BidWar chat");
      const data = (await res.json()) as {
        session: ChatSessionDto;
        messages: ChatMessageDto[];
      };
      setSession(data.session);
      setMessages(deduplicateWelcomeMessages(data.messages ?? []));
      setLanguage(normalizeLang(data.session.language));
      if (data.session.visitorName) setNameInput(data.session.visitorName);
      if (data.session.visitorCity) setCityInput(data.session.visitorCity);
      if (data.session.visitorPhone) setPhoneInput(data.session.visitorPhone);
      if (data.session.status === "handed_off") setHandoffDone(true);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SESSION_STORAGE_KEY, data.session.sessionToken);
      }
      return data.session;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to start chat");
      return null;
    } finally {
      setLoadingSession(false);
    }
  }

  function handleOpen() {
    setIsOpen(true);
    setTeaserDismissed(true);
    void ensureSession();
  }

  async function handleLanguageChange(nextLang: WebChatLanguage) {
    const reqId = ++langReqSeqRef.current;
    setLanguage(nextLang);
    const active = session ?? (await ensureSession(nextLang));
    if (!active || reqId !== langReqSeqRef.current) return;

    const optimisticGreeting = buildLocalWelcomeGreeting(
      nextLang,
      active.visitorName || nameInput,
      active.visitorCity || cityInput,
    );
    setMessages((prev) => {
      const hasWelcome = prev.some(isWelcomeMessage);
      if (!hasWelcome) return prev;
      return deduplicateWelcomeMessages(
        prev.map((m) =>
          isWelcomeMessage(m)
            ? { ...m, content: optimisticGreeting, metadata: { ...m.metadata, language: nextLang } }
            : m,
        ),
      );
    });

    try {
      const res = await fetch(`/api/web-chat/session/${encodeURIComponent(active.sessionToken)}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: nextLang }),
      });
      if (!res.ok || reqId !== langReqSeqRef.current) return;
      const data = (await res.json()) as {
        session: ChatSessionDto;
        addedMessages?: ChatMessageDto[];
        updatedWelcomeMessage?: ChatMessageDto;
      };
      if (reqId !== langReqSeqRef.current) return;
      setSession(data.session);
      if (data.updatedWelcomeMessage) {
        setMessages((prev) => {
          const updated = data.updatedWelcomeMessage!;
          const hasWelcome = prev.some(isWelcomeMessage);
          const next = hasWelcome
            ? prev.map((m) => (isWelcomeMessage(m) ? updated : m))
            : [updated, ...prev];
          return deduplicateWelcomeMessages(next);
        });
      } else if (data.addedMessages?.length) {
        setMessages((prev) => deduplicateWelcomeMessages([...prev, ...data.addedMessages!]));
      }
    } catch {
      // keep local language selection
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    const cleanName = nameInput.trim();
    const cleanCity = cityInput.trim();
    if (cleanName.length < 2 || cleanCity.length < 2) {
      setErrorMsg("Please enter your name and city.");
      return;
    }
    setErrorMsg(null);
    const active = session ?? (await ensureSession());
    if (!active) return;

    setSending(true);
    try {
      const res = await fetch(`/api/web-chat/session/${encodeURIComponent(active.sessionToken)}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorName: cleanName,
          visitorCity: cleanCity,
          language,
        }),
      });
      if (!res.ok) throw new Error("Could not save details");
      const data = (await res.json()) as {
        session: ChatSessionDto;
        addedMessages?: ChatMessageDto[];
        updatedWelcomeMessage?: ChatMessageDto;
      };
      setSession(data.session);
      if (data.updatedWelcomeMessage) {
        setMessages((prev) => {
          const updated = data.updatedWelcomeMessage!;
          const hasWelcome = prev.some(isWelcomeMessage);
          const next = hasWelcome
            ? prev.map((m) => (isWelcomeMessage(m) ? updated : m))
            : [updated, ...prev];
          return deduplicateWelcomeMessages(next);
        });
      } else if (data.addedMessages?.length) {
        setMessages((prev) => deduplicateWelcomeMessages([...prev, ...data.addedMessages!]));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save details");
    } finally {
      setSending(false);
    }
  }

  async function sendPayload(payload: { action?: WebChatActionKey; text?: string }) {
    const active = session ?? (await ensureSession());
    if (!active) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/web-chat/session/${encodeURIComponent(active.sessionToken)}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          language,
        }),
      });
      if (!res.ok) throw new Error("Message could not be sent");
      const data = (await res.json()) as {
        session: ChatSessionDto;
        userMessage: ChatMessageDto;
        botMessage: ChatMessageDto;
      };
      setSession(data.session);
      setMessages((prev) => [...prev, data.userMessage, data.botMessage]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSending(false);
    }
  }

  async function handleTextSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = textInput.trim();
    if (!clean || sending) return;
    setTextInput("");
    await sendPayload({ text: clean });
  }

  async function handleHandoffSubmit(e: FormEvent) {
    e.preventDefault();
    const active = session ?? (await ensureSession());
    if (!active) return;
    const cleanPhone = phoneInput.trim();
    if (cleanPhone.length < 6) {
      setErrorMsg("Please enter a valid WhatsApp or phone number.");
      return;
    }
    setErrorMsg(null);
    setHandoffBusy(true);
    try {
      const res = await fetch(`/api/web-chat/session/${encodeURIComponent(active.sessionToken)}/handoff`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorName: nameInput.trim() || active.visitorName || undefined,
          visitorCity: cityInput.trim() || active.visitorCity || undefined,
          visitorPhone: cleanPhone,
          note: handoffNote.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("Could not submit callback request");
      const data = (await res.json()) as {
        session: ChatSessionDto;
        botMessage?: ChatMessageDto;
      };
      setSession(data.session);
      if (data.botMessage) {
        setMessages((prev) => [...prev, data.botMessage!]);
      }
      setHandoffDone(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not reach BidWar team");
    } finally {
      setHandoffBusy(false);
    }
  }

  function handleNavigateLink(href: string) {
    if (href === "/upcoming-auctions" && liveFanPagesUrl.startsWith("http")) {
      window.open(liveFanPagesUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (href.startsWith("/#")) {
      const targetId = href.slice(2);
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        setIsOpen(false);
        return;
      }
    }
    setIsOpen(false);
    navigate(href);
  }

  const showProfileCard = Boolean(
    session && !session.visitorName && !profileSkipped,
  );
  const copy = UI_COPY[language];

  const continueWaUrl = useMemo(() => {
    const namePart = session?.visitorName || nameInput.trim() || "an organizer";
    const cityPart = session?.visitorCity || cityInput.trim();
    return waMeUrl(
      `Hi BidWar Team! I am ${namePart}${cityPart ? ` from ${cityPart}` : ""}. I was chatting on BidWar and want to know more.`,
    );
  }, [session?.visitorName, session?.visitorCity, nameInput, cityInput]);

  return (
    <>
      {/* Restrained Floating Desktop Launcher */}
      {!hideFloatingCta && !isOpen ? (
        <div className="fixed bottom-5 right-5 z-40 hidden lg:flex flex-col items-end">
          <button
            type="button"
            onClick={handleOpen}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-4 py-2 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-sm transition hover:border-slate-300 hover:bg-white hover:text-slate-950 cursor-pointer"
            aria-label="Talk to us !"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
            <MessageCircle className="h-3.5 w-3.5 text-slate-600" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            <span>Talk to us</span>
          </button>
        </div>
      ) : null}

      {/* Interactive Chat Drawer */}
      {isOpen ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Talk to us ! BidWar Assistant"
          className="fixed bottom-[4.75rem] right-3 md:bottom-6 md:right-6 z-50 flex h-[min(560px,78vh)] w-[calc(100vw-1.5rem)] sm:w-[400px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
        >
          {/* Header */}
          <div className="bg-slate-950 px-4 py-3 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-amber-300">
                  <MessageCircle className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold tracking-tight">BidWar Live Desk</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      Online
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-slate-300">
                    {session?.visitorName
                      ? `${session.visitorName}${session.visitorCity ? ` · ${session.visitorCity}` : ""}`
                      : "Instant pricing, setup & live team help"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </button>
            </div>

            {/* 4-Language Switcher */}
            <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = language === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void handleLanguageChange(opt.id)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? "bg-white text-slate-950 shadow-xs"
                        : "bg-slate-800/90 text-slate-200 hover:bg-slate-700"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto bg-slate-50/70 px-3.5 py-3 space-y-3">
            {loadingSession ? (
              <div className="text-xs text-slate-500 py-4 text-center">Connecting to BidWar Desk...</div>
            ) : null}

            {messages.map((msg) => {
              const isUser = msg.sender === "user";
              const card = msg.metadata?.card;
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                      isUser
                        ? "rounded-br-sm bg-slate-900 text-white"
                        : "rounded-bl-sm border border-slate-200 bg-white text-slate-800"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>

                    {/* Structured Card inside Bot Message */}
                    {card ? (
                      <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          {card.title}
                        </p>

                        {card.kind === "pricing" && card.pricingItems ? (
                          <div className="space-y-1.5">
                            {card.pricingItems.map((tier) => (
                              <div
                                key={tier.id}
                                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-bold text-slate-900">{tier.label}</span>
                                    {tier.badge ? (
                                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                                        {tier.badge}
                                      </span>
                                    ) : null}
                                  </div>
                                  <span className="text-[11px] text-slate-500">{tier.teamsLabel}</span>
                                </div>
                                <div className="text-right shrink-0">
                                  {tier.sellingPrice === 0 ? (
                                    <span className="text-xs font-bold text-emerald-700">FREE</span>
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[10px] text-slate-400 line-through">
                                        ₹{tier.listPrice.toLocaleString("en-IN")}
                                      </span>
                                      <span className="text-xs font-bold text-slate-950">
                                        ₹{tier.sellingPrice.toLocaleString("en-IN")}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : null}

                        {card.kind === "setup" && card.steps ? (
                          <div className="space-y-1.5 rounded-xl bg-slate-50 p-2.5 border border-slate-200">
                            {card.steps.map((step, i) => (
                              <p key={i} className="text-[11px] text-slate-700 leading-snug">
                                {step}
                              </p>
                            ))}
                          </div>
                        ) : null}

                        {card.links?.length ? (
                          <div className="space-y-1.5">
                            {card.links.map((link) => (
                              <button
                                key={link.href + link.label}
                                type="button"
                                onClick={() => handleNavigateLink(link.href)}
                                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-left transition hover:border-amber-400 hover:bg-amber-50/50 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-900 truncate">{link.label}</p>
                                  <p className="text-[10px] text-slate-500 truncate">{link.subtitle}</p>
                                </div>
                                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                              </button>
                            ))}
                          </div>
                        ) : null}

                        {card.kind === "handoff" ? (
                          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5">
                            {handoffDone ? (
                              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                                <span>{copy.callbackDone}</span>
                              </div>
                            ) : (
                              <form onSubmit={(e) => void handleHandoffSubmit(e)} className="space-y-2">
                                <input
                                  type="tel"
                                  value={phoneInput}
                                  onChange={(e) => setPhoneInput(e.target.value)}
                                  placeholder={copy.phonePlaceholder}
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-slate-900"
                                />
                                <input
                                  type="text"
                                  value={handoffNote}
                                  onChange={(e) => setHandoffNote(e.target.value)}
                                  placeholder={copy.notePlaceholder}
                                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-slate-900"
                                />
                                <button
                                  type="submit"
                                  disabled={handoffBusy}
                                  className="w-full rounded-lg bg-slate-950 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                                >
                                  {handoffBusy ? "Sending..." : copy.callbackBtn}
                                </button>
                              </form>
                            )}

                            <a
                              href={card.whatsappUrl || continueWaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span>{copy.waBtn}</span>
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {/* Inline Name + City Onboarding Card */}
            {showProfileCard ? (
              <form
                onSubmit={(e) => void handleSaveProfile(e)}
                className="rounded-2xl border border-amber-200 bg-white p-3 shadow-xs space-y-2"
              >
                <p className="text-xs font-bold text-slate-900">{copy.introTitle}</p>
                <div className="relative">
                  <User className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder={copy.namePlaceholder}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                  />
                </div>
                <div className="relative">
                  <MapPin className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={cityInput}
                    onChange={(e) => setCityInput(e.target.value)}
                    placeholder={copy.cityPlaceholder}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setProfileSkipped(true)}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {copy.skipBtn}
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="rounded-lg bg-slate-950 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                  >
                    {copy.startBtn}
                  </button>
                </div>
              </form>
            ) : null}

            {sending ? (
              <div className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:120ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:240ms]" />
              </div>
            ) : null}

            {errorMsg ? (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-[11px] text-red-700">
                {errorMsg}
              </div>
            ) : null}

            <div ref={scrollEndRef} />
          </div>

          {/* Quick-Action Topic Chips */}
          <div className="border-t border-slate-200 bg-white px-3 py-2">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_ACTIONS.map((item) => {
                const Icon = item.icon;
                const explored = session?.exploredTopics?.includes(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendPayload({ action: item.key })}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                      item.key === "talk_to_team"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : explored
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400 hover:bg-slate-100"
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} />
                    <span>{item.labels[language]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Free-Text Input + Direct WhatsApp Footer */}
          <form
            onSubmit={(e) => void handleTextSubmit(e)}
            className="flex items-center gap-2 border-t border-slate-200 bg-white px-3 py-2.5"
          >
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={copy.inputPlaceholder}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
            />
            <button
              type="submit"
              disabled={!textInput.trim() || sending}
              aria-label="Send message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-950 text-white transition hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      ) : null}
    </>
  );
}
