import { PUBLIC_ICON_STROKE_WIDTH, PUBLIC_UI_ICONS } from "@/lib/public-icon-system";

const { arrowUpRight: ArrowUpRight, clock: Clock, checkCircle: CheckCircle2 } = PUBLIC_UI_ICONS;

const LIVE_SPORTS = [
  {
    name: "Cricket",
    status: "Auction + Live Scoring Live",
    headline: "T20, T10 & Box Cricket",
    desc: "Run player auctions with categories and RTMs, then switch straight into ball-by-ball live scoring, powerplays, NRR standings, and OBS scoreboards.",
    img: "/assets/arena/cricket-action-banner.webp",
    alt: "Night T20 cricket stadium match with batsman hitting under floodlights",
    href: "/cricket-auction-software",
    accentBorder: "border-[#00BFA5]/40 hover:border-[#00BFA5]",
    badgeTone: "border-[#00BFA5]/40 bg-[#00BFA5]/15 text-[#5eead4]",
  },
  {
    name: "Badminton",
    status: "Auction + Live Scoring Live",
    headline: "Singles, Doubles & Multi-Court Leagues",
    desc: "Host franchise badminton auctions on stage LEDs and run multi-court live scoring, category brackets, and court broadcast overlays in one workspace.",
    img: "/assets/arena/badminton-action-banner.webp",
    alt: "Championship indoor badminton smash under overhead spotlights",
    href: "/badminton-scoring-software",
    accentBorder: "border-sky-400/40 hover:border-sky-400",
    badgeTone: "border-sky-400/40 bg-sky-400/15 text-sky-300",
  },
] as const;

const FUTURE_SCORING_SPORTS = [
  {
    name: "Football",
    auctionStatus: "Auction Live Now",
    scoringStatus: "Scoring: Future Vision",
    desc: "Run franchise football drafts today with virtual points purses. Dedicated match scoring is planned on our future roadmap.",
    img: "/assets/arena/sport-football.webp",
    alt: "Floodlit night football match with striker kicking on wet turf",
    href: "/football-player-auction",
  },
  {
    name: "Kabaddi",
    auctionStatus: "Auction Live Now",
    scoringStatus: "Scoring: Future Vision",
    desc: "Power PKL-style kabaddi player auctions with raid/defender pools today. Live kabaddi scoring is future vision.",
    img: "/assets/arena/sport-kabaddi.webp",
    alt: "Indoor championship kabaddi raider crossing the line under arena spotlights",
    href: "/kabaddi-auction-platform",
  },
  {
    name: "Basketball",
    auctionStatus: "Auction Live Now",
    scoringStatus: "Scoring: Future Vision",
    desc: "Draft 5v5 and 3x3 franchise basketball rosters with live bidding today. Court scoring module is planned next.",
    img: "/assets/arena/sport-basketball.webp",
    alt: "Airborne basketball player driving toward hoop under stadium lights",
    href: "/basketball-auction-software",
  },
  {
    name: "Volleyball",
    auctionStatus: "Auction Live Now",
    scoringStatus: "Scoring: Future Vision",
    desc: "Organize inter-club and franchise volleyball player auctions today. Set-by-set scoring is future vision.",
    img: "/assets/arena/sport-volleyball.webp",
    alt: "Volleyball athlete leaping above net for a spike in dark navy arena",
    href: "/volleyball-player-auction",
  },
] as const;

export function ArenaMultiSportsGallery() {
  return (
    <section
      id="multi-sports"
      className="arena-surface-navy relative border-b border-white/10 py-16 sm:py-22 scroll-mt-20"
    >
      <span id="sports" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B82E]">
              04 · Multi-Sports Arena
            </p>
            <h2 className="text-display-lg mt-2.5 text-[#F6F4EF]">
              Built for Cricket &amp; Badminton Today. Engineered for Every Arena Next.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-slate-300">
            BidWar&rsquo;s player auction engine works across any franchise sport today, while full live match scoring is live for Cricket and Badminton — with additional sports explicitly on our future roadmap.
          </p>
        </div>

        {/* Live & Supported Today: Cricket & Badminton (2-column large editorial cards) */}
        <div className="grid gap-6 lg:grid-cols-2">
          {LIVE_SPORTS.map((sport) => (
            <a
              key={sport.name}
              href={sport.href}
              className={`group relative flex min-h-[320px] flex-col justify-between overflow-hidden rounded-3xl border bg-[#151F38] p-6 transition-all duration-200 hover:-translate-y-1 sm:p-8 ${sport.accentBorder}`}
            >
              <img
                src={sport.img}
                alt={sport.alt}
                width={1280}
                height={720}
                loading="lazy"
                decoding="async"
                className="arena-zoom-media pointer-events-none absolute inset-0 h-full w-full object-cover opacity-65"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224] via-[#0B1224]/70 to-[#0B1224]/25"
              />

              <div className="relative z-10 flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider backdrop-blur-md ${sport.badgeTone}`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  {sport.status}
                </span>
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[#0B1224]/70 text-white transition-colors group-hover:bg-white group-hover:text-[#0B1224]">
                  <ArrowUpRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </span>
              </div>

              <div className="relative z-10 mt-20">
                <div className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#F5B82E]">
                  {sport.name}
                </div>
                <h3 className="mt-1 text-2xl font-extrabold text-white sm:text-3xl">
                  {sport.headline}
                </h3>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-200">
                  {sport.desc}
                </p>
              </div>
            </a>
          ))}
        </div>

        {/* Expanding Sports: Cross-Sport Auction Live + Scoring Future Vision */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-8">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-300 font-mono">
            <Clock className="h-4 w-4 text-[#F5B82E]" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            <span>Cross-Sport Auctions Live · Dedicated Scoring Future Vision</span>
          </div>
          <span className="text-xs text-slate-400">
            Live scoring modules for these sports are roadmap concepts, not currently active modules.
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FUTURE_SCORING_SPORTS.map((sport) => (
            <a
              key={sport.name}
              href={sport.href}
              className="group relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#151F38] p-5 transition-all duration-200 hover:-translate-y-1 hover:border-[#F5B82E]/45"
            >
              <img
                src={sport.img}
                alt={sport.alt}
                width={960}
                height={720}
                loading="lazy"
                decoding="async"
                className="arena-zoom-media pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224] via-[#0B1224]/75 to-[#0B1224]/30"
              />

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-1.5">
                <span className="rounded-md border border-[#F5B82E]/35 bg-[#0B1224]/85 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#F5B82E]">
                  {sport.auctionStatus}
                </span>
                <span className="rounded-md border border-white/20 bg-[#0B1224]/85 px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-slate-300">
                  {sport.scoringStatus}
                </span>
              </div>

              <div className="relative z-10 mt-14">
                <h3 className="text-lg font-extrabold text-white">{sport.name}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  {sport.desc}
                </p>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
