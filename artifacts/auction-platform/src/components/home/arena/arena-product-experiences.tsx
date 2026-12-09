import { useEffect, useRef, useState } from "react";
import { AuctionExperienceSimulator } from "@/components/home/auction-experience-simulator";
import type { LightboxItem } from "@/components/home/photo-lightbox";
import { centeredScrollLeft } from "@/lib/home-mobile-chrome";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_NAV_ICONS,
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
    id: "auction-control",
    step: "01",
    title: "Auction Control",
    tag: "Control Room",
    icon: PUBLIC_NAV_ICONS.playerAuctions,
    desc: "Total auctioneer command with 1-click bid increments, countdown timer, category pool filters, RTM, and instant undo.",
    img: "/assets/evidence/auction-control-live-operator.webp",
    alt: "BidWar Auction Control desk showing player queue, timer, quick bid increments and team purses",
    features: [
      "1-Click Quick Bid Increments (10k, 25k, 50k, 1L pts)",
      "Category Pool Filtering, Retentions & Instant Undo",
      "Real-time Remaining Purse & Max-Bid telemetry",
    ],
  },
  {
    id: "team-build",
    step: "02",
    title: "Team Build",
    tag: "Franchise & Purses",
    icon: PUBLIC_NAV_ICONS.ourClients,
    desc: "Build franchises, configure virtual points purses, calculate automatic max-bid guardrails, and issue owner access codes in one grid.",
    img: "/assets/evidence/team-build-grid.webp",
    alt: "BidWar Franchise Teams builder displaying budgets, spent totals, remaining purse, max bid and owner access codes",
    features: [
      "Automatic Max Bid Per Player guardrail calculation",
      "Unique Owner Access Codes & 1-click Owner Panel links",
      "Live Budget, Spent, Remaining & Reserved tracking",
    ],
  },
  {
    id: "fan-pages",
    step: "03",
    title: "Fan Pages",
    tag: "Public Spectator Portal",
    icon: PUBLIC_NAV_ICONS.fanPages,
    desc: "Public mobile-friendly Fan Pages keep players, owners, and supporters connected with live purses, team rosters, sponsor strips, and cheering.",
    img: "/assets/evidence/fan-pages-live.webp",
    alt: "BidWar public Fan Page showing Sold/Left counters, team purses and live fan cheer feed",
    features: [
      "Real-time Sold, Left, Unsold & Retained lot counters",
      "Live Franchise Purse Left & Squad Size cards",
      "Built-in Sponsor strip & Live Fan Cheer engagement",
    ],
  },
  {
    id: "communications",
    step: "04",
    title: "Communications",
    tag: "WhatsApp Media Alerts",
    isPortrait: true,
    icon: PUBLIC_NAV_ICONS.communications,
    desc: "Dispatch automated WhatsApp celebration messages complete with custom 4:5 Player Sold poster graphics directly to players and owners.",
    img: "/assets/evidence/whatsapp-media-communications.webp",
    alt: "BidWar WhatsApp Communication Center live preview with 4:5 Player Sold graphic and Official Business Account message",
    features: [
      "Meta-approved WhatsApp templates with 4:5 Poster Header",
      "Auto-resolved player name, team, winning bid & tournament",
      "High-res 1080x1350 social poster export alongside dispatch",
    ],
  },
  {
    id: "reports",
    step: "05",
    title: "Reports & Exports",
    tag: "Post-Auction",
    icon: PUBLIC_NAV_ICONS.reportsExports,
    desc: "Generate clean franchise rosters, Top 5 Sold Player showcases, purse spend breakdowns, and printable PDF or Excel sheets in seconds.",
    img: "/assets/evidence/reports-catalogue-dashboard.webp",
    alt: "BidWar Reports Catalogue dashboard with Top 5 Sold Players showcase, Excel, CSV and PDF exports",
    features: [
      "1-Click Excel & CSV full squad exports",
      "Top Sold Players visual poster & category spend summary",
      "Complete audit log of every allotment & timestamp",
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
        title: `${s.step}. ${s.title}`,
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
      className="arena-surface-midnight relative border-b border-white/10 py-14 sm:py-20 scroll-mt-20"
    >
      <span id="experience-bidding" className="sr-only" aria-hidden="true" />
      <span id="surfaces" className="sr-only" aria-hidden="true" />
      <span id="features" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-5">
        {/* Chapter Heading */}
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B82E]">
              04 · Complete Auction Experience
            </p>
            <h2 className="text-display-lg mt-2 text-white">
              Command Every Bid From Draft Room to Final Report.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              A complete five-stage auction workflow — from Auction Control and Team Build to live Fan Pages, WhatsApp media alerts, and post-auction exports.
            </p>
          </div>
          <a
            href="/organizer?tab=signup"
            onClick={(e) => {
              e.preventDefault();
              goSignup();
            }}
            className="arena-btn-gold inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-5 py-2.5 text-xs"
          >
            <span>Test 2-Team Free Auction</span>
            <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </a>
        </div>

        {/* 5-Stage Sequence Tabs */}
        <div className="relative mb-5 flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => scrollTabs("left")}
            aria-label="Scroll auction product screens left"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0B1224] text-slate-200 transition hover:border-[#F5B82E]/50 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </button>

          <div
            ref={tabsScrollRef}
            role="tablist"
            aria-label="Complete auction experience screens"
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
                    className={`flex min-h-11 shrink-0 snap-start cursor-pointer items-center gap-2.5 rounded-lg border px-4 py-2 text-left transition ${
                      selected
                        ? "border-[#F5B82E] bg-[#F5B82E] text-[#0B1224] shadow-md"
                        : "border-white/15 bg-[#0B1224]/80 text-slate-200 hover:border-white/30 hover:text-white"
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] ${selected ? "text-[#0B1224]" : "text-slate-400"}`}
                      strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap text-xs font-bold">
                      {s.step}. {s.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => scrollTabs("right")}
            aria-label="Scroll auction product screens right"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#0B1224] text-slate-200 transition hover:border-[#F5B82E]/50 hover:text-white"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </button>
        </div>

        {/* Active Stage Viewport */}
        <div className="relative min-w-0 overflow-hidden rounded-xl border border-white/15 bg-[#0B1224] p-5 shadow-2xl sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F5B82E]">
                {current.step} · {current.tag}
              </p>
              <h3 className="mt-1 text-xl font-extrabold text-white sm:text-2xl">
                {current.title}
              </h3>
            </div>

            <button
              type="button"
              onClick={handleInspect}
              aria-label={`Open fullscreen view of ${current.title}`}
              className="arena-btn-ghost-dark inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs"
            >
              <Maximize2 className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Fullscreen</span>
            </button>
          </div>

          <div className="grid min-w-0 gap-7 lg:grid-cols-[1.24fr_0.76fr] lg:items-center">
            {"isPortrait" in current && current.isPortrait ? (
              <div className="flex min-h-[380px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#151F38] p-5 sm:min-h-[440px]">
                <div className="w-[240px] sm:w-[270px] overflow-hidden rounded-xl border border-white/20 bg-[#0b141a] shadow-2xl">
                  <img
                    src={current.img}
                    alt={current.alt}
                    width={657}
                    height={1041}
                    loading="lazy"
                    decoding="async"
                    className="h-auto w-full object-contain"
                  />
                </div>
              </div>
            ) : (
              <div className="relative flex aspect-[16/10] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#070B14] shadow-xl">
                <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#151F38] px-3.5 py-2">
                  <span className="font-mono text-[10.5px] font-medium uppercase tracking-wider text-slate-300">
                    BidWar · {current.title}
                  </span>
                  <span className="font-mono text-[10px] text-[#F5B82E]">{current.tag}</span>
                </div>
                <div className="relative flex-1 overflow-hidden bg-[#070B14]">
                  <img
                    src={current.img}
                    alt={current.alt}
                    width={1280}
                    height={800}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain object-top"
                  />
                </div>
              </div>
            )}

            <div className="min-w-0">
              <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                {current.desc}
              </p>

              <div className="mt-5 space-y-3 border-t border-white/10 pt-5">
                {current.features.map((f) => (
                  <div key={f} className="flex items-start gap-2.5 text-sm text-slate-100">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#00BFA5]"
                      strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                      aria-hidden="true"
                    />
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const SCORING_CHAPTERS = [
  {
    id: "cricket",
    step: "01",
    label: "Cricket Scoring",
    sportTone: "teal" as const,
    icon: PUBLIC_NAV_ICONS.cricketScoring,
    headline: "Ball-by-Ball Cricket Scoring & Match Hub",
    desc: "Schedule T20, T10, or box cricket fixtures, run live ball-by-ball scoring on any device, and publish live match scorecards.",
    primaryImg: "/assets/evidence/cricket-scoring-dashboard.webp",
    primaryAlt: "BidWar Cricket Operations Matches Hub showing scheduled, live and completed matches",
    primaryCaption: "Cricket Matches Hub — Fixtures, Toss & Scoring",
    points: [
      "T20, T10, and custom over rules configuration",
      "Instant undo, extras, wickets & powerplay tracking",
      "Standalone scoring mode or connected to squad lists",
    ],
    href: "/cricket-auction-software",
    linkLabel: "Explore Cricket Platform",
  },
  {
    id: "badminton",
    step: "02",
    label: "Badminton Scoring",
    sportTone: "sky" as const,
    icon: PUBLIC_NAV_ICONS.badmintonScoring,
    headline: "Parallel Court Badminton Scoring & Brackets",
    desc: "Manage singles, doubles, and team ties across multiple courts from one central Badminton Operations desk.",
    primaryImg: "/assets/evidence/badminton-scoring-hub.webp",
    primaryAlt: "BidWar Badminton Operations dashboard tracking Court 1 and Court 2 matches live",
    primaryCaption: "Badminton Operations — Multi-Court Match Hub",
    points: [
      "Concurrent Court 1, Court 2 & multi-court match tracking",
      "Singles, doubles & tie fixtures in one workspace",
      "Dedicated scorer PIN workflow per court",
    ],
    href: "/badminton-scoring-software",
    linkLabel: "Explore Badminton Platform",
  },
  {
    id: "live-ops",
    step: "03",
    label: "Live Match Operations",
    sportTone: "teal" as const,
    icon: PUBLIC_SHOWCASE_ICONS.operator,
    headline: "Unified Operator Console Across Courts & Pitch",
    desc: "Switch active court feeds, push live overlays, hold or pause play, and coordinate officials in real time.",
    primaryImg: "/assets/evidence/badminton-operator-controls.webp",
    primaryAlt: "BidWar Badminton Live Operations Operator Controls showing active court, screen follow and venue moments",
    primaryCaption: "Live Match Operations — Multi-Court Operator Controls",
    points: [
      "Hold, pause, resume & emergency override per court",
      "Pin sponsor moments or live score feeds on demand",
      "Zero page reloads between scorer console & broadcast controls",
    ],
    href: "/badminton-scoring-software",
    linkLabel: "See Scoring Controls",
  },
  {
    id: "standings",
    step: "04",
    label: "Scorecards & Standings",
    sportTone: "teal" as const,
    icon: PUBLIC_NAV_ICONS.reportsExports,
    headline: "Auto-Calculated Points Tables, NRR & Match Results",
    desc: "Every completed match updates Net Run Rate, group standings, Man of the Match tallies, and public leaderboards automatically.",
    primaryImg: "/assets/evidence/cricket-standings-table.webp",
    primaryAlt: "BidWar Cricket Standings & Points Table displaying Net Run Rate and Man of the Match leaders",
    primaryCaption: "Cricket Standings — Points Table, NRR & MVP",
    points: [
      "Automatic Net Run Rate & tie-break calculations",
      "Per-match scorecards & Man of the Match awards tracker",
      "1-click public standings link & printable export",
    ],
    href: "/cricket-auction-software",
    linkLabel: "View Standings Features",
  },
  {
    id: "outputs",
    step: "05",
    label: "Live Scoring Outputs",
    sportTone: "sky" as const,
    icon: PUBLIC_NAV_ICONS.broadcastObs,
    headline: "Public Match Centers, Venue Displays & Broadcast Feeds",
    desc: "Publish live fixtures, batting scorecards, and sponsor graphics straight to spectator phones and venue screens.",
    primaryImg: "/assets/evidence/cricket-live-control.webp",
    primaryAlt: "BidWar Cricket Live Control Console showing Full Scorecard, Batting Scorecard, Points Table and OBS screen modes",
    primaryCaption: "Live Scoring Outputs — Scorecard & Screen Modes",
    points: [
      "Full Scorecard, Batting Card & Points Table screen modes",
      "Instant push to venue LEDs & YouTube/OBS streams",
      "Public Match Browser with live team, player & sponsor tabs",
    ],
    href: "/organizer?tab=signup",
    linkLabel: "Start Free Scoring",
  },
] as const;

export function ArenaScoringShowcase({
  onOpenLightbox,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const active = SCORING_CHAPTERS[stepIdx] || SCORING_CHAPTERS[0];
  const accentText = active.sportTone === "sky" ? "text-sky-700" : "text-[#00796B]";
  const accentBorder = active.sportTone === "sky" ? "border-sky-300" : "border-[#00BFA5]/40";

  return (
    <section
      id="scoring-showcase"
      className="arena-surface-warm relative border-b border-slate-300/70 py-14 sm:py-20 scroll-mt-20"
    >
      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#00796B]">
              05 · THE MATCH EXPERIENCE
            </p>
            <h2 className="text-display-lg mt-2 text-[#0B1224]">
              From the first ball to the final point.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Complete Cricket &amp; Badminton scoring operations, scorecards, standings, and broadcast outputs — ready standalone or paired with your tournament roster.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1224]">
            <ShieldCheck className="h-4 w-4 text-[#00BFA5]" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            <span>Cricket &amp; Badminton Live Scoring</span>
          </div>
        </div>

        {/* 5-Stage Scoring Navigation */}
        <div
          role="tablist"
          aria-label="Complete scoring experience stages"
          className="mb-6 flex flex-wrap gap-2"
        >
          {SCORING_CHAPTERS.map((ch, idx) => {
            const Icon = ch.icon;
            const selected = stepIdx === idx;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setStepIdx(idx)}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold transition ${
                  selected
                    ? "border-[#0B1224] bg-[#0B1224] text-[#F6F4EF] shadow-xs"
                    : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:text-[#0B1224]"
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] ${
                    selected
                      ? ch.sportTone === "sky"
                        ? "text-sky-400"
                        : "text-[#00BFA5]"
                      : "text-slate-400"
                  }`}
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
                <span>
                  {ch.step}. {ch.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Scoring Detail Stage */}
        <div className="grid gap-7 lg:grid-cols-[1.24fr_0.76fr] lg:items-center">
          <div className={`overflow-hidden rounded-xl border bg-white shadow-lg ${accentBorder}`}>
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#151F38] px-4 py-2.5 text-white">
              <span className="truncate font-mono text-[10.5px] font-medium text-slate-200">
                {active.primaryCaption}
              </span>
              <button
                type="button"
                onClick={() =>
                  onOpenLightbox(
                    SCORING_CHAPTERS.map((c) => ({
                      src: c.primaryImg,
                      title: c.primaryCaption,
                      description: c.desc,
                      tag: c.label,
                      alt: c.primaryAlt,
                    })),
                    stepIdx,
                  )
                }
                aria-label={`Fullscreen ${active.primaryCaption}`}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-white/20"
              >
                <Maximize2 className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                <span>Zoom</span>
              </button>
            </div>
            <div className="aspect-[16/10] bg-slate-100">
              <img
                src={active.primaryImg}
                alt={active.primaryAlt}
                width={1280}
                height={800}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-contain object-top"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-300/80 bg-white p-6 shadow-sm sm:p-7">
            <p className={`font-mono text-[11px] font-bold uppercase tracking-[0.16em] ${accentText}`}>
              {active.step} · {active.label}
            </p>
            <h3 className="mt-2 text-2xl font-extrabold text-[#0B1224]">{active.headline}</h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">{active.desc}</p>

            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">
              {active.points.map((pt) => (
                <div key={pt} className="flex items-start gap-2.5 text-sm text-slate-800">
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      active.sportTone === "sky" ? "text-sky-600" : "text-[#00BFA5]"
                    }`}
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                  <span>{pt}</span>
                </div>
              ))}
            </div>

            <div className="mt-6">
              <a
                href={active.href}
                className="arena-btn-navy inline-flex min-h-11 items-center gap-2 rounded-lg px-5 py-2.5 text-xs"
              >
                <span>{active.linkLabel}</span>
                <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const AUCTION_DEMO_TABS = [
  {
    id: "control",
    label: "Auction Control",
    desc: "Auctioneer console with quick increments, timer buzzer & undo.",
    img: "/assets/evidence/auction-control-live-operator.webp",
    alt: "BidWar Auction Control screen",
  },
  {
    id: "bidding",
    label: "Team Bidding",
    desc: "Franchise purse limits, max-bid calculation & owner panel access.",
    img: "/assets/evidence/team-build-grid.webp",
    alt: "BidWar Franchise Team Build & Owner Bidding Purse interface",
  },
  {
    id: "fan-pages",
    label: "Fan Pages",
    desc: "Public spectator center with live team purses & cheer feed.",
    img: "/assets/evidence/fan-pages-live.webp",
    alt: "BidWar Fan Pages live portal",
  },
  {
    id: "comms",
    label: "Communications",
    desc: "WhatsApp 4:5 sold celebration posters & instant template dispatch.",
    img: "/assets/evidence/whatsapp-media-communications.webp",
    alt: "BidWar WhatsApp Communications preview",
  },
  {
    id: "reports",
    label: "Reports & Exports",
    desc: "Excel, CSV, and printable squad sheets generated instantly.",
    img: "/assets/evidence/reports-catalogue-dashboard.webp",
    alt: "BidWar Reports Catalogue screen",
  },
] as const;

const CRICKET_DEMO_TABS = [
  {
    id: "match-hub",
    label: "Match Hub",
    desc: "Create T20, T10, or box cricket fixtures and track live vs completed matches.",
    img: "/assets/evidence/cricket-scoring-dashboard.webp",
    alt: "BidWar Cricket Match Hub",
  },
  {
    id: "live-scoring",
    label: "Live Scoring",
    desc: "Control screen modes, overs, and broadcast scorebug graphics in real time.",
    img: "/assets/evidence/cricket-live-control.webp",
    alt: "BidWar Cricket Live Scoring & Control Console",
  },
  {
    id: "scorecard",
    label: "Scorecard",
    desc: "Inspect innings scores, fixtures, statistics and sponsor tabs publicly.",
    img: "/assets/evidence/cricket-match-browser.webp",
    alt: "BidWar Cricket Public Match Scorecard Browser",
  },
  {
    id: "standings",
    label: "Standings",
    desc: "Automatic Net Run Rate points table and Man of the Match leaderboard.",
    img: "/assets/evidence/cricket-standings-table.webp",
    alt: "BidWar Cricket Standings & NRR Table",
  },
] as const;

const BADMINTON_DEMO_TABS = [
  {
    id: "fixtures",
    label: "Fixtures",
    desc: "Organize singles, doubles, and multi-court league fixtures in one workspace.",
    img: "/assets/evidence/badminton-scoring-hub.webp",
    alt: "BidWar Badminton Fixtures & Live Matches",
  },
  {
    id: "court-scoring",
    label: "Court Scoring",
    desc: "Assign Court 1, Court 2 & live operator controls with hold/pause & OBS push.",
    img: "/assets/evidence/badminton-operator-controls.webp",
    alt: "BidWar Badminton Multi-Court Operator Controls",
  },
  {
    id: "results",
    label: "Match Results",
    desc: "Track completed games, live court scores, and tournament progress cleanly.",
    img: "/assets/evidence/badminton-scoring-hub.webp",
    alt: "BidWar Badminton Match Results & Finished Courts",
  },
] as const;

export function ArenaProductSimulators({
  onOpenLightbox,
  goSignup,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  goSignup: () => void;
}) {
  const [activeSuite, setActiveSuite] = useState<"auction" | "cricket" | "badminton">("auction");
  const [auctionSubIdx, setAuctionSubIdx] = useState(0);
  const [cricketSubIdx, setCricketSubIdx] = useState(0);
  const [badmintonSubIdx, setBadmintonSubIdx] = useState(0);

  const activeList =
    activeSuite === "auction"
      ? AUCTION_DEMO_TABS
      : activeSuite === "cricket"
        ? CRICKET_DEMO_TABS
        : BADMINTON_DEMO_TABS;
  const activeSubIdx =
    activeSuite === "auction"
      ? auctionSubIdx
      : activeSuite === "cricket"
        ? cricketSubIdx
        : badmintonSubIdx;
  const setSubIdx =
    activeSuite === "auction"
      ? setAuctionSubIdx
      : activeSuite === "cricket"
        ? setCricketSubIdx
        : setBadmintonSubIdx;
  const activePreview = activeList[activeSubIdx] || activeList[0];

  const {
    playerAuctions: Gavel,
    cricketScoring: ChartNoAxesCombined,
    badmintonScoring: Trophy,
  } = PUBLIC_NAV_ICONS;

  return (
    <section
      id="simulator"
      className="arena-surface-navy relative border-b border-white/10 py-14 sm:py-20 scroll-mt-20"
    >
      <span id="broadcast-obs" className="sr-only" aria-hidden="true" />
      <span id="calculator" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#00BFA5]">
              06 · Interactive Product Simulators
            </p>
            <h2 className="text-display-lg mt-2 text-white">
              Try Every Module Before Tournament Day.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Switch between our Auction Simulator, Cricket Demo, and Badminton Demo — then launch the live interactive room or inspect Broadcast &amp; OBS displays.
            </p>
          </div>

          {/* 3-Suite Selector */}
          <div
            role="tablist"
            aria-label="Product demo suites"
            className="inline-flex w-fit flex-wrap gap-2 rounded-lg border border-white/15 bg-[#151F38] p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSuite === "auction"}
              onClick={() => setActiveSuite("auction")}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-xs font-bold transition ${
                activeSuite === "auction"
                  ? "bg-[#F5B82E] text-[#0B1224]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Gavel className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Auction Simulator</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSuite === "cricket"}
              onClick={() => setActiveSuite("cricket")}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-xs font-bold transition ${
                activeSuite === "cricket"
                  ? "bg-[#00BFA5] text-[#0B1224]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <ChartNoAxesCombined className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Cricket Demo</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeSuite === "badminton"}
              onClick={() => setActiveSuite("badminton")}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-4 py-2 text-xs font-bold transition ${
                activeSuite === "badminton"
                  ? "bg-sky-400 text-[#0B1224]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Trophy className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Badminton Demo</span>
            </button>
          </div>
        </div>

        {/* Sub-screen Demo Stage */}
        <div className="mb-8 rounded-xl border border-white/15 bg-[#151F38]/85 p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Simulator screens">
              {activeList.map((tab, idx) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeSubIdx === idx}
                  onClick={() => setSubIdx(idx)}
                  className={`inline-flex min-h-10 cursor-pointer items-center rounded-md border px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeSubIdx === idx
                      ? "border-[#F5B82E] bg-[#F5B82E]/15 text-[#F5B82E]"
                      : "border-white/15 bg-[#0B1224]/70 text-slate-300 hover:border-white/30 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                onOpenLightbox(
                  activeList.map((item) => ({
                    src: item.img,
                    title: item.label,
                    description: item.desc,
                    tag: activeSuite.toUpperCase(),
                    alt: item.alt,
                  })),
                  activeSubIdx,
                )
              }
              className="arena-btn-ghost-dark inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Inspect Screen</span>
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
            <div className="aspect-[16/10] overflow-hidden rounded-xl border border-white/15 bg-[#070B14]">
              <img
                src={activePreview.img}
                alt={activePreview.alt}
                width={1280}
                height={800}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-contain object-top"
              />
            </div>

            <div>
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#00BFA5]">
                {activeSuite === "auction"
                  ? "Auction Workflow"
                  : activeSuite === "cricket"
                    ? "Cricket Scoring Module"
                    : "Badminton Scoring Module"}
              </p>
              <h3 className="mt-2 text-2xl font-extrabold text-white">{activePreview.label}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">{activePreview.desc}</p>

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenLightbox(
                      [
                        {
                          src: "/assets/evidence/live-led-screen.webp",
                          title: "1080p60 Venue LED Wall",
                          description: "Live stage display synchronized with the Operator Desk.",
                          tag: "Stage LED",
                          alt: "BidWar Venue LED Screen",
                        },
                        {
                          src: "/assets/evidence/obs-live-overlay.webp",
                          title: "OBS Lower-Third Stream Overlay",
                          description: "Alpha-transparent broadcast overlay for YouTube Live & OBS.",
                          tag: "OBS Overlay",
                          alt: "BidWar OBS Live Stream Overlay",
                        },
                      ],
                      0,
                    )
                  }
                  className="rounded-lg border border-white/15 bg-[#0B1224] p-3 text-left transition hover:border-[#F5B82E]/50 cursor-pointer"
                >
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#F5B82E]">
                    Stage Output
                  </div>
                  <div className="mt-1 text-xs font-semibold text-white">1080p60 Venue LED</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenLightbox(
                      [
                        {
                          src: "/assets/evidence/live-led-screen.webp",
                          title: "1080p60 Venue LED Wall",
                          description: "Live stage display synchronized with the Operator Desk.",
                          tag: "Stage LED",
                          alt: "BidWar Venue LED Screen",
                        },
                        {
                          src: "/assets/evidence/obs-live-overlay.webp",
                          title: "OBS Lower-Third Stream Overlay",
                          description: "Alpha-transparent broadcast overlay for YouTube Live & OBS.",
                          tag: "OBS Overlay",
                          alt: "BidWar OBS Live Stream Overlay",
                        },
                      ],
                      1,
                    )
                  }
                  className="rounded-lg border border-white/15 bg-[#0B1224] p-3 text-left transition hover:border-[#00BFA5]/50 cursor-pointer"
                >
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00BFA5]">
                    Stream Source
                  </div>
                  <div className="mt-1 text-xs font-semibold text-white">OBS Lower-Third</div>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Live Interactive Room Simulator (preserves mobile chrome contracts) */}
        <div className="bw-broadcast-dark rounded-xl border border-white/15 bg-[#070B14] p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-[#F5B82E]">
              Interactive Auction Room Simulator · Live Desk, LED Wall, OBS &amp; Owner Screens
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Virtual Points Demo (PT.)
            </span>
          </div>
          <AuctionExperienceSimulator onStartTrial={goSignup} />
        </div>
      </div>
    </section>
  );
}
