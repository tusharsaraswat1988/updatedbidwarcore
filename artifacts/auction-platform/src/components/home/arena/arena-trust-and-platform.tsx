import { OurClientsSection } from "@/components/home/our-clients-section";
import { BadmintonSportIcon, CricketSportIcon } from "@/components/home/hero-sports-icons";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_PRODUCT_ICONS,
  PUBLIC_UI_ICONS,
} from "@/lib/public-icon-system";
import { scrollToSection } from "./arena-shared";

const {
  arrowRight: ArrowRight,
  arrowUpRight: ArrowUpRight,
  checkCircle: CheckCircle2,
  verified: ShieldCheck,
} = PUBLIC_UI_ICONS;

const VERIFIED_EVENT_HIGHLIGHTS = [
  {
    metric: "350 Players · 15 Teams",
    event: "Awadh Corporate Cricket League S2",
    city: "Lucknow, UP",
  },
  {
    metric: "78 Players · 6 Franchises",
    event: "VNBL 3.0 (Men & Women Editions)",
    city: "Hotel Bliss, Varanasi",
  },
  {
    metric: "96 Players · 8 Teams",
    event: "BidWar Premier League 2026",
    city: "Kanpur & Varanasi",
  },
  {
    metric: "65 Alumni · 5 Teams",
    event: "Alumni Premier League (SJMAA)",
    city: "Benaras Club, Varanasi",
  },
] as const;

const TICKER_ITEMS = [
  "VNBL 3.0 · 78 Players Auctioned Across 6 Franchises at Hotel Bliss, Varanasi",
  "Alumni Premier League 2026 · 65 Alumni Players Allotted at Benaras Club, Varanasi",
  "BidWar Premier League 2026 · 8 Teams & 96 Players · Real-Time Mobile Bidding",
  "Awadh Corporate Cricket League S2 · 350 Players & 15 Corporate Teams in Lucknow",
  "1080p60 Stage LED Walls + OBS Studio Broadcast Overlays + Cricket & Badminton Scoring",
] as const;

