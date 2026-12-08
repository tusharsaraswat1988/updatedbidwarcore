import { useRef, type KeyboardEvent } from "react";
import { Play, ShieldCheck, Quote, ChevronLeft, ChevronRight } from "lucide-react";
import { PUBLIC_ICON_STROKE_WIDTH } from "@/lib/public-icon-system";
import { scrollBehavior } from "../../lib/home-mobile-chrome";

export type OrganizerReview = {
  id: string;
  name: string;
  role: string;
  tournament: string;
  location: string;
  sport: string;
  quote: string;
  rating: number;
  teamsCount: number;
  playersCount: number;
  duration: string;
  youtubeId?: string;
  avatarText: string;
  avatarGradient: string;
  verifiedYear: string;
};

export const ORGANIZER_REVIEWS: OrganizerReview[] = [
  {
    id: "vnbl3-apurv",
    name: "Apurv Mittal",
    role: "Founder, Vyapari Network",
    tournament: "VNBL 3.0 (Vyapari Network Badminton League)",
    location: "Varanasi, UP",
    sport: "Badminton Auction",
    quote:
      "BidWar transformed VNBL 3.0 into a stadium-grade broadcast event. Over 78 players auctioned seamlessly with live LED stage projection, and team owners loved the real-time purse calculation on mobile with zero bidding disputes.",
    rating: 5,
    teamsCount: 6,
    playersCount: 78,
    duration: "",
    avatarText: "AM",
    avatarGradient: "from-amber-500 to-orange-600",
    verifiedYear: "Verified Season 3",
  },
  {
    id: "vnbl-women-swati",
    name: "Swati Mittal",
    role: "Co-Founder, Vyapari Network",
    tournament: "Vyapari Network Badminton League (Women Edition)",
    location: "Varanasi, UP",
    sport: "Badminton · Women's Edition",
    quote:
      "Managing the Women's Edition on BidWar was effortless. The automatic purse guard prevented overspending, all 6 teams stayed fully engaged through their phones, and our committee saved hours of paperwork with instant squad roster exports.",
    rating: 5,
    teamsCount: 6,
    playersCount: 78,
    duration: "00:37",
    youtubeId: "491ZSvhuxVg",
    avatarText: "SM",
    avatarGradient: "from-pink-500 to-rose-600",
    verifiedYear: "Verified 2026",
  },
  {
    id: "bpl-manish",
    name: "Manish Saraogi",
    role: "Real Estate Builder & Convener",
    tournament: "BPL 2026",
    location: "Kanpur, UP",
    sport: "Box Cricket League",
    quote:
      "Switching from manual spreadsheets to BidWar gave BPL 2026 an authentic IPL-style auction rush. 96 players auctioned across 8 franchise teams smoothly with instant countdown buzzers and total budget transparency.",
    rating: 5,
    teamsCount: 8,
    playersCount: 96,
    duration: "00:45",
    youtubeId: "nJOcC2Ed-Rs",
    avatarText: "MS",
    avatarGradient: "from-blue-600 to-cyan-500",
    verifiedYear: "Verified 2026",
  },
  {
    id: "accl-vishal",
    name: "Vishal Mehta",
    role: "Founder, Awadh Group",
    tournament: "Awadh Corporate Cricket League - Season 2",
    location: "Lucknow, UP",
    sport: "Corporate Cricket · T20",
    quote:
      "Auctioning 350 players for 15 corporate franchises in a single day was massive. We specially invited the BidWar team from Varanasi to Lucknow to manage operations on-ground, and they executed it incredibly well. Managing complex age-wise and city-wise player categories on the live stage with real-time purse tracking was completely seamless.",
    rating: 5,
    teamsCount: 15,
    playersCount: 350,
    duration: "",
    avatarText: "VM",
    avatarGradient: "from-purple-600 to-indigo-500",
    verifiedYear: "Verified Season 2",
  },
  {
    id: "apl-punit",
    name: "Mr. Punit",
    role: "President, SJMAA (St. John's Marhauli Alumni Association)",
    tournament: "Alumni Premier League (APL)",
    location: "Varanasi, UP",
    sport: "Cricket Auction",
    quote:
      "Bringing alumni batches together for the Alumni Premier League was made incredibly exciting with BidWar. 65 players auctioned across 5 teams with zero disputes, transparent purse tracking, and an authentic IPL auction feel that everyone praised.",
    rating: 5,
    teamsCount: 5,
    playersCount: 65,
    duration: "",
    avatarText: "P",
    avatarGradient: "from-emerald-600 to-teal-500",
    verifiedYear: "Verified 2026",
  },
];

