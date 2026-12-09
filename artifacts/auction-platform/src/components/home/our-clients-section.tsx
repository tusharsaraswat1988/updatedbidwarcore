import { useState, useMemo, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, Trophy, ChevronLeft, ChevronRight } from "lucide-react";
import { PUBLIC_ICON_STROKE_WIDTH } from "@/lib/public-icon-system";
import { clientKeys } from "@/lib/initial-data/query-keys";
import { useHomeInitialData } from "@/lib/initial-data/initial-data-provider";
import type { ClientRecord } from "@/lib/initial-data/types";

const FALLBACK_CLIENTS: ClientRecord[] = [
  {
    id: 1,
    name: "Vyapari Network",
    clientType: "brand",
    displayOrder: 0,
    active: true,
  },
  {
    id: 2,
    name: "Rotary Shine",
    clientType: "organisation",
    displayOrder: 1,
    active: true,
  },
  {
    id: 3,
    name: "SJMAA (St. John's Marhauli Alumni Association)",
    clientType: "organisation",
    displayOrder: 2,
    active: true,
  },
  {
    id: 4,
    name: "Lions Diamond Varanasi",
    clientType: "organisation",
    displayOrder: 3,
    active: true,
  },
  {
    id: 5,
    name: "Heritage Hospitals",
    clientType: "brand",
    displayOrder: 4,
    active: true,
  },
  {
    id: 6,
    name: "Good Morning",
    clientType: "brand",
    displayOrder: 5,
    active: true,
  },
  {
    id: 7,
    name: "Live VNS Studio",
    clientType: "brand",
    displayOrder: 6,
    active: true,
  },
  {
    id: 8,
    name: "KV Tech Media",
    clientType: "brand",
    displayOrder: 7,
    active: true,
  },
];

function getInitials(name: string): string {
  const words = name
    .replace(/[()]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + (words[1]?.[0] || "")).toUpperCase();
}

