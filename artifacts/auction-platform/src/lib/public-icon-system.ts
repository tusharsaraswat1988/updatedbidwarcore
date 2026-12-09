import type { ComponentType } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  ChartNoAxesCombined,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clock,
  CreditCard,
  FileSpreadsheet,
  Gamepad2,
  Gavel,
  Globe,
  Laptop,
  LayoutGrid,
  Lightbulb,
  Mail,
  MapPin,
  Maximize2,
  Menu,
  MessageSquare,
  MonitorPlay,
  Newspaper,
  Phone,
  Play,
  Plus,
  Quote,
  Radio,
  RadioTower,
  Shield,
  ShieldCheck,
  Smartphone,
  Target,
  Trophy,
  Tv,
  UserCheck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { SiFacebook, SiInstagram, SiX, SiYoutube } from "react-icons/si";

/**
 * BidWar Public Icon System — Centralized Standard
 *
 * Rules for all public marketing surfaces (`.bw-home-light`):
 * 1. Default library: `lucide-react` exclusively for UI, product, and navigation icons.
 * 2. Brand marks: `react-icons/si` (Simple Icons) exclusively for genuine third-party social brand marks.
 * 3. Stroke weight: `1.75` uniform across all Lucide icons (enforced via `PUBLIC_ICON_STROKE_WIDTH` and CSS `.bw-home-light .lucide`).
 * 4. Size hierarchy:
 *    - `xs`: `h-3.5 w-3.5` (14px) — inline badges, compact indicators, inline metadata
 *    - `sm`: `h-4 w-4` (16px) — buttons, form labels, checklist items, dropdown chevrons
 *    - `md`: `h-[18px] w-[18px]` (18px) — product discovery cards, social marks, contact list items
 *    - `lg`: `h-5 w-5` (20px) — navigation drawer trigger, modal controls, media actions
 * 5. Prohibited on public marketing surfaces:
 *    - Emoji glyphs (e.g. 🏆, ⚡) as UI icons
 *    - Unicode symbols replacing real icons (→, ✕, ▲, ▼, ◆, ★, +)
 *    - Raw hand-coded inline `<svg>` icons when a Lucide or Simple Icon exists
 *    - Decorative filler icons (e.g. Sparkles on section headings)
 * 6. Accessibility:
 *    - Decorative icons paired with visible text MUST pass `aria-hidden="true"`.
 *    - Icon-only interactive buttons MUST carry a descriptive `aria-label`.
 *
 * Scope boundary:
 * - Applies ONLY to public marketing routes (`.bw-home-light`).
 * - Dark broadcast screens, LED displays, live scoring pads, and operator rooms maintain their own high-contrast visual systems.
 */

export const PUBLIC_ICON_STROKE_WIDTH = 1.75 as const;

export const PUBLIC_ICON_SIZES = {
  xs: "h-3.5 w-3.5",
  sm: "h-4 w-4",
  md: "h-[18px] w-[18px]",
  lg: "h-5 w-5",
} as const;

export const PUBLIC_PRODUCT_ICONS = {
  playerAuctions: Gavel,
  cricketScoring: ChartNoAxesCombined,
  badmintonScoring: Trophy,
  broadcastObs: MonitorPlay,
} as const satisfies Record<string, LucideIcon>;

export const PUBLIC_SHOWCASE_ICONS = {
  operator: Laptop,
  owner: Smartphone,
  led: Tv,
  obs: Radio,
  fanPages: RadioTower,
  liveView: RadioTower,
  alerts: MessageSquare,
  reports: FileSpreadsheet,
} as const satisfies Record<string, LucideIcon>;

export const PUBLIC_UI_ICONS = {
  liveFanPages: RadioTower,
  arrowRight: ArrowRight,
  arrowUpRight: ArrowUpRight,
  arrowUp: ArrowUp,
  chevronDown: ChevronDown,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  menu: Menu,
  close: X,
  check: Check,
  checkCircle: CheckCircle2,
  play: Play,
  fullscreen: Maximize2,
  guide: BookOpen,
  quote: Quote,
  verified: ShieldCheck,
  shield: Shield,
  clock: Clock,
  plus: Plus,
  phone: Phone,
  mail: Mail,
  location: MapPin,
  globe: Globe,
  organisation: Trophy,
  brand: Building2,
  demoMessage: MessageSquare,
  analytics: BarChart3,
  teams: Users,
  players: UserCheck,
  purse: Wallet,
  payments: CreditCard,
  reports: FileSpreadsheet,
  tournament: LayoutGrid,
  tips: Lightbulb,
  blog: Newspaper,
  broadcast: Tv,
  obs: Radio,
  howToUse: BookOpen,
} as const satisfies Record<string, LucideIcon>;

export const PUBLIC_NAV_ICONS = {
  playerAuctions: Gavel,
  cricketScoring: ChartNoAxesCombined,
  badmintonScoring: Trophy,
  broadcastObs: MonitorPlay,
  fanPages: RadioTower,
  communications: MessageSquare,
  reportsExports: FileSpreadsheet,
  howToUse: BookOpen,
  ourClients: Users,
  blog: Newspaper,
  businessLeague: Building2,
} as const satisfies Record<string, LucideIcon>;

export const PUBLIC_SPORT_ICONS = {
  cricket: ChartNoAxesCombined,
  football: Shield,
  kabaddi: Users,
  badminton: Trophy,
  basketball: Target,
  volleyball: Award,
  esports: Gamepad2,
  corporate: Building2,
} as const satisfies Record<string, LucideIcon>;

export type PublicSocialBrandKey = "IN" | "FB" | "YT" | "TW";

export const PUBLIC_SOCIAL_ICONS: Record<
  PublicSocialBrandKey,
  ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  IN: SiInstagram,
  FB: SiFacebook,
  YT: SiYoutube,
  TW: SiX,
};

/**
 * Documented icon mapping table used for audits and automated boundary verification.
 */
export const BIDWAR_ICON_MAPPING = [
  { concept: "Player Auctions", icon: "Gavel", library: "lucide-react", size: "md (18px)" },
  { concept: "Cricket Scoring", icon: "ChartNoAxesCombined", library: "lucide-react", size: "md (18px)" },
  { concept: "Badminton Scoring", icon: "Trophy", library: "lucide-react", size: "md (18px)" },
  { concept: "Broadcast & OBS", icon: "MonitorPlay", library: "lucide-react", size: "md (18px)" },
  { concept: "Fan Pages", icon: "RadioTower", library: "lucide-react", size: "md (18px)" },
  { concept: "Communications", icon: "MessageSquare", library: "lucide-react", size: "md (18px)" },
  { concept: "Reports & Exports", icon: "FileSpreadsheet", library: "lucide-react", size: "md (18px)" },
  { concept: "How to Use / Blog / Clients / League", icon: "BookOpen, Newspaper, Users, Building2", library: "lucide-react", size: "md (18px)" },
  { concept: "Navigation Menu / Close", icon: "Menu / X", library: "lucide-react", size: "lg (20px)" },
  { concept: "Directional CTAs", icon: "ArrowRight / ArrowUpRight", library: "lucide-react", size: "sm (16px)" },
  { concept: "Verification & Trust", icon: "Check / CheckCircle2 / ShieldCheck", library: "lucide-react", size: "sm (16px)" },
  { concept: "Social Brand Marks", icon: "SiInstagram, SiFacebook, SiYoutube, SiX", library: "react-icons/si", size: "md (18px)" },
] as const;
