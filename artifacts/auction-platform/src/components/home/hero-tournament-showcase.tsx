import { useState, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight, Radio } from "lucide-react";
import { PUBLIC_ICON_STROKE_WIDTH } from "@/lib/public-icon-system";

const SLIDES = [
  {
    id: "vnbl-chhavi-gera",
    src: "/assets/evidence/vnbl-chhavi-gera-bidding.jpg",
    webpSrc: "/assets/evidence/vnbl-chhavi-gera-bidding.webp",
    alt: "Live player bidding on stage at Vyapari Network Badminton League (VNBL) auction",
    caption: "VNBL 2026 · Live Stage Auction & LED Display",
    badge: "1080p60 STAGE LED",
    metric: "78 Players · 6 Franchises",
  },
  {
    id: "vnbl-team-group",
    src: "/assets/evidence/vnbl-stage-team-group.jpg",
    webpSrc: "/assets/evidence/vnbl-stage-team-group.webp",
    alt: "Tournament committee and franchise owners on stage at VNBL",
    caption: "VNBL 2026 · Franchise Owners & Organising Committee",
    badge: "FRANCHISE STAGE",
    metric: "Zero Bidding Disputes",
  },
  {
    id: "vnbl-top5-leaderboard",
    src: "/assets/evidence/vnbl-top5-leaderboard.jpg",
    webpSrc: "/assets/evidence/vnbl-top5-leaderboard.webp",
    alt: "Top 5 Sold Players leaderboard on venue LED wall at VNBL auction",
    caption: "VNBL 2026 · 1080p60 Top Sold Players LED Wall",
    badge: "LIVE LEADERBOARD",
    metric: "Instant Purse Sync",
  },
  {
    id: "vnbl-womens-purse",
    src: "/assets/evidence/vnbl-womens-purse-auctioneer.jpg",
    webpSrc: "/assets/evidence/vnbl-womens-purse-auctioneer.webp",
    alt: "Women's League team purse wall and live auctioneer console",
    caption: "VNBL Women's Edition · Team Purse & Operator Desk",
    badge: "OPERATOR DESK",
    metric: "Mobile Owner Bidding",
  },
];

const SLIDE_DURATION_MS = 4500;

