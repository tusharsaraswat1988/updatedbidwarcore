import { CANONICAL_PRICING_TIERS } from "@workspace/api-base";
import { SUPPORT_CONTACT } from "./ai-assistant/knowledgebase.js";

export type WebChatLanguage = "english" | "hinglish" | "bengali" | "nepali";

export type WebChatActionKey =
  | "pricing"
  | "setup"
  | "fan_pages"
  | "how_to_use"
  | "talk_to_team";

export interface WebChatPricingCardItem {
  id: string;
  label: string;
  teamsLabel: string;
  listPrice: number;
  sellingPrice: number;
  badge: string | null;
}

export interface WebChatLinkItem {
  label: string;
  subtitle: string;
  href: string;
  external?: boolean;
}

export interface WebChatReplyCard {
  kind: "pricing" | "links" | "setup" | "handoff";
  title: string;
  pricingItems?: WebChatPricingCardItem[];
  links?: WebChatLinkItem[];
  steps?: string[];
  whatsappUrl?: string;
  phone?: string;
}

export interface WebChatStructuredReply {
  text: string;
  topic?: WebChatActionKey;
  card?: WebChatReplyCard;
  intent: string;
}

export const TOPIC_LABELS: Record<WebChatActionKey, string> = {
  pricing: "Pricing & Discounts",
  setup: "Ease of Setup",
  fan_pages: "Live Fan Pages",
  how_to_use: "How to Use (Section-wise)",
  talk_to_team: "Talk to BidWar Team",
};

export function normalizeWebChatLanguage(lang?: string | null): WebChatLanguage {
  const clean = (lang ?? "").trim().toLowerCase();
  if (clean === "english" || clean === "en") return "english";
  if (clean === "bengali" || clean === "bn" || clean === "bangla") return "bengali";
  if (clean === "nepali" || clean === "ne") return "nepali";
  return "hinglish";
}