export function OurClientsSection({ variant = "dark" }: { variant?: "dark" | "light" | "arena" }) {
  const isLight = variant === "light";
  const isArena = variant === "arena";
  const initialData = useHomeInitialData();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeftState, setScrollLeftState] = useState(0);
  const [dragMoved, setDragMoved] = useState(false);

  const { data: clientsData } = useQuery({
    queryKey: clientKeys.active,
    queryFn: async () => {
      const res = await fetch("/api/clients");
      if (!res.ok) throw new Error("Failed to load clients");
      return (await res.json()) as ClientRecord[];
    },
    initialData: initialData?.clients && initialData.clients.length > 0 ? initialData.clients : undefined,
    staleTime: 30_000,
  });

  const allClients = useMemo(() => {
    const list = clientsData && clientsData.length > 0 ? clientsData : FALLBACK_CLIENTS;
    return list.filter((c) => {
      if (c.active === false) return false;
      const lower = (c.name || "").toLowerCase();
      if (lower.includes("cwp detailer") || lower.includes("cwp motor") || lower.includes("detailer's and motors")) {
        return false;
      }
      return true;
    });
  }, [clientsData]);

  const handleScroll = useCallback((dir: -1 | 1) => {
    if (!scrollRef.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollRef.current.scrollBy({ left: 320 * dir, behavior: reduce ? "auto" : "smooth" });
  }, []);

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!scrollRef.current) return;
    setIsDragging(true);
    setDragMoved(false);
    setStartX(e.pageX - scrollRef.current.offsetLeft);
    setScrollLeftState(scrollRef.current.scrollLeft);
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - startX) * 1.5;
    scrollRef.current.scrollLeft = scrollLeftState - walk;
    if (Math.abs(x - startX) > 4) {
      setDragMoved(true);
    }
  };

  const onMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  return (
    <section
      id="our-clients"
      className={
        isLight
          ? "relative border-y border-slate-200 bg-white py-12 sm:py-16 overflow-hidden select-none"
          : "relative border-t border-white/10 bg-black/40 py-16 sm:py-20 overflow-hidden select-none"
      }
      aria-labelledby="our-clients-heading"
    >
      {!isLight && !isArena && (
        <>
          <div className="pointer-events-none absolute -left-40 top-1/2 -translate-y-1/2 h-96 w-96 rounded-full bg-amber-500/5 blur-3xl" />
          <div className="pointer-events-none absolute -right-40 top-1/2 -translate-y-1/2 h-96 w-96 rounded-full bg-amber-500/5 blur-3xl" />
        </>
      )}

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="max-w-2xl">
            {isLight ? (
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Organisations &amp; Partners
              </p>
            ) : isArena ? (
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B82E] mb-2">
                02 · Organisations &amp; Partners
              </p>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.24em] text-primary font-mono mb-3">
                <Trophy className="w-3 h-3 text-amber-400" aria-hidden="true" />
                <span>Organisations &amp; Partners</span>
              </div>
            )}

            <h2
              id="our-clients-heading"
              className={
                isLight
                  ? "mt-2.5 text-display-lg font-display font-bold tracking-tight text-slate-900"
                  : "font-display text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-white"
              }
            >
              {isLight ? (
                "Trusted by League Organisers & Regional Brands"
              ) : isArena ? (
                "Trusted by League Organisers & Regional Brands"
              ) : (
                <>
                  Trusted by League Organisers &amp;{" "}
                  <span className="gold-text">Regional Brands</span>
                </>
              )}
            </h2>

            <p className={isLight ? "mt-2 text-sm text-slate-600 leading-relaxed" : isArena ? "mt-2 text-sm text-slate-300 leading-relaxed" : "mt-2 text-xs sm:text-sm text-muted-foreground leading-relaxed"}>
              From business associations and alumni committees to media studios and corporate tournaments across India.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-end">
            <button
              type="button"
              onClick={() => handleScroll(-1)}
              className={
                isLight
                  ? "bw-carousel-btn"
                  : isArena
                    ? "h-10 w-10 rounded-lg border border-white/15 bg-[#0B1224] hover:border-[#F5B82E]/60 hover:text-[#F5B82E] text-slate-200 flex items-center justify-center transition cursor-pointer"
                    : "w-9 h-9 rounded-xl border border-white/10 bg-slate-900/80 hover:bg-slate-800 hover:border-amber-400/50 text-slate-300 hover:text-white flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
              }
              title="Scroll organisations left"
              aria-label="Scroll organisations left"
            >
              <ChevronLeft className="w-4 h-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleScroll(1)}
              className={
                isLight
                  ? "bw-carousel-btn"
                  : isArena
                    ? "h-10 w-10 rounded-lg border border-white/15 bg-[#0B1224] hover:border-[#F5B82E]/60 hover:text-[#F5B82E] text-slate-200 flex items-center justify-center transition cursor-pointer"
                    : "w-9 h-9 rounded-xl border border-white/10 bg-slate-900/80 hover:bg-slate-800 hover:border-amber-400/50 text-slate-300 hover:text-white flex items-center justify-center transition shadow-sm active:scale-95 cursor-pointer"
              }
              title="Scroll organisations right"
              aria-label="Scroll organisations right"
            >
              <ChevronRight className="w-4 h-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Horizontal Scroll Track */}
        <div className="relative">
          <div
            ref={scrollRef}
            role="region"
            aria-label="Partner organisations and brands"
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUpOrLeave}
            onMouseLeave={onMouseUpOrLeave}
            className="flex min-w-0 max-w-full items-stretch gap-4 overflow-x-auto overscroll-x-contain py-2 pb-3 snap-x snap-mandatory cursor-grab active:cursor-grabbing [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {allClients.map((client) => {
              const hasWebsite = Boolean(client.websiteUrl);
              const CardWrapper = hasWebsite ? "a" : "div";
              const wrapperProps = hasWebsite
                ? {
                    href: client.websiteUrl!,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    onClick: (e: React.MouseEvent) => {
                      if (dragMoved) {
                        e.preventDefault();
                      }
                    },
                    title: `Visit ${client.name}`,
                  }
                : {};

              const initials = getInitials(client.name);
              const isOrg = client.clientType === "organisation";

              return (
                <CardWrapper
                  key={client.id}
                  {...wrapperProps}
                  className={
                    isLight
                      ? `group relative flex flex-col justify-between w-[216px] sm:w-[232px] flex-shrink-0 rounded-xl border border-slate-200 bg-white p-5 transition-all duration-150 hover:border-slate-300 hover:shadow-sm ${
                          hasWebsite ? "cursor-pointer" : ""
                        }`
                      : isArena
                        ? `group relative flex flex-col justify-between w-[216px] sm:w-[236px] flex-shrink-0 rounded-xl border border-white/12 bg-[#0B1224]/75 p-4 transition-colors duration-200 hover:border-[#F5B82E]/50 ${
                            hasWebsite ? "cursor-pointer" : ""
                          }`
                        : `group relative flex flex-col justify-between w-[220px] sm:w-[250px] md:w-[270px] flex-shrink-0 rounded-2xl border border-white/10 bg-gradient-to-b from-card/70 to-card/40 p-4 sm:p-5 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-amber-400/50 hover:shadow-xl hover:shadow-amber-500/5 ${
                            hasWebsite ? "cursor-pointer" : ""
                          }`
                  }
                >
                  {!isLight && !isArena && (
                    <div className="flex items-center justify-start w-full mb-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider font-mono ${
                          isOrg
                            ? "bg-sky-500/10 text-sky-400 border border-sky-500/30"
                            : "bg-amber-500/10 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {isOrg ? <Trophy className="w-2.5 h-2.5" aria-hidden="true" /> : <Building2 className="w-2.5 h-2.5" aria-hidden="true" />}
                        {isOrg ? "Organisation" : "Brand"}
                      </span>
                    </div>
                  )}

                  <div
                    className={
                      isLight
                        ? "flex h-[84px] w-full items-center justify-center rounded-lg border border-slate-100 bg-slate-50/80 px-4 py-2.5"
                        : isArena
                          ? "flex h-[84px] w-full items-center justify-center rounded-lg border border-white/10 bg-[#151F38]/85 px-4 py-3"
                          : "my-auto py-3 flex items-center justify-center w-full min-h-[84px]"
                    }
                  >
                    {client.logoUrl ? (
                      <img
                        src={client.logoUrl}
                        alt={`${client.name} logo`}
                        width={160}
                        height={85}
                        className="max-h-[56px] w-auto max-w-[86%] object-contain transition-transform duration-200 group-hover:scale-[1.03] pointer-events-none"
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                    ) : (
                      <div
                        className={
                          isLight
                            ? "h-14 w-14 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center transition-colors duration-150 group-hover:bg-slate-800"
                            : isArena
                              ? "h-12 w-24 rounded-lg bg-[#0B1224] border border-[#F5B82E]/30 flex items-center justify-center transition-colors duration-150 group-hover:border-[#F5B82E]"
                              : "h-16 w-16 sm:h-18 sm:w-18 rounded-2xl bg-gradient-to-br from-amber-500/20 via-black to-zinc-900 border border-amber-400/30 flex items-center justify-center shadow-inner group-hover:border-amber-400 group-hover:scale-105 transition-all duration-300"
                        }
                      >
                        <span
                          className={
                            isLight
                              ? "font-display font-bold text-base tracking-wider text-white"
                              : isArena
                                ? "font-display font-bold text-sm tracking-wider text-[#F5B82E]"
                                : "font-display font-black text-lg sm:text-xl tracking-wider text-amber-300"
                          }
                        >
                          {initials}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className={isLight ? "mt-3 pt-3 border-t border-slate-100 w-full text-center" : isArena ? "mt-3 pt-3 border-t border-white/10 w-full text-center" : "mt-3 pt-3 border-t border-white/5 w-full text-center"}>
                    <div
                      className={
                        isLight
                          ? "min-h-[2.5rem] flex items-center justify-center font-semibold text-sm text-slate-900 line-clamp-2 leading-snug"
                          : isArena
                            ? "min-h-[2.25rem] flex items-center justify-center font-display font-semibold text-xs sm:text-[13px] text-[#F6F4EF] group-hover:text-[#F5B82E] transition-colors line-clamp-2 leading-snug"
                            : "font-display font-semibold text-xs sm:text-sm text-foreground group-hover:text-amber-300 transition-colors line-clamp-2 leading-snug"
                      }
                    >
                      {client.name}
                    </div>
                    {isLight && (
                      <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500">
                        {isOrg ? "Organisation" : "Partner"}
                      </div>
                    )}
                  </div>
                </CardWrapper>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
