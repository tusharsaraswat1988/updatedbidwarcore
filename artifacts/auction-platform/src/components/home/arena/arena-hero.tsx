import { motion } from "framer-motion";
import { PUBLIC_ICON_STROKE_WIDTH, PUBLIC_UI_ICONS } from "@/lib/public-icon-system";
import { scrollToSection } from "./arena-shared";

const { arrowRight: ArrowRight, arrowUpRight: ArrowUpRight, check: Check } = PUBLIC_UI_ICONS;

export function ArenaHero({ goSignup }: { goSignup: () => void }) {
  return (
    <section
      id="top"
      className="arena-surface-navy relative overflow-hidden border-b border-white/10"
    >
      {/* Responsive Full-Bleed Multi-Sport Arena Background */}
      <div className="relative flex items-center md:min-h-[660px] lg:min-h-[710px]">
        {/* Desktop & Tablet Panoramic Hero Image */}
        <picture className="pointer-events-none absolute inset-0 hidden h-full w-full select-none md:block">
          <source
            srcSet="/assets/arena/hero-arena-desktop.avif"
            type="image/avif"
          />
          <source
            srcSet="/assets/arena/hero-arena-desktop.webp"
            type="image/webp"
          />
          <img
            src="/assets/arena/hero-arena-desktop.webp"
            alt="Professional cricket batsman and badminton athlete under dramatic stadium floodlights in the BidWar arena"
            width={1600}
            height={900}
            loading="eager"
            fetchPriority="high"
            decoding="sync"
            className="h-full w-full object-cover object-[72%_center]"
          />
        </picture>

        {/* Stadium Atmosphere Gradients (Desktop left scrim + Mobile subtle radial glow) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-[#0B1224] via-[#0B1224]/82 to-[#0B1224]/20 md:block"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#0B1224] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 top-12 h-72 w-72 rounded-full bg-[#F5B82E]/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-10 bottom-10 h-72 w-72 rounded-full bg-[#00BFA5]/12 blur-3xl"
        />

        <div className="relative z-10 mx-auto grid w-full max-w-7xl items-end gap-6 px-5 pt-7 pb-10 sm:pt-10 sm:pb-12 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-8 lg:py-16">
          {/* Left Editorial Headline & CTAs */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="min-w-0 max-w-2xl"
          >
            <div className="mb-4 inline-flex max-w-full items-center gap-2 rounded-full border border-[#F5B82E]/35 bg-[#151F38]/85 px-3.5 py-1.5 backdrop-blur-md sm:mb-5">
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-[#00BFA5] animate-pulse"
                aria-hidden="true"
              />
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#F5B82E] sm:text-[11px]">
                THE ARENA · ONE PLATFORM. EVERY SPORTING MOMENT.
              </span>
            </div>

            <h1 className="text-hero text-[#F6F4EF]">
              <span className="block">Every Sport.</span>
              <span className="block text-[#F5B82E]">Every Bid.</span>
              <span className="block">Every Moment.</span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#F6F4EF]/85 sm:mt-5 sm:text-[17px]">
              One powerful platform to manage player auctions, tournaments, live scoring and broadcast experiences — all in one place.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-7 sm:gap-3.5">
              <a
                href="/organizer?tab=signup"
                onClick={(e) => {
                  e.preventDefault();
                  goSignup();
                }}
                className="arena-btn-gold group inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm"
              >
                <span>Create a Free Tournament</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
              </a>

              <a
                href="#offerings"
                onClick={(e) => scrollToSection("offerings", e)}
                className="arena-btn-ghost-dark inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5.5 py-3 text-sm"
              >
                <span>Explore the Platform</span>
              </a>
            </div>

            {/* Honest Product Proof Strip */}
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/15 pt-4 text-xs font-medium text-[#F6F4EF]/80 sm:mt-7 sm:pt-5">
              <span className="inline-flex items-center gap-1.5">
                <Check
                  className="h-3.5 w-3.5 text-[#00BFA5]"
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
                Free 2-team trial
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check
                  className="h-3.5 w-3.5 text-[#00BFA5]"
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
                Virtual points purses
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check
                  className="h-3.5 w-3.5 text-[#00BFA5]"
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
                Cricket &amp; Badminton live scoring
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check
                  className="h-3.5 w-3.5 text-[#00BFA5]"
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
                1080p60 LED &amp; OBS overlays
              </span>
            </div>
          </motion.div>

          {/* Right: Mobile-Specific Athlete Composition + Floating Real Product Interface Cards */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: "easeOut" }}
            className="flex flex-col gap-3.5 lg:items-end lg:self-end"
          >
            {/* Mobile-specific responsive crop framing both athletes cleanly */}
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#151F38] shadow-xl md:hidden">
              <picture>
                <source srcSet="/assets/arena/hero-arena-mobile.avif" type="image/avif" />
                <source srcSet="/assets/arena/hero-arena-mobile.webp" type="image/webp" />
                <img
                  src="/assets/arena/hero-arena-mobile.webp"
                  alt="Cricket batsman and badminton player in dramatic arena stadium lighting"
                  width={900}
                  height={1200}
                  loading="eager"
                  fetchPriority="high"
                  decoding="sync"
                  className="aspect-[4/3] w-full object-cover object-[center_78%]"
                />
              </picture>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224]/85 via-transparent to-transparent"
              />
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 text-[10px] font-mono font-bold uppercase tracking-wider text-white">
                <span className="rounded-full border border-[#F5B82E]/40 bg-[#0B1224]/85 px-2.5 py-1 text-[#F5B82E] backdrop-blur-sm">
                  Player Auctions
                </span>
                <span className="rounded-full border border-[#00BFA5]/40 bg-[#0B1224]/85 px-2.5 py-1 text-[#00BFA5] backdrop-blur-sm">
                  Cricket &amp; Badminton Scoring
                </span>
              </div>
            </div>

            <div className="grid w-full max-w-md grid-cols-2 gap-3 lg:max-w-[440px]">
              {/* Real Product Card 1: Live Auction Stage UI */}
              <a
                href="#auction-screens"
                onClick={(e) => scrollToSection("auction-screens", e, 2)}
                className="group relative overflow-hidden rounded-2xl border border-white/15 bg-[#151F38]/88 p-2.5 shadow-2xl backdrop-blur-md transition-all hover:-translate-y-1 hover:border-[#F5B82E]/50"
              >
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#F5B82E]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F5B82E]" aria-hidden="true" />
                    Live Auction LED
                  </span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 text-slate-400 transition-colors group-hover:text-[#F5B82E]"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                </div>
                <div className="aspect-[16/10] overflow-hidden rounded-xl border border-white/10 bg-[#0B1224]">
                  <img
                    src="/assets/evidence/live-led-screen.webp"
                    alt="Actual BidWar Live Auction LED stage display screenshot"
                    width={320}
                    height={200}
                    loading="eager"
                    decoding="async"
                    className="arena-zoom-media h-full w-full object-cover object-top"
                  />
                </div>
              </a>

              {/* Real Product Card 2: Real Sports Scoring Interface */}
              <a
                href="#scoring-showcase"
                onClick={(e) => scrollToSection("scoring-showcase", e)}
                className="group relative overflow-hidden rounded-2xl border border-white/15 bg-[#151F38]/88 p-2.5 shadow-2xl backdrop-blur-md transition-all hover:-translate-y-1 hover:border-[#00BFA5]/50"
              >
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#00BFA5]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#00BFA5]" aria-hidden="true" />
                    Live Match Scoring
                  </span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 text-slate-400 transition-colors group-hover:text-[#00BFA5]"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                </div>
                <div className="aspect-[16/10] overflow-hidden rounded-xl border border-white/10 bg-[#F6F4EF]">
                  <img
                    src="/assets/evidence/cricket-scoring-dashboard.webp"
                    alt="Actual BidWar Cricket Operations live matches scoring hub screenshot"
                    width={320}
                    height={200}
                    loading="eager"
                    decoding="async"
                    className="arena-zoom-media h-full w-full object-cover object-top"
                  />
                </div>
              </a>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