export function OrganizerVideoReviews({
  onPlayVideo,
  variant = "dark",
}: {
  onPlayVideo: (review: OrganizerReview) => void;
  variant?: "dark" | "light";
}) {
  const isLight = variant === "light";
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: "left" | "right") => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const card = scroller.querySelector<HTMLElement>("[data-review-card]");
    const gap = 16;
    const scrollAmount = card ? card.offsetWidth + gap : scroller.clientWidth;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: scrollBehavior(reduce),
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      scroll("right");
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      scroll("left");
    }
  };

  return (
    <section
      id="reviews"
      className={
        isLight
          ? "border-y border-slate-200 bg-slate-50 py-16 sm:py-20 scroll-mt-24"
          : "mx-auto min-w-0 max-w-7xl px-5 py-16 scroll-mt-24"
      }
    >
      <div className={isLight ? "mx-auto min-w-0 max-w-7xl px-5" : ""}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          {isLight ? (
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Verified Organiser Feedback
            </p>
          ) : (
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.24em] text-primary">
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Verified Organiser Feedback</span>
            </div>
          )}
          <h2 className={isLight ? "text-display-lg mt-2.5 max-w-3xl text-slate-900" : "text-display-lg mt-2 max-w-3xl"}>
            What League Organisers Say After Auction Night
          </h2>
          {isLight && (
            <p className="mt-2.5 max-w-2xl text-sm text-slate-600 leading-relaxed">
              Direct quotes and video stories from tournament founders, club presidents, and league conveners across India.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scroll("left")}
            aria-label="Previous organiser review"
            className={
              isLight
                ? "flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 transition cursor-pointer"
                : "flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-card/60 text-foreground hover:border-primary/50 hover:bg-primary/10 transition"
            }
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scroll("right")}
            aria-label="Next organiser review"
            className={
              isLight
                ? "flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 transition cursor-pointer"
                : "flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-card/60 text-foreground hover:border-primary/50 hover:bg-primary/10 transition"
            }
          >
            <ChevronRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        tabIndex={0}
        role="region"
        aria-label="Organizer testimonials"
        onKeyDown={onKeyDown}
        className="flex min-w-0 gap-4 overflow-x-auto overscroll-x-contain pb-4 pt-1 snap-x snap-mandatory focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {ORGANIZER_REVIEWS.map((r) => (
          <article
            key={r.id}
            data-review-card=""
            className={
              isLight
                ? "group relative flex w-[calc(100%-0.5rem)] max-w-full min-w-0 shrink-0 snap-start flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:w-[340px] lg:w-[360px]"
                : "panel group relative flex w-full max-w-full min-w-0 shrink-0 snap-start flex-col justify-between overflow-hidden rounded-xl border border-white/10 bg-card/40 p-5 shadow-lg sm:w-[min(22rem,85%)] md:w-[380px]"
            }
          >
            {!isLight && (
              <div className="pointer-events-none absolute -right-16 -top-16 h-36 w-36 rounded-full bg-primary/10 opacity-30 blur-2xl group-hover:opacity-60 transition" />
            )}

            <div>
              {/* Header: Avatar, Name, Location and Verified Badge */}
              <div className={isLight ? "border-b border-slate-100 pb-4" : "border-b border-white/10 pb-3.5"}>
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={
                        isLight
                          ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-display text-xs font-bold tracking-wide text-white"
                          : `flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${r.avatarGradient} font-display text-sm font-bold text-white shadow-sm`
                      }
                    >
                      {r.avatarText}
                    </div>
                    <div className="min-w-0">
                      <h3 className={isLight ? "text-sm font-semibold text-slate-900 break-words" : "font-display text-sm font-bold text-foreground break-words"}>
                        {r.name}
                      </h3>
                      <p className={isLight ? "text-xs text-slate-500" : "font-mono text-[10px] text-primary"}>
                        {r.location}
                      </p>
                    </div>
                  </div>

                  <span
                    className={
                      isLight
                        ? "inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 border border-emerald-200"
                        : "inline-flex shrink-0 items-center rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide text-emerald-400 border border-emerald-500/20"
                    }
                  >
                    {r.verifiedYear}
                  </span>
                </div>

                <p className={isLight ? "mt-2 text-xs leading-snug text-slate-600 break-words" : "mt-2 text-[11px] leading-snug text-muted-foreground break-words"}>
                  {r.role}
                </p>
              </div>

              {/* Tournament & Sport metadata */}
              {isLight ? (
                <div className="mt-3.5 space-y-0.5">
                  <div className="text-xs font-semibold text-slate-900">{r.tournament}</div>
                  <div className="font-mono text-[11px] text-slate-500">{r.sport}</div>
                </div>
              ) : (
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-md bg-white/[0.06] px-2 py-1 font-mono text-[10px] font-medium text-amber-300/90 border border-white/10">
                    {r.tournament}
                  </span>
                  <span className="inline-flex items-center rounded-md bg-white/[0.03] px-2 py-1 font-mono text-[10px] text-muted-foreground border border-white/5">
                    {r.sport}
                  </span>
                </div>
              )}

              {/* Quote */}
              <div className="mt-3.5 flex items-start gap-2">
                <Quote
                  className={isLight ? "h-4 w-4 shrink-0 text-slate-300 mt-0.5" : "h-4 w-4 shrink-0 text-primary/40 mt-0.5"}
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
                <p className={isLight ? "min-w-0 break-words text-[13px] leading-relaxed text-slate-700 line-clamp-5" : "min-w-0 break-words text-xs font-normal italic leading-relaxed text-foreground/85"}>
                  {r.quote}
                </p>
              </div>

              {/* Stats bar */}
              <div
                className={
                  isLight
                    ? "mt-4 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-center border border-slate-200"
                    : "mt-4 grid grid-cols-2 gap-2 rounded-lg bg-black/40 p-2.5 text-center border border-white/5"
                }
              >
                <div>
                  <div className={isLight ? "text-[10px] font-semibold uppercase tracking-wider text-slate-500" : "text-[9px] uppercase tracking-wider text-muted-foreground"}>
                    Teams
                  </div>
                  <div className={isLight ? "font-mono text-sm text-slate-900 font-bold tabular-nums" : "font-mono text-sm text-foreground font-bold"}>
                    {r.teamsCount}
                  </div>
                </div>
                <div className={isLight ? "border-l border-slate-200" : "border-l border-white/10"}>
                  <div className={isLight ? "text-[10px] font-semibold uppercase tracking-wider text-slate-500" : "text-[9px] uppercase tracking-wider text-muted-foreground"}>
                    Allotted
                  </div>
                  <div className={isLight ? "font-mono text-sm text-slate-900 font-bold tabular-nums" : "font-mono text-sm text-primary font-bold"}>
                    {r.playersCount} Players
                  </div>
                </div>
              </div>
            </div>

            {/* Video Action Button or Verified Testimonial Badge */}
            <div className={isLight ? "mt-5 border-t border-slate-100 pt-4" : "mt-5 border-t border-white/10 pt-3"}>
              {r.youtubeId ? (
                <button
                  type="button"
                  onClick={() => onPlayVideo(r)}
                  className="gold-button gold-button-hover flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  <span>{`Watch Video (${r.duration})`}</span>
                </button>
              ) : (
                <div
                  className={
                    isLight
                      ? "flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700"
                      : "flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-400 font-mono"
                  }
                >
                  <ShieldCheck
                    className={isLight ? "h-4 w-4 shrink-0 text-emerald-700" : "h-4 w-4 shrink-0"}
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                  <span>Verified Tournament Review</span>
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
      </div>
    </section>
  );
}
