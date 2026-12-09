import { OurClientsSection } from "@/components/home/our-clients-section";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_NAV_ICONS,
  PUBLIC_UI_ICONS,
} from "@/lib/public-icon-system";
import { scrollToSection } from "./arena-shared";

const { arrowRight: ArrowRight } = PUBLIC_UI_ICONS;
const {
  playerAuctions: Gavel,
  cricketScoring: ChartNoAxesCombined,
  badmintonScoring: Trophy,
  broadcastObs: MonitorPlay,
} = PUBLIC_NAV_ICONS;

export function ArenaOrganisationsSection() {
  return (
    <div className="arena-surface-midnight border-b border-white/10">
      <div className="[&>section]:!border-y-0 [&>section]:!bg-transparent [&>section]:!py-12 sm:[&>section]:!py-14">
        <OurClientsSection variant="arena" />
      </div>
    </div>
  );
}

const PILLARS = [
  {
    id: "player-auctions",
    title: "Player Auctions",
    desc: "Run live player auctions with operator desk controls, Team Build, Fan Pages, WhatsApp alerts, and instant squad exports.",
    img: "/assets/evidence/auction-control-live-operator.webp",
    alt: "BidWar Auction Control screen showing player queue, quick bid increments, timer and team purses",
    icon: Gavel,
    accentColor: "text-[#F5B82E]",
    ctaLabel: "Explore Auction Flow",
    targetId: "auction-screens",
  },
  {
    id: "cricket-scoring",
    title: "Cricket Scoring",
    desc: "Score matches ball-by-ball with automatic Net Run Rate standings, complete scorecards, and live match hubs.",
    img: "/assets/evidence/cricket-scoring-dashboard.webp",
    alt: "BidWar Cricket Operations Matches Hub showing fixtures, scores and match states",
    icon: ChartNoAxesCombined,
    accentColor: "text-[#00BFA5]",
    ctaLabel: "Explore Cricket Scoring",
    targetId: "scoring-showcase",
  },
  {
    id: "badminton-scoring",
    title: "Badminton Scoring",
    desc: "Manage parallel courts, singles and doubles fixtures, court scorer pads, and live standings in one hub.",
    img: "/assets/evidence/badminton-scoring-hub.webp",
    alt: "BidWar Badminton Operations multi-court live matches screen",
    icon: Trophy,
    accentColor: "text-sky-400",
    ctaLabel: "Explore Badminton Scoring",
    targetId: "scoring-showcase",
  },
  {
    id: "broadcast-obs",
    title: "Broadcast & OBS",
    desc: "Drive 1080p60 venue LED walls, transparent OBS lower-thirds, and sponsor rotations straight from your match desk.",
    img: "/assets/evidence/live-led-screen.webp",
    alt: "BidWar 1080p60 stage LED display showing player card, bid counter and team purses",
    icon: MonitorPlay,
    accentColor: "text-[#F5B82E]",
    ctaLabel: "Try Interactive Simulators",
    targetId: "simulator",
  },
] as const;

export function ArenaPlatformOverview() {
  return (
    <section
      id="offerings"
      className="arena-surface-warm relative border-b border-slate-300/60 py-14 sm:py-20 scroll-mt-20"
    >
      <span id="capabilities" className="sr-only" aria-hidden="true" />
      <span id="solutions" className="sr-only" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-9 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A6700]">
              03 · Four Built-In Pillars
            </p>
            <h2 className="text-display-lg mt-2 text-[#0B1224]">
              Run Together or Standalone.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-slate-700">
            Launch auctions alone, run cricket or badminton scoring alone, or connect drafted squads straight into live match operations.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <article
                key={pillar.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-slate-300/80 bg-white shadow-sm transition-shadow hover:shadow-lg"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-slate-200 bg-[#0B1224]">
                  <img
                    src={pillar.img}
                    alt={pillar.alt}
                    width={960}
                    height={600}
                    loading="lazy"
                    decoding="async"
                    className="arena-zoom-media h-full w-full object-cover object-top"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${pillar.accentColor}`}
                        strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                        aria-hidden="true"
                      />
                      <h3 className="text-xl font-extrabold tracking-tight text-[#0B1224]">
                        {pillar.id === "broadcast-obs" ? <>Broadcast &amp; OBS</> : pillar.title}
                      </h3>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {pillar.desc}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200">
                    <a
                      href={`#${pillar.targetId}`}
                      onClick={(e) => scrollToSection(pillar.targetId, e)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1224] transition-colors hover:text-[#9A6700]"
                    >
                      <span>{pillar.ctaLabel}</span>
                      <ArrowRight
                        className="h-4 w-4"
                        strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                        aria-hidden="true"
                      />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
