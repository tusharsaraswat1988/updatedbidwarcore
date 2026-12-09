import { useEffect, useRef, useState } from "react";
import { BadmintonSportIcon, CricketSportIcon } from "@/components/home/hero-sports-icons";
import { TournamentCalculator } from "@/components/home/tournament-calculator";
import type { LightboxItem } from "@/components/home/photo-lightbox";
import { centeredScrollLeft } from "@/lib/home-mobile-chrome";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_SHOWCASE_ICONS,
  PUBLIC_UI_ICONS,
} from "@/lib/public-icon-system";

const {
  arrowRight: ArrowRight,
  checkCircle: CheckCircle2,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  fullscreen: Maximize2,
  verified: ShieldCheck,
} = PUBLIC_UI_ICONS;

const AUCTION_SURFACES = [
  {
    id: "operator",
    title: "Auction Control",
    tag: "Control Room",
    icon: PUBLIC_SHOWCASE_ICONS.operator,
    desc: "Total auctioneer command: 1-click bid increments, countdown timer buzzer, category pool selector, RTM, retentions, and instant emergency undo.",
    img: "/assets/evidence/auction-control-live-operator.webp",
    alt: "BidWar Auction Control console interface showing player queue, timer, quick bid increments and team purses",
    features: [
      "1-Click Quick Bid Increments (10k, 25k, 50k, 1L pts)",
      "30s/45s/60s Countdown Timer with Buzzer Audio",
      "Category Pool Filtering (Marquee, Batsmen, Bowlers, All-Rounders)",
      "Instant 1-Click Undo Button for misclicks or disputed bids",
    ],
  },
  {
    id: "owner",
    title: "Team Bidding Screen",
    tag: "Mobile Web App",
    icon: PUBLIC_SHOWCASE_ICONS.owner,
    desc: "Team owners place real-time bids directly from their mobile phones without app installation. Built-in purse guard prevents overspending and enforces squad quotas.",
    img: "/assets/evidence/team-bidding-screen.webp",
    alt: "BidWar Team Bidding Screen Web App on smartphone",
    features: [
      "Zero App Store Install — Opens instantly via secure tournament link & PIN",
      "Intelligent Purse Guard prevents bidding higher than available budget",
      "Live Squad Quota tracker with category slots remaining",
      "Tactile Bid Confirmation with real-time leading bidder feedback",
    ],
  },
  {
    id: "live-view",
    title: "Live Auction View",
    tag: "Remote Spectator",
    isPortrait: true,
    icon: PUBLIC_SHOWCASE_ICONS.liveView,
    desc: "Real-time spectator portal for team members, players, fans, and remote stakeholders who want to follow the auction live from any location.",
    img: "/assets/evidence/live-auction-view.webp",
    alt: "BidWar Live Auction Remote Spectator View showing live player card, real-time bid, team purse balances, and cheer button",
    features: [
      "Live spectator room accessible from anywhere on any phone or PC",
      "Live Lot Tracking showing current player on hammer and live bids",
      "Real-time squad allotment updates & remaining team purse display",
      "Shareable link for WhatsApp groups, remote sponsors & players at home",
    ],
  },
  {
    id: "alerts",
    title: "Communications",
    tag: "Instant Alerts",
    isPortrait: true,
    icon: PUBLIC_SHOWCASE_ICONS.alerts,
    desc: "Automated WhatsApp, SMS, and email notifications dispatched to players, franchise owners, and captains as soon as allotments happen.",
    img: "/assets/evidence/automated-communications-sms.webp",
    alt: "BidWar instant player allotment SMS alert with congratulations message and winning team details",
    features: [
      "Instant WhatsApp & SMS sent to sold players with winning team & points",
      "Official Team Owner Confirmation Emails with allotment slips",
      "Unsold Player Alerts with invite to accelerated Round 2",
      "Automated Squad WhatsApp group invites & roster announcements",
    ],
  },
  {
    id: "reports",
    title: "Reports & Exports",
    tag: "Post-Auction",
    icon: PUBLIC_SHOWCASE_ICONS.reports,
    desc: "Comprehensive post-auction reporting and data export. Generate clean rosters, category expenditure breakdowns, and captain sheets in seconds.",
    img: "/assets/evidence/reports-catalogue-dashboard.webp",
    alt: "BidWar Report Catalogue dashboard showing Top 5 Sold Players poster showcase, PDF, Excel, and CSV export options",
    features: [
      "1-Click Excel / CSV Full Squad Export ready before the crowd leaves",
      "Purse Spend Analysis & category allocation breakdowns per franchise",
      "Printable High-Res PDF Player Allotment Cards for team managers",
      "Complete Audit Log of every bid transaction and timestamp",
    ],
  },
] as const;

