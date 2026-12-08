import { useState, useEffect, useCallback } from "react";

const SLIDES = [
  {
    id: "vnbl-chhavi-gera",
    src: "/assets/evidence/vnbl-chhavi-gera-bidding.jpg",
    webpSrc: "/assets/evidence/vnbl-chhavi-gera-bidding.webp",
    alt: "Live player bidding on stage at Vyapari Network Badminton League (VNBL) auction",
    caption: "VNBL 2026 · Live Stage Auction & LED Display",
  },
  {
    id: "vnbl-team-group",
    src: "/assets/evidence/vnbl-stage-team-group.jpg",
    webpSrc: "/assets/evidence/vnbl-stage-team-group.webp",
    alt: "Tournament committee and franchise owners on stage at VNBL",
    caption: "VNBL 2026 · Franchise Owners & Organising Committee",
  },
  {
    id: "vnbl-top5-leaderboard",
    src: "/assets/evidence/vnbl-top5-leaderboard.jpg",
    webpSrc: "/assets/evidence/vnbl-top5-leaderboard.webp",
    alt: "Top 5 Sold Players leaderboard on venue LED wall at VNBL auction",
    caption: "VNBL 2026 · 1080p60 Top Sold Players LED Wall",
  },
  {
    id: "vnbl-womens-purse",
    src: "/assets/evidence/vnbl-womens-purse-auctioneer.jpg",
    webpSrc: "/assets/evidence/vnbl-womens-purse-auctioneer.webp",
    alt: "Women's League team purse wall and live auctioneer console",
    caption: "VNBL Women's Edition · Team Purse & Operator Desk",
  },
];

const SLIDE_DURATION_MS = 4000;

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
      <div className="relative w-full min-w-0 max-w-xl mx-auto">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-2.5 shadow-[0_20px_48px_-24px_rgba(15,23,42,0.18)]">
          <div className="relative w-full aspect-[3/2] rounded-xl overflow-hidden bg-slate-900">
            {SLIDES.map((slide, index) => {
              const isActive = index === currentIndex;
              const isLcp = index === 0;
              return (
                <picture
                  key={slide.id}
                  className={`absolute inset-0 h-full w-full ${
                    reducedMotion ? "" : "transition-opacity duration-700 ease-in-out"
                  } ${isActive ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"}`}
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
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent px-4 pb-3 pt-10">
              <div className="flex items-center justify-between gap-3 text-xs text-white">
                <span className="font-medium truncate">{activeSlide.caption}</span>
                <span className="shrink-0 font-mono text-[11px] font-medium text-slate-300 tabular-nums">
                  {String(currentIndex + 1).padStart(2, "0")} / {String(SLIDES.length).padStart(2, "0")}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex min-w-0 items-center justify-between gap-3 px-1.5 pb-0.5">
            <span className="min-w-0 flex-1 text-xs font-medium text-slate-600 truncate">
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
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    index === currentIndex
                      ? "w-6 bg-slate-900"
                      : "w-2 bg-slate-300 hover:bg-slate-400"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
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