export function HeroTournamentShowcase({ variant = "dark" }: { variant?: "dark" | "light" }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const nextSlide = useCallback(() => {
    if (SLIDES.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % SLIDES.length);
  }, []);

  const prevSlide = useCallback(() => {
    if (SLIDES.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  }, []);

  useEffect(() => {
    if (SLIDES.length <= 1 || reducedMotion) return;
    const timer = setInterval(() => {
      nextSlide();
    }, SLIDE_DURATION_MS);

    return () => clearInterval(timer);
  }, [nextSlide, reducedMotion]);

  const activeSlide = SLIDES[currentIndex] ?? SLIDES[0];

  if (variant === "light") {
    return (
      <figure className="relative w-full min-w-0 max-w-xl mx-auto">
        {/* Subtle stadium spotlight halo behind the broadcast card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-4 -z-10 rounded-3xl bg-gradient-to-tr from-amber-500/15 via-slate-900/5 to-emerald-500/10 blur-2xl"
        />

        <div className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-[0_24px_60px_-18px_rgba(15,23,42,0.22)]">
          <div className="relative w-full aspect-[16/10] overflow-hidden rounded-xl bg-slate-950">
            {SLIDES.map((slide, index) => {
              const isActive = index === currentIndex;
              const isLcp = index === 0;
              return (
                <picture
                  key={slide.id}
                  className={`absolute inset-0 h-full w-full ${
                    reducedMotion ? "" : "transition-all duration-700 ease-out"
                  } ${
                    isActive
                      ? "opacity-100 scale-100 z-10"
                      : "opacity-0 scale-[1.03] z-0 pointer-events-none"
                  }`}
                >
                  <source type="image/webp" srcSet={slide.webpSrc} />
                  <img
                    src={slide.src}
                    alt={slide.alt}
                    width={640}
                    height={400}
                    loading={isLcp ? "eager" : "lazy"}
                    fetchPriority={isLcp ? "high" : "low"}
                    decoding={isLcp ? "sync" : "async"}
                    className="h-full w-full object-cover object-[center_20%]"
                  />
                </picture>
              );
            })}

            {/* Subtle broadcast vignette for HUD legibility */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-slate-950/60 via-transparent to-slate-950/25"
            />

            {/* Top-left Live Stage Broadcast Pill */}
            <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/75 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-white backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              <span>{activeSlide.badge}</span>
            </div>

            {/* Top-right Verified Metric Pill */}
            <div className="hidden sm:inline-flex absolute top-3 right-3 z-20 items-center gap-1.5 rounded-full border border-amber-400/50 bg-slate-950/90 px-2.5 py-1 text-[10px] font-mono font-semibold text-amber-200 backdrop-blur-md shadow-sm">
              <Radio className="h-3 w-3 text-amber-400" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>{activeSlide.metric}</span>
            </div>

            {/* Interactive Prev / Next Controls on Hover / Focus */}
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous event photo"
              className="absolute left-2.5 top-1/2 z-20 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/70 text-white opacity-0 transition-opacity duration-200 hover:bg-slate-950 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer backdrop-blur-sm"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next event photo"
              className="absolute right-2.5 top-1/2 z-20 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/70 text-white opacity-0 transition-opacity duration-200 hover:bg-slate-950 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer backdrop-blur-sm"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            </button>
          </div>

          <figcaption className="bg-white px-3.5 pt-3 pb-2.5">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <span className="min-w-0 truncate text-xs font-semibold text-slate-900">
                {activeSlide.caption}
              </span>
              <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
                {String(currentIndex + 1).padStart(2, "0")} / {String(SLIDES.length).padStart(2, "0")}
              </span>
            </div>
            <div className="mt-1.5 flex min-w-0 items-center justify-between gap-3">
              <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">
                Live stage LED, mobile team bidding &amp; instant squad reports
              </span>
              <div className="flex shrink-0 items-center gap-1.5" role="tablist" aria-label="Hero event photos">
                {SLIDES.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={index === currentIndex}
                    aria-label={`View event photo ${index + 1}: ${slide.caption}`}
                    onClick={() => setCurrentIndex(index)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      index === currentIndex
                        ? "w-6 bg-slate-900"
                        : "w-1.5 bg-slate-200 hover:bg-slate-400"
                    }`}
                  />
                ))}
              </div>
            </div>
          </figcaption>
        </div>
      </figure>
    );
  }

  return (
    <div className="relative w-full max-w-xl mx-auto flex items-center justify-center select-none pointer-events-none">
      {/* Subtle soft depth and ambient warmth behind the image */}
      <div className="absolute -inset-3 rounded-2xl bg-amber-500/10 blur-2xl opacity-60 -z-10" />

      {/* Clean borderless photo container with subtle soft floating shadow */}
      <div className="relative w-full aspect-[3/2] rounded-2xl overflow-hidden shadow-[0_20px_50px_-10px_rgba(0,0,0,0.65)]">
        {SLIDES.map((slide, index) => {
          const isActive = index === currentIndex;
          const isLcp = index === 0;
          return (
            <picture
              key={slide.id}
              className={`absolute inset-0 h-full w-full transition-opacity duration-1000 ease-in-out ${
                isActive ? "opacity-100 z-10" : "opacity-0 z-0"
              }`}
            >
              <source type="image/webp" srcSet={slide.webpSrc} />
              <img
                src={slide.src}
                alt={slide.alt}
                width={600}
                height={400}
                loading={isLcp ? "eager" : "lazy"}
                fetchPriority={isLcp ? "high" : "low"}
                decoding={isLcp ? "sync" : "async"}
                className="h-full w-full object-cover"
              />
            </picture>
          );
        })}
      </div>
    </div>
  );
}