export function ArenaPlayerAuctionExperience({
  onOpenLightbox,
  goSignup,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  goSignup: () => void;
}) {
  const [activeTab, setActiveTab] = useState(0);
  const current = AUCTION_SURFACES[activeTab] || AUCTION_SURFACES[0];
  const tabsScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleSelect = (e: Event) => {
      const custom = e as CustomEvent<{ index?: number }>;
      if (
        typeof custom.detail?.index === "number" &&
        custom.detail.index >= 0 &&
        custom.detail.index < AUCTION_SURFACES.length
      ) {
        setActiveTab(custom.detail.index);
      }
    };
    window.addEventListener("bidwar:select-surface", handleSelect);
    return () => window.removeEventListener("bidwar:select-surface", handleSelect);
  }, []);

  useEffect(() => {
    const container = tabsScrollRef.current;
    const tab = container?.querySelector<HTMLElement>(`[data-surface-index="${activeTab}"]`);
    if (!container || !tab) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tabLeft =
      tab.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
    container.scrollTo({
      left: centeredScrollLeft(container.clientWidth, tabLeft, tab.offsetWidth),
      behavior: reduce ? "auto" : "smooth",
    });
  }, [activeTab]);

  const scrollTabs = (direction: "left" | "right") => {
    if (!tabsScrollRef.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scrollAmount = Math.max(180, tabsScrollRef.current.clientWidth * 0.7);
    tabsScrollRef.current.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: reduce ? "auto" : "smooth",
    });
  };

  const handleInspect = () => {
    onOpenLightbox(
      AUCTION_SURFACES.map((s) => ({
        src: s.img,
        title: s.title,
        description: s.desc,
        tag: s.tag,
        alt: s.alt,
        isPortrait: "isPortrait" in s ? s.isPortrait : false,
      })),
      activeTab,
    );
  };

  return (
    <section
      id="auction-screens"
      data-alias="surfaces"
      className="arena-surface-midnight relative border-b border-white/10 py-16 sm:py-22 scroll-mt-20"
    >
      <span id="experience-bidding" className="sr-only" aria-hidden="true" />
      <span id="surfaces" className="sr-only" aria-hidden="true" />
      <span id="features" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-5">
        {/* Full-Width Cinematic Stage Header Banner */}
        <div className="relative mb-10 overflow-hidden rounded-3xl border border-white/15 bg-[#0B1224]">
          <img
            src="/assets/arena/auction-stage-banner.webp"
            alt="Luxury auction auditorium stage illuminated by warm champagne gold spotlights"
            width={1280}
            height={720}
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B1224] via-[#0B1224]/88 to-[#0B1224]/45"
          />
          <div className="relative z-10 flex flex-col gap-6 p-6 sm:p-10 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B82E]">
                05 · Player Auction Experience
              </p>
              <h2 className="text-display-lg mt-2.5 text-white">
                Authentic Command Room. Zero Bidding Chaos.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Every interface below is captured directly from BidWar&rsquo;s live auction engine — from the operator desk and phone bidding room to instant WhatsApp alerts and Excel squad reports.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <a
                href="/organizer?tab=signup"
                onClick={(e) => {
                  e.preventDefault();
                  goSignup();
                }}
                className="arena-btn-gold inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2.5 text-xs"
              >
                <span>Test 2-Team Free Auction</span>
                <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Screen Tabs (preserves data-surface-tab & min-w-0 flex-1 overflow-x-auto) */}
        <div className="relative mb-5 flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => scrollTabs("left")}
            aria-label="Scroll auction product screens left"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-[#0B1224] text-slate-200 transition hover:border-[#F5B82E]/50 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </button>

          <div
            ref={tabsScrollRef}
            role="tablist"
            aria-label="Auction experience product screens"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              const next =
                event.key === "ArrowRight"
                  ? Math.min(AUCTION_SURFACES.length - 1, activeTab + 1)
                  : Math.max(0, activeTab - 1);
              setActiveTab(next);
            }}
            className="min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain py-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div className="flex w-max gap-2">
              {AUCTION_SURFACES.map((s, idx) => {
                const Icon = s.icon;
                const selected = activeTab === idx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    data-surface-tab=""
                    data-surface-index={idx}
                    aria-selected={selected}
                    onClick={() => setActiveTab(idx)}
                    className={`flex min-h-11 shrink-0 snap-start cursor-pointer items-center gap-2.5 rounded-xl border px-4 py-2 text-left transition ${
                      selected
                        ? "border-[#F5B82E] bg-[#F5B82E] text-[#0B1224] shadow-md"
                        : "border-white/15 bg-[#0B1224]/70 text-slate-200 hover:border-white/30 hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${selected ? "text-[#0B1224]" : "text-[#F5B82E]"}`}
                      strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap text-xs font-bold">{s.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => scrollTabs("right")}
            aria-label="Scroll auction product screens right"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-[#0B1224] text-slate-200 transition hover:border-[#F5B82E]/50 hover:text-white"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </button>
        </div>

        {/* Authentic Product Display Panel */}
        <div className="relative min-w-0 overflow-hidden rounded-3xl border border-white/15 bg-[#0B1224] p-5 shadow-2xl sm:p-7 lg:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <div className="flex items-center gap-2.5 font-mono text-xs text-slate-400">
                <span className="font-semibold uppercase tracking-[0.14em] text-[#F5B82E]">
                  {current.tag}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Screen 0{activeTab + 1} / 0{AUCTION_SURFACES.length}
                </span>
              </div>
              <h3 className="mt-1 text-2xl font-extrabold text-white lg:text-3xl">
                {current.title}
              </h3>
            </div>

            <button
              type="button"
              onClick={handleInspect}
              aria-label={`Open fullscreen view of ${current.title}`}
              className="arena-btn-ghost-dark inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Fullscreen Capture</span>
            </button>
          </div>

          <div className="grid min-w-0 gap-7 lg:grid-cols-[1.22fr_0.78fr] lg:items-center">
            {"isPortrait" in current && current.isPortrait ? (
              <div className="relative flex min-h-[380px] items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#151F38] p-5 sm:min-h-[440px] sm:p-6">
                <div className="relative z-10 flex aspect-[9/18.5] w-[210px] flex-col overflow-hidden rounded-[36px] border-[3px] border-slate-600 bg-black shadow-2xl sm:w-[235px]">
                  <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex justify-center">
                    <div className="flex h-3.5 w-20 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-black">
                      <span className="h-1.5 w-1.5 rounded-full bg-neutral-900" />
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-900/60" />
                    </div>
                  </div>
                  <div className="relative flex-1 overflow-hidden bg-neutral-950">
                    <img
                      src={current.img}
                      alt={current.alt}
                      width={235}
                      height={482}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain object-top"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative flex aspect-video flex-col overflow-hidden rounded-2xl border border-white/15 bg-black shadow-xl">
                <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#151F38] px-3.5 py-2">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
                  </div>
                  <span className="truncate px-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-300">
                    {current.title} — Authentic BidWar UI
                  </span>
                  <div className="w-8" />
                </div>
                <div className="relative flex-1 overflow-hidden bg-black">
                  <img
                    src={current.img}
                    alt={current.alt}
                    width={1280}
                    height={720}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain object-center"
                  />
                </div>
              </div>
            )}

            <div className="min-w-0">
              <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                {current.desc}
              </p>

              <div className="mt-5 space-y-3">
                {current.features.map((f, i) => (
                  <div key={i} className="flex items-start gap-2.5 text-sm text-slate-100">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#00BFA5]"
                      strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                      aria-hidden="true"
                    />
                    <span>{f}</span>
                  </div>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="/organizer?tab=signup"
                  onClick={(e) => {
                    e.preventDefault();
                    goSignup();
                  }}
                  className="arena-btn-gold inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs"
                >
                  <span>Try This in Free Trial</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const SCORING_SCREENS = {
  cricket: {
    label: "Cricket Scoring",
    badge: "CRICKET OPERATIONS · INDEPENDENT OR AUCTION-LINKED",
    title: "Live Ball-by-Ball Scoring, Match Hub & NRR Points Tables",
    desc: "Operate Cricket tournaments with or without an auction. Schedule fixtures, score ball-by-ball on any mobile or laptop, compute Net Run Rate automatically, and publish live fan scorecards.",
    primaryImg: "/assets/evidence/cricket-scoring-dashboard.webp",
    primaryAlt: "Actual BidWar Cricket Operations Matches Hub showing live, scheduled, and completed matches",
    primaryCaption: "BidWar Cricket Matches Hub — Fixtures, Toss & Live Scoring",
    secondaryImg: "/assets/evidence/cricket-standings-table.webp",
    secondaryAlt: "Actual BidWar Cricket Standings & Points Table with Net Run Rate and Man of the Match leaderboard",
    secondaryCaption: "Auto-Calculated Points Table, Net Run Rate & MVP Awards",
    points: [
      "T20, T10, and Box Cricket rule configurations",
      "Instant ball-by-ball undo, extras, wickets & powerplay overs",
      "Automatic NRR standings & Man of the Match leaderboards",
      "Works standalone (Scoring-only) or linked with Auction squads",
    ],
    href: "/cricket-auction-software",
    linkLabel: "Explore Cricket Platform",
  },
  badminton: {
    label: "Badminton Scoring",
    badge: "BADMINTON OPERATIONS · MULTI-COURT ENGINE",
    title: "Parallel Court Control, Singles & Doubles Scoring & Brackets",
    desc: "Run multi-court badminton leagues cleanly from one control center. Assign courts, launch point-by-point scorer pads, track live scores simultaneously, and stream to venue displays.",
    primaryImg: "/assets/evidence/badminton-scoring-hub.webp",
    primaryAlt: "Actual BidWar Badminton Operations live matches hub showing Court 1 and Court 2 live scores",
    primaryCaption: "BidWar Badminton Operations — Live Multi-Court Match Control",
    secondaryImg: "/assets/evidence/vnbl-top5-leaderboard.webp",
    secondaryAlt: "Real Vyapari Network Badminton League 3.0 stage display powered by BidWar",
    secondaryCaption: "Proven at Vyapari Network Badminton League (Men & Women Editions)",
    points: [
      "Simultaneous multi-court live scoreboards (Court 1, Court 2, etc.)",
      "Singles, Doubles & Team Tie competition formats",
      "Dedicated mobile scorer PIN login with instant court sync",
      "Category-wise standings, knockouts & sponsor displays",
    ],
    href: "/badminton-scoring-software",
    linkLabel: "Explore Badminton Platform",
  },
} as const;

export function ArenaScoringShowcase({
  onOpenLightbox,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
}) {
  const [sport, setSport] = useState<"cricket" | "badminton">("cricket");
  const active = SCORING_SCREENS[sport];

  const inspectScoring = (index: number) => {
    onOpenLightbox(
      [
        {
          src: active.primaryImg,
          title: active.primaryCaption,
          description: active.desc,
          tag: active.label,
          alt: active.primaryAlt,
        },
        {
          src: active.secondaryImg,
          title: active.secondaryCaption,
          description: active.desc,
          tag: active.label,
          alt: active.secondaryAlt,
        },
      ],
      index,
    );
  };

  return (
    <section
      id="scoring-showcase"
      className="arena-surface-warm relative border-b border-slate-300/70 py-16 sm:py-22 scroll-mt-20"
    >
      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-9 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#008975]">
              06 · Cricket &amp; Badminton Scoring
            </p>
            <h2 className="text-display-lg mt-2.5 text-[#0B1224]">
              Real Match Operations. Captured Straight From Production.
            </h2>
          </div>

          {/* Interactive Sport Switcher */}
          <div
            role="tablist"
            aria-label="Select sports scoring showcase"
            className="inline-flex w-fit rounded-xl border border-slate-300 bg-white p-1 shadow-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sport === "cricket"}
              onClick={() => setSport("cricket")}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                sport === "cricket"
                  ? "bg-[#0B1224] text-[#F6F4EF] shadow-xs"
                  : "text-slate-700 hover:text-[#0B1224]"
              }`}
            >
              <CricketSportIcon className="h-4 w-4 text-[#00BFA5]" aria-hidden="true" />
              <span>Cricket Scoring</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sport === "badminton"}
              onClick={() => setSport("badminton")}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                sport === "badminton"
                  ? "bg-[#0B1224] text-[#F6F4EF] shadow-xs"
                  : "text-slate-700 hover:text-[#0B1224]"
              }`}
            >
              <BadmintonSportIcon className="h-4 w-4 text-sky-500" aria-hidden="true" />
              <span>Badminton Scoring</span>
            </button>
          </div>
        </div>

        {/* Professional Device Mockup Stage */}
        <div className="grid gap-8 lg:grid-cols-[1.28fr_0.72fr] lg:items-center">
          <div className="grid gap-5">
            {/* Primary Desktop Browser Mockup */}
            <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-200 bg-[#151F38] px-4 py-2.5 text-white">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F5B82E]/90" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#00BFA5]/90" />
                </div>
                <span className="truncate px-3 font-mono text-[10.5px] font-medium text-slate-300">
                  {active.primaryCaption}
                </span>
                <button
                  type="button"
                  onClick={() => inspectScoring(0)}
                  aria-label={`Fullscreen ${active.primaryCaption}`}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-semibold text-white hover:bg-white/20"
                >
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Zoom</span>
                </button>
              </div>
              <div className="bg-slate-100">
                <img
                  src={active.primaryImg}
                  alt={active.primaryAlt}
                  width={1280}
                  height={800}
                  loading="lazy"
                  decoding="async"
                  className="w-full object-contain"
                />
              </div>
            </div>

            {/* Companion Device Frame */}
            <div className="grid gap-4 sm:grid-cols-[0.65fr_0.35fr] sm:items-center">
              <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-md">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3.5 py-2">
                  <span className="truncate font-mono text-[10px] font-bold uppercase tracking-wider text-slate-700">
                    {active.secondaryCaption}
                  </span>
                  <button
                    type="button"
                    onClick={() => inspectScoring(1)}
                    aria-label={`Fullscreen ${active.secondaryCaption}`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Maximize2 className="h-3 w-3" aria-hidden="true" />
                    <span>View</span>
                  </button>
                </div>
                <img
                  src={active.secondaryImg}
                  alt={active.secondaryAlt}
                  width={1280}
                  height={800}
                  loading="lazy"
                  decoding="async"
                  className="w-full object-cover"
                />
              </div>

              <div className="rounded-2xl border border-slate-300/80 bg-[#0B1224] p-5 text-[#F6F4EF] shadow-md">
                <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00BFA5]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Independent Modules</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  Run Sports Scoring standalone without an auction, or connect your auctioned squads seamlessly with 1 click.
                </p>
              </div>
            </div>
          </div>

          {/* Right Capabilities Breakdown */}
          <div className="rounded-3xl border border-slate-300/80 bg-white p-6 shadow-md sm:p-8">
            <span className="inline-flex rounded-full border border-[#00BFA5]/30 bg-[#00BFA5]/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00796B]">
              {active.badge}
            </span>
            <h3 className="mt-4 text-2xl font-extrabold text-[#0B1224]">
              {active.title}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              {active.desc}
            </p>

            <div className="mt-6 space-y-3 border-t border-slate-200 pt-5">
              {active.points.map((pt) => (
                <div key={pt} className="flex items-start gap-2.5 text-sm text-slate-800">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#00BFA5]"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                  <span>{pt}</span>
                </div>
              ))}
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="/organizer?tab=signup"
                className="arena-btn-navy inline-flex min-h-11 items-center gap-2 rounded-xl px-5 py-2.5 text-xs"
              >
                <span>Launch Scoring Tournament</span>
                <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </a>
              <a
                href={active.href}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-[#F6F4EF] px-4 py-2.5 text-xs font-bold text-[#0B1224] transition hover:border-slate-400"
              >
                <span>{active.linkLabel}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ArenaBroadcastShowcase({
  onOpenLightbox,
  goSignup,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  goSignup: () => void;
}) {
  const broadcastItems: LightboxItem[] = [
    {
      src: "/assets/evidence/live-led-screen.webp",
      title: "1080p60 Venue Stage LED Display",
      description: "Live player card, hammer timer, bid counter, SOLD/UNSOLD reveal & rotating sponsor ticker.",
      tag: "Stage LED",
      alt: "BidWar 1080p60 live venue LED stage screen interface",
    },
    {
      src: "/assets/evidence/obs-live-overlay.webp",
      title: "OBS / vMix Broadcast Lower-Third Overlay",
      description: "Transparent alpha-channel browser source overlay for YouTube Live & Facebook broadcasts.",
      tag: "OBS Overlay",
      alt: "BidWar OBS Livestream transparent lower-third broadcast overlay",
    },
    {
      src: "/assets/evidence/vnbl-womens-purse-auctioneer.webp",
      title: "Live Team Purse Wall on Stage",
      description: "Real venue photography from VNBL Women's Edition showing synchronized 6-team purse telemetry.",
      tag: "Real Stage",
      alt: "Live 6-team purse wall running on giant stage LED at VNBL",
    },
    {
      src: "/assets/evidence/vnbl-top5-leaderboard.webp",
      title: "Top 5 Sold Players Stage Leaderboard",
      description: "Real-time leaderboard rendered directly onto the auditorium LED wall.",
      tag: "Leaderboard",
      alt: "Top 5 sold players leaderboard displayed on VNBL stage LED wall",
    },
  ];

  return (
    <section
      id="broadcast-obs"
      className="arena-surface-navy relative border-b border-white/10 py-16 sm:py-22 scroll-mt-20"
    >
      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-10 grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#00BFA5]">
              07 · Broadcast &amp; OBS Production Suite
            </p>
            <h2 className="text-display-lg mt-2.5 text-white">
              LED Walls, Scoreboards &amp; Live Stream Overlays. Built In.
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-300">
            Connect any venue LED projector or OBS Studio feed in seconds. Display live bids, team purses, match scores, and sponsor rotations without hiring an external graphics team.
          </p>
        </div>

        {/* 4-Card Asymmetric Visual Showcase */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          {broadcastItems.map((item, idx) => {
            const span = idx === 0 || idx === 3 ? "lg:col-span-7" : "lg:col-span-5";
            return (
              <button
                key={item.title}
                type="button"
                onClick={() => onOpenLightbox(broadcastItems, idx)}
                className={`group relative flex min-h-[260px] cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-white/15 bg-[#151F38] text-left transition-all hover:border-[#F5B82E]/50 ${span}`}
              >
                <img
                  src={item.src}
                  alt={item.alt || item.title}
                  width={960}
                  height={540}
                  loading="lazy"
                  decoding="async"
                  className="arena-zoom-media h-56 w-full object-cover object-top sm:h-64"
                />
                <div className="flex flex-1 flex-col justify-between border-t border-white/10 bg-[#151F38] p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#F5B82E]">
                      {item.tag}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 group-hover:text-white">
                      <Maximize2 className="h-3 w-3" aria-hidden="true" />
                      Inspect
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-bold text-white sm:text-lg">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive Broadcast Simulator Embedded Directly inside Arena Navy Broadcast Band */}
        <div className="bw-broadcast-dark mt-12 [&>section]:!max-w-none [&>section]:!px-0 [&>section]:!py-0">
          <TournamentCalculator variant="dark" onStartTrial={goSignup} />
        </div>
      </div>
    </section>
  );
}