export function ArenaTrustStrip() {
  const track = [...TICKER_ITEMS, ...TICKER_ITEMS];

  return (
    <section
      aria-label="Verified tournaments and partner organisations"
      className="arena-surface-midnight border-b border-white/10"
    >
      {/* Live Verified Events Marquee */}
      <div className="border-b border-white/10 bg-[#0B1224]/60 py-3 overflow-hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-3.5 px-5 overflow-hidden">
          <div className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#00BFA5]/40 bg-[#00BFA5]/15 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#5eead4]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#00BFA5] animate-pulse" aria-hidden="true" />
            <span>Verified Events</span>
          </div>
          <div className="relative flex min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_3%,black_97%,transparent)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_3%,black_97%,transparent)]">
            <div className="arena-ticker-track flex shrink-0 gap-8 whitespace-nowrap pr-8 font-mono text-xs font-medium text-[#F6F4EF]/85">
              {track.map((item, idx) => (
                <span key={idx} className="flex items-center gap-3">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#F5B82E]" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Verified Tournament Proof Strip */}
      <div className="mx-auto max-w-7xl px-5 pt-10 pb-2">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {VERIFIED_EVENT_HIGHLIGHTS.map((item) => (
            <div
              key={item.event}
              className="rounded-xl border border-white/10 bg-[#0B1224]/70 px-4 py-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[#F5B82E]">
                  {item.metric}
                </span>
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-[#00BFA5]"
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1.5 text-sm font-semibold text-[#F6F4EF]">
                {item.event}
              </div>
              <div className="mt-0.5 text-xs text-slate-400">{item.city}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Actual Partners & Organisations */}
      <div className="bw-broadcast-dark [&>section]:!border-t-0 [&>section]:!bg-transparent [&>section]:!py-10 sm:[&>section]:!py-12">
        <OurClientsSection variant="dark" />
      </div>
    </section>
  );
}

export function ArenaPlatformOverview() {
  const AuctionIcon = PUBLIC_PRODUCT_ICONS.playerAuctions;
  const BroadcastIcon = PUBLIC_PRODUCT_ICONS.broadcastObs;

  return (
    <section
      id="offerings"
      className="arena-surface-warm relative border-b border-slate-300/60 py-16 sm:py-22 scroll-mt-20"
    >
      <span id="capabilities" className="sr-only" aria-hidden="true" />
      <span id="solutions" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A6700]">
              03 · Unified Tournament Architecture
            </p>
            <h2 className="text-display-lg mt-2.5 text-[#0B1224]">
              Four Built-In Pillars. Run Together or Standalone.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-slate-700 sm:text-base">
            Run player auctions alone, run cricket or badminton scoring alone, or connect auction squads straight into live match operations and stage broadcast.
          </p>
        </div>

        {/* Asymmetric Bento Grid — Distinct Visual Scale & Identity per Module */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Card 1: Player Auctions (Large Dark Featured Card - 7 cols) */}
          <a
            href="#auction-screens"
            onClick={(e) => scrollToSection("auction-screens", e, 0)}
            className="group relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-3xl border border-[#151F38] bg-[#0B1224] p-6 text-[#F6F4EF] shadow-xl sm:p-8 lg:col-span-7"
          >
            <img
              src="/assets/arena/auction-stage-banner.webp"
              alt="BidWar player auction auditorium stage with champagne gold spotlights"
              width={1280}
              height={720}
              loading="lazy"
              decoding="async"
              className="arena-zoom-media pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224] via-[#0B1224]/75 to-[#0B1224]/35"
            />

            <div className="relative z-10 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#F5B82E]/40 bg-[#151F38]/85 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#F5B82E] backdrop-blur-md">
                <AuctionIcon className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                Player Auctions
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors group-hover:border-[#F5B82E] group-hover:bg-[#F5B82E] group-hover:text-[#0B1224]">
                <ArrowUpRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </span>
            </div>

            <div className="relative z-10 mt-16 max-w-xl">
              <h3 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Real-Time Player Auctions Without Spreadsheets
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
                Operator control console, instant undo, category pools, retentions, RTM, and zero-install mobile bidding for team owners with live virtual points purse protection.
              </p>
              <div className="mt-4 flex flex-wrap gap-3 text-xs font-medium text-[#F5B82E]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  1-Click Bid Increments
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Mobile Owner Bidding
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Excel &amp; PDF Squad Exports
                </span>
              </div>
            </div>
          </a>

          {/* Card 2: Cricket Scoring (5 cols, Sport Teal accent) */}
          <div className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-300/80 bg-white shadow-md transition-shadow hover:shadow-xl lg:col-span-5">
            <div className="relative h-48 overflow-hidden bg-[#0B1224]">
              <img
                src="/assets/arena/cricket-action-banner.webp"
                alt="Night stadium cricket batsman executing a lofted shot under floodlights"
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                className="arena-zoom-media h-full w-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224]/85 via-transparent to-transparent"
              />
              <span className="absolute left-5 top-4 inline-flex items-center gap-1.5 rounded-full border border-[#00BFA5]/50 bg-[#0B1224]/85 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00BFA5] backdrop-blur-md">
                <CricketSportIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Cricket Scoring
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-6">
              <div>
                <h3 className="text-xl font-extrabold tracking-tight text-[#0B1224]">
                  Ball-by-Ball Cricket Scoring &amp; NRR Standings
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Run T20, T10, or box cricket matches with dedicated scorer pads, automatic Net Run Rate points tables, Man of the Match awards, and live fan match centers.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <a
                  href="#scoring-showcase"
                  onClick={(e) => scrollToSection("scoring-showcase", e)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1224] transition-colors hover:text-[#008975]"
                >
                  <span>Inspect Cricket UI</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </a>
                <a
                  href="/cricket-auction-software"
                  className="text-xs font-semibold text-slate-500 transition-colors hover:text-[#0B1224]"
                >
                  Cricket Solutions →
                </a>
              </div>
            </div>
          </div>

          {/* Card 3: Badminton Scoring (5 cols, Sky/Cobalt accent) */}
          <div className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-300/80 bg-white shadow-md transition-shadow hover:shadow-xl lg:col-span-5">
            <div className="relative h-48 overflow-hidden bg-[#0B1224]">
              <img
                src="/assets/arena/badminton-action-banner.webp"
                alt="Indoor championship badminton smash under dramatic overhead arena lights"
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                className="arena-zoom-media h-full w-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224]/85 via-transparent to-transparent"
              />
              <span className="absolute left-5 top-4 inline-flex items-center gap-1.5 rounded-full border border-sky-400/50 bg-[#0B1224]/85 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300 backdrop-blur-md">
                <BadmintonSportIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Badminton Scoring
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-6">
              <div>
                <h3 className="text-xl font-extrabold tracking-tight text-[#0B1224]">
                  Multi-Court Badminton Control &amp; Fixtures
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Manage singles and doubles categories, parallel court assignments, point-by-point scorer consoles, knockouts, and live venue court displays simultaneously.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <a
                  href="#scoring-showcase"
                  onClick={(e) => scrollToSection("scoring-showcase", e)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1224] transition-colors hover:text-sky-700"
                >
                  <span>Inspect Badminton UI</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </a>
                <a
                  href="/badminton-scoring-software"
                  className="text-xs font-semibold text-slate-500 transition-colors hover:text-[#0B1224]"
                >
                  Badminton Solutions →
                </a>
              </div>
            </div>
          </div>

          {/* Card 4: Broadcast & OBS (Large Dark Featured Card - 7 cols) */}
          <a
            href="#broadcast-obs"
            onClick={(e) => scrollToSection("broadcast-obs", e)}
            className="group relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-3xl border border-[#151F38] bg-[#151F38] p-6 text-[#F6F4EF] shadow-xl sm:p-8 lg:col-span-7"
          >
            <img
              src="/assets/arena/broadcast-obs-banner.webp"
              alt="Live sports broadcast production booth overlooking floodlit stadium"
              width={1280}
              height={720}
              loading="lazy"
              decoding="async"
              className="arena-zoom-media pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224] via-[#0B1224]/75 to-[#151F38]/35"
            />

            <div className="relative z-10 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#00BFA5]/40 bg-[#0B1224]/85 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00BFA5] backdrop-blur-md">
                <BroadcastIcon className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                Broadcast &amp; OBS
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors group-hover:border-[#00BFA5] group-hover:bg-[#00BFA5] group-hover:text-[#0B1224]">
                <ArrowUpRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </span>
            </div>

            <div className="relative z-10 mt-16 max-w-xl">
              <h3 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Stage LED Walls, Scoreboards &amp; 1080p60 OBS Overlays
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
                Turn any auditorium projector or YouTube livestream into a championship broadcast with transparent OBS browser sources, real-time lower-thirds, and sponsor spotlight rotations.
              </p>
              <div className="mt-4 flex flex-wrap gap-3 text-xs font-medium text-[#00BFA5]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Alpha-Transparent OBS Links
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Venue LED Scoreboards
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Sponsor Ticker Integration
                </span>
              </div>
            </div>
          </a>
        </div>
      </div>
    </section>
  );
}