export function buildWelcomeGreeting(lang: WebChatLanguage, name?: string | null, city?: string | null): string {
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

export function buildActionReply(
  action: WebChatActionKey,
  lang: WebChatLanguage,
  visitor?: { name?: string | null; city?: string | null },
): WebChatStructuredReply {
  const firstName = visitor?.name?.trim().split(/\s+/)[0] || "";
  const addressPrefix = firstName ? `${firstName}, ` : "";

  if (action === "pricing") {
    const pricingItems: WebChatPricingCardItem[] = CANONICAL_PRICING_TIERS.map((t) => ({
      id: t.id,
      label: t.label,
      teamsLabel: t.teamsLabel,
      listPrice: t.listPrice,
      sellingPrice: t.sellingPrice,
      badge: t.badge,
    }));

    const textMap: Record<WebChatLanguage, string> = {
      english: `${addressPrefix}here are BidWar's one-time tournament plans with 25% special launch discounts already applied (all taxes included, zero monthly fees). Start with our 2-team Free Trial anytime!`,
      hinglish: `${addressPrefix}ye rahe BidWar ke one-time tournament plans — sabhi paid plans par 25% special discount pehle se applied hai (no monthly fee, GST included). Aap 2 teams ke saath bilkul FREE trial bhi test kar sakte hain!`,
      bengali: `${addressPrefix}এখানে BidWar-এর one-time টুর্নামেন্ট প্ল্যান ও ২৫% স্পেশাল ডিসকাউন্ট দেওয়া হলো (কোনো মাসিক চার্জ নেই, GST সহ)। আপনি ২টি টিম নিয়ে একদম ফ্রি ট্রায়াল শুরু করতে পারেন!`,
      nepali: `${addressPrefix}यहाँ BidWar को एक-पटकको टूर्नामेन्ट प्लान र २५% विशेष छुट दिइएको छ (कुनै मासिक शुल्क छैन, सबै कर समावेश)। २ टिमसम्मको फ्री ट्रायल पनि तुरुन्त सुरु गर्न सक्नुहुन्छ!`,
    };

    return {
      text: textMap[lang],
      topic: "pricing",
      intent: "ACTION_PRICING",
      card: {
        kind: "pricing",
        title: "One-Time Per-Tournament Pricing & 25% Off",
        pricingItems,
        links: [
          {
            label: "Create Free 2-Team Trial",
            subtitle: "Test operator console & mobile bidding free",
            href: "/organizer?tab=signup",
          },
          {
            label: "Open Full Pricing Page",
            subtitle: "Compare plans & activate license",
            href: "/pricing",
          },
        ],
      },
    };
  }

  if (action === "setup") {
    const textMap: Record<WebChatLanguage, string> = {
      english: `${addressPrefix}setting up a BidWar tournament takes under 5 minutes — 100% in your phone or laptop browser, with zero app downloads required for team owners or players.`,
      hinglish: `${addressPrefix}BidWar par tournament setup karna 5 minute se bhi kam ka kaam hai! Sab kuch phone ya laptop browser mein chalta hai — kisi owner ya player ko koi app download nahi karni padti.`,
      bengali: `${addressPrefix}BidWar-এ টুর্নামেন্ট সেটআপ করতে ৫ মিনিটেরও कम समय লাগে! সবকিছু ফোন বা ল্যাপটপ ব্রাউজারে চলে, কোনো অ্যাপ ডাউনলোড করতে হয় না।`,
      nepali: `${addressPrefix}BidWar मा टूर्नामेन्ट सेटअप गर्न ५ मिनेटभन्दा कम समय लाग्छ! सबै कुरा फोन वा ल्यापटप ब्राउजरमै चल्छ, कुनै एप डाउनलोड गर्नुपर्दैन।`,
    };

    const stepsByLang: Record<WebChatLanguage, string[]> = {
      english: [
        "1. Sign up free & create your tournament room (2 mins).",
        "2. Upload players via Excel/CSV or share a 1-tap QR registration link.",
        "3. Share PIN links with team owners & connect your stage LED / OBS stream.",
      ],
      hinglish: [
        "1. Free account banayein aur tournament room set karein (2 min).",
        "2. Excel/CSV se players import karein ya QR registration link share karein.",
        "3. Team owners ko browser PIN link bhejein aur stage LED / OBS connect karein.",
      ],
      bengali: [
        "১. ফ্রি অ্যাকাউন্ট তৈরি করে টুর্নামেন্ট রুম সেট করুন (২ মিনিট)।",
        "২. Excel/CSV দিয়ে প্লেয়ার আপলোড করুন বা QR রেজিস্ট্রেশন লিংক দিন।",
        "৩. টিম ওনারদের ব্রাউজার PIN লিংক পাঠান ও স্টেজ LED / OBS কানেक्ट করুন।",
      ],
      nepali: [
        "१. फ्री अकाउन्ट बनाएर टूर्नामेन्ट रूम सेट गर्नुहोस् (२ मिनेट)।",
        "२. Excel/CSV बाट खेलाडी अपलोड गर्नुहोस् वा QR दर्ता लिङ्क सेयर गर्नुहोस्।",
        "३. टिम ओनरलाई ब्राउजर PIN लिङ्क पठाउनुहोस् र स्टेज LED / OBS जोड्नुहोस्।",
      ],
    };

    return {
      text: textMap[lang],
      topic: "setup",
      intent: "ACTION_SETUP",
      card: {
        kind: "setup",
        title: "4-Step Zero-Chaos Tournament Setup",
        steps: stepsByLang[lang],
        links: [
          {
            label: "Create Free Tournament Now",
            subtitle: "Try with 2 teams at zero cost",
            href: "/organizer?tab=signup",
          },
          {
            label: "Try Interactive Budget Simulator",
            subtitle: "Preview purses & auction pacing",
            href: "/#simulator",
          },
        ],
      },
    };
  }

  if (action === "fan_pages") {
    const textMap: Record<WebChatLanguage, string> = {
      english: `${addressPrefix}fans, players, and team supporters can watch live player bids, squad rosters, and live match scorecards in real time on BidWar Live Fan Pages!`,
      hinglish: `${addressPrefix}BidWar Live Fan Pages par fans aur players real-time auction bids, team squads aur live match scorecards dekh sakte hain — bina login ke!`,
      bengali: `${addressPrefix}BidWar Live Fan Pages-এ ফ্যান এবং প্লেয়াররা রিয়েল-টাইম অকশন বিড, টিম স্কোয়াড এবং লাইভ ম্যাচ স্কোরকার্ড দেখতে পারবেন!`,
      nepali: `${addressPrefix}BidWar Live Fan Pages मा फ्यान र खेलाडीहरूले रियल-टाइम अक्सन बिड, टिम स्क्वाड र लाइभ म्याच स्कोरकार्ड हेर्न सक्छन्!`,
    };

    return {
      text: textMap[lang],
      topic: "fan_pages",
      intent: "ACTION_FAN_PAGES",
      card: {
        kind: "links",
        title: "Explore Live Tournaments & Fan Pages",
        links: [
          {
            label: "Upcoming & Live Auctions",
            subtitle: "Browse active public tournaments & live events",
            href: "/upcoming-auctions",
          },
          {
            label: "BPL Live Hub",
            subtitle: "See BidWar Premier League showcase & squads",
            href: "/bpl",
          },
        ],
      },
    };
  }

  if (action === "how_to_use") {
    const textMap: Record<WebChatLanguage, string> = {
      english: `${addressPrefix}here are section-wise How-To-Use guides so you can jump straight to the part you want to explore:`,
      hinglish: `${addressPrefix}yahan section-wise How-To-Use guides hain — aapko jo step dekhna hai us par seedhe click karein:`,
      bengali: `${addressPrefix}এখানে সেকশন-ভিত্তিক How-To-Use গাইড দেওয়া হলো — আপনার প্রয়োজনীয় অংশে সরাসরি ক্লিক করুন:`,
      nepali: `${addressPrefix}यहाँ सेक्सन अनुसार How-To-Use गाइडहरू छन् — आफूलाई चाहेको भागमा सिधै क्लिक गर्नुहोस्:`,
    };

    return {
      text: textMap[lang],
      topic: "how_to_use",
      intent: "ACTION_HOW_TO_USE",
      card: {
        kind: "links",
        title: "How to Use BidWar — Section-Wise Guides",
        links: [
          {
            label: "1. Getting Started: Your First Auction",
            subtitle: "Create tournament, set purse & team slots",
            href: "/how-to-use/how-to-run-your-first-auction",
          },
          {
            label: "2. Product Screens & LED / OBS Preview",
            subtitle: "See Operator Console, Mobile Bidding & 1080p LED",
            href: "/#auction-screens",
          },
          {
            label: "3. 4-Step Auction & Scoring Workflow",
            subtitle: "Registration → Bidding → Squad PDF → Live Scoring",
            href: "/#how-it-works",
          },
          {
            label: "4. Complete BidWar Software Guide Hub",
            subtitle: "All video tutorials, checklists & FAQs",
            href: "/how-to-use",
          },
          {
            label: "5. Auction Tips & Best Practices",
            subtitle: "Pro tips for smooth auction nights",
            href: "/auction-tips",
          },
        ],
      },
    };
  }

  // talk_to_team
  const prefillText = `Hi BidWar Team! I am ${visitor?.name?.trim() || "an organizer"}${visitor?.city?.trim() ? ` from ${visitor.city.trim()}` : ""}. I would like to discuss my upcoming tournament on BidWar.`;
  const waUrl = `${SUPPORT_CONTACT.whatsappUrl}?text=${encodeURIComponent(prefillText)}`;

  const textMap: Record<WebChatLanguage, string> = {
    english: `${addressPrefix}our BidWar tournament team would love to help! Drop your WhatsApp/phone number below for a quick callback, or tap "Chat on WhatsApp" to connect instantly.`,
    hinglish: `${addressPrefix}hamari BidWar team aapse turant connect karne ke liye ready hai! Apna WhatsApp/phone number niche share karein callback ke liye, ya seedhe WhatsApp par message karein.`,
    bengali: `${addressPrefix}আমাদের BidWar টিম আপনাকে সাহায্য করতে প্রস্তুত! কলব্যাকের জন্য নিচে আপনার WhatsApp/ফোন নম্বর দিন অথবা সরাসরি WhatsApp-এ চ্যাট করুন।`,
    nepali: `${addressPrefix}हाम्रो BidWar टिम हजुरलाई सहयोग गर्न तयार छ! कलब्याकका लागि तल आफ्नो WhatsApp/फोन नम्बर दिनुहोस् वा सिधै WhatsApp मा कुरा गर्नुहोस्।`,
  };

  return {
    text: textMap[lang],
    topic: "talk_to_team",
    intent: "ACTION_TALK_TO_TEAM",
    card: {
      kind: "handoff",
      title: "Connect with BidWar Team",
      phone: SUPPORT_CONTACT.phone,
      whatsappUrl: waUrl,
    },
  };
}

export function detectQuickActionFromText(text: string): WebChatActionKey | null {
  const clean = text.trim();
  if (!clean) return null;

  if (/\b(price|pricing|cost|rate|discount|offer|fee|charges|kitna|paisa|rupee|plan|plans|দাম|কত|খরচ|मूल्य|छुट|कति)\b/i.test(clean)) {
    return "pricing";
  }
  if (/\b(setup|easy|kaise\s+start|start\s+kaise|how\s+to\s+start|how\s+long|time\s+lagta|install|app\s+download)\b/i.test(clean)) {
    return "setup";
  }
  if (/\b(fan\s*page|live\s*fan|upcoming|watch\s*live|spectator|viewer)\b/i.test(clean)) {
    return "fan_pages";
  }
  if (/\b(how\s+to\s+use|tutorial|guide|academy|video|led|obs|help\s*guide|sikhe|seekhe)\b/i.test(clean)) {
    return "how_to_use";
  }
  if (/\b(talk\s+to\s+(?:team|human|agent|someone|bidwar)|call\s+me|callback|contact\s+team|whatsapp\s+team|baat\s+karni|phone\s+karo|sampark)\b/i.test(clean)) {
    return "talk_to_team";
  }
  return null;
}

export function buildDeterministicFreeTextFallback(
  text: string,
  lang: WebChatLanguage,
  visitor?: { name?: string | null; city?: string | null },
): string {
  const name = visitor?.name?.trim().split(/\s+/)[0];
  const prefix = name ? `${name}, ` : "";

  if (/^(?:hi|hello|hey|namaste|namaskar|hola|good\s+(?:morning|afternoon|evening))/i.test(text.trim())) {
    return buildWelcomeGreeting(lang, visitor?.name, visitor?.city);
  }

  switch (lang) {
    case "english":
      return `${prefix}thank you for your message! You can tap any option below (Pricing & Discounts, Ease of Setup, Live Fan Pages, How to Use, or Talk to BidWar Team), or share your phone number so our tournament expert can call you right back.`;
    case "bengali":
      return `${prefix}আপনার বার্তার জন্য ধন্যবাদ! নিচের অপশনগুলো (Pricing, Setup, Live Fan Pages, How to Use, বা Talk to BidWar Team) দেখুন অথবা আপনার ফোন নম্বর দিন—আমাদের টিম দ্রুত যোগাযোগ করবে।`;
    case "nepali":
      return `${prefix}हजुरको सन्देशको लागि धन्यवाद! तलका विकल्पहरू (Pricing, Setup, Live Fan Pages, How to Use, वा Talk to BidWar Team) हेर्नुहोस् वा फोन नम्बर दिनुहोस्—हाम्रो टिमले तुरुन्त सम्पर्क गर्नेछ।`;
    default:
      return `${prefix}aapke message ke liye shukriya! Aap niche diye options (Pricing & Discounts, Ease of Setup, Live Fan Pages, How to Use, ya Talk to BidWar Team) par click kar sakte hain, ya apna phone number de dein taaki hamari team turant call kar sake.`;
  }
}
