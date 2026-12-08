import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useBranding } from "@/hooks/use-branding";
import { MapPin, Users, Calendar, IndianRupee, Trophy } from "lucide-react";
import {
  formatDate,
  formatPurse,
  SPORT_LABEL,
  type Sport,
  type UpcomingTournament,
} from "@/data/upcoming-auctions";
import type { DisplayAuction } from "@/lib/auth";
import { PublicWebsiteLayout } from "@/components/public-website-layout";

// ─── Adapter ──────────────────────────────────────────────────────────────────

function toUpcoming(d: DisplayAuction): UpcomingTournament {
  return {
    id: d.id,
    name: d.name,
    code: d.code || d.name.split(" ").map(w => w[0]).join("").slice(0, 4).toUpperCase(),
    sport: d.sport as Sport,
    city: d.city + (d.state ? `, ${d.state}` : ""),
    date: d.scheduledDate,
    time: d.scheduledTime,
    purse: d.purse,
    playersPerTeam: d.playersPerTeam,
    teams: d.teamsCount,
    primary: d.primaryColor,
    accent: d.accentColor,
  };
}

// ─── SVG Logo Badge ───────────────────────────────────────────────────────────

function LogoBadge({ t }: { t: UpcomingTournament }) {
  const letters = t.code.slice(0, 2);
  const extra = t.code.length > 2 ? t.code[2] : "";

  const sportPath: Record<string, string> = {
    cricket:
      "M28 14 C28 14 20 20 18 28 C16 36 20 40 20 40 L24 36 C24 36 22 32 24 26 C26 20 30 18 30 18 Z M30 18 L34 22 L22 38 L18 34 Z",
    football:
      "M24 14 C18 14 13 19 13 25 C13 31 18 36 24 36 C30 36 35 31 35 25 C35 19 30 14 24 14 Z M24 17 L28 20 L27 25 L24 27 L21 25 L20 20 Z",
    kabaddi:
      "M24 13 C21 13 19 15 19 18 C19 21 21 23 24 23 C27 23 29 21 29 18 C29 15 27 13 24 13 Z M17 27 C17 24 19 22 22 22 L24 24 L26 22 C29 22 31 24 31 27 L31 36 L26 36 L26 30 L24 32 L22 30 L22 36 L17 36 Z",
  };

  const path = sportPath[t.sport] || sportPath.cricket;

  return (
    <svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" role="img" aria-label={`${t.name} logo`}>
      <defs>
        <linearGradient id={`grad-${t.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={t.primary} />
          <stop offset="100%" stopColor={t.primary} stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id={`stroke-${t.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={t.accent} />
          <stop offset="100%" stopColor={t.accent} stopOpacity="0.6" />
        </linearGradient>
      </defs>

      <path
        d="M24 2 L44 10 L44 28 C44 38 34 45 24 47 C14 45 4 38 4 28 L4 10 Z"
        fill={`url(#grad-${t.id})`}
        stroke={t.accent}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M24 5 L41 12 L41 28 C41 37 32 43 24 45 C16 43 7 37 7 28 L7 12 Z"
        fill="none"
        stroke={t.accent}
        strokeWidth="0.6"
        strokeOpacity="0.4"
        strokeLinejoin="round"
      />
      <rect x="4" y="8.5" width="40" height="3" rx="1" fill={t.accent} opacity="0.25" />

      {extra ? (
        <>
          <text x="24" y="26" textAnchor="middle" fontFamily="Arial Black, Arial, sans-serif" fontWeight="900" fontSize="12" fill="white" letterSpacing="0">{letters}</text>
          <text x="24" y="36" textAnchor="middle" fontFamily="Arial Black, Arial, sans-serif" fontWeight="900" fontSize="7" fill={t.accent} letterSpacing="1">{extra}</text>
        </>
      ) : (
        <text x="24" y="31" textAnchor="middle" fontFamily="Arial Black, Arial, sans-serif" fontWeight="900" fontSize="14" fill="white" letterSpacing="1">{letters}</text>
      )}

      <path d={path} fill={t.accent} opacity="0.18" transform="translate(0, 0) scale(0.55) translate(20, 22)" />
      <circle cx="12" cy="14" r="1.2" fill={t.accent} opacity="0.6" />
      <circle cx="36" cy="14" r="1.2" fill={t.accent} opacity="0.6" />
    </svg>
  );
}

// ─── Tournament Card ──────────────────────────────────────────────────────────

function TournamentCard({ t }: { t: UpcomingTournament }) {
  return (
    <div
      className="relative bg-panel border rounded-2xl overflow-hidden transition-all duration-200 hover:border-white/20 hover:shadow-[0_0_30px_rgba(0,0,0,0.6)] flex flex-col"
      style={{ borderColor: `${t.accent}18` }}
    >
      {/* Logo area */}
      <div
        className="relative flex items-center justify-center"
        style={{
          background: `radial-gradient(ellipse at 50% 30%, ${t.primary}cc 0%, ${t.primary}55 60%, oklch(0.22 0.13 265) 100%)`,
          height: "160px",
        }}
      >
        <div
          className="absolute inset-0 opacity-10"
          style={{ backgroundImage: `repeating-linear-gradient(45deg, ${t.accent} 0px, ${t.accent} 1px, transparent 1px, transparent 12px)` }}
        />
        <div className="relative z-10" style={{ width: 88, height: 88 }}>
          <LogoBadge t={t} />
        </div>
        <div
          className="absolute bottom-3 left-3 px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-widest"
          style={{ background: `${t.accent}22`, color: t.accent, border: `1px solid ${t.accent}40` }}
        >
          {t.code}
        </div>
        <div className="absolute bottom-3 right-3 px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-900/75 text-white border border-white/15 backdrop-blur-sm">
          {SPORT_LABEL[t.sport as Sport] ?? t.sport}
        </div>
        <div className="absolute top-3 right-3 flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/80 border border-emerald-400/40 backdrop-blur-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
          <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-wide">Upcoming</span>
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-col gap-3 p-4 flex-1">
        <h3 className="font-bold text-sm leading-snug text-foreground line-clamp-2" style={{ minHeight: "2.5rem" }}>
          {t.name}
        </h3>
        <div className="border-t border-border" />
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <MapPin className="w-3.5 h-3.5 flex-shrink-0 text-amber-700" />
            <span className="font-medium text-foreground">{t.city}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <IndianRupee className="w-3.5 h-3.5 flex-shrink-0 text-amber-700" />
            <span>
              <span className="font-bold text-foreground">{formatPurse(t.purse)}</span>
              <span className="ml-1">per team purse</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Users className="w-3.5 h-3.5 flex-shrink-0 text-amber-700" />
              <span>
                <span className="font-bold text-foreground">{t.playersPerTeam}</span>
                <span className="ml-1">Players / Team</span>
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-1 h-1 rounded-full bg-slate-400 inline-block" />
              <span>+ {t.teams} Teams</span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1 border-t border-border">
            <Calendar className="w-3.5 h-3.5 flex-shrink-0 text-amber-700" />
            <span>
              <span className="font-bold text-foreground">{t.date ? formatDate(t.date) : "TBD"}</span>
              {t.time && <span className="ml-2 text-muted-foreground">{t.time} IST</span>}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function UpcomingAuctions() {
  const [, navigate] = useLocation();
  const { brandName } = useBranding();
  const [items, setItems] = useState<UpcomingTournament[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/display-auctions")
      .then(r => r.json())
      .then((data: DisplayAuction[]) => {
        setItems(data.map(toUpcoming));
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <PublicWebsiteLayout>
      <title>Upcoming Auctions | {brandName}</title>

      {/* Header */}
      <section className="relative py-12 md:py-14 px-6 overflow-hidden">
        <div className="relative max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 mb-3 rounded-full border border-amber-300 bg-amber-50 px-3 py-1">
                <Trophy className="w-4 h-4 text-amber-800" />
                <span className="text-xs font-semibold text-amber-900 uppercase tracking-widest">BidWar Platform</span>
              </div>
              <h1 className="text-4xl md:text-5xl font-display font-black tracking-tight text-foreground">
                Upcoming{" "}
                <span className="text-primary">
                  Auctions
                </span>
              </h1>
              <p className="text-muted-foreground mt-2 text-sm max-w-md">
                Live franchise auctions happening across India. Powered by BidWar&apos;s real-time auction platform.
              </p>
            </div>
            {!loading && items.length > 0 && (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-card border border-border shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse inline-block" />
                  <span className="text-xs font-semibold text-foreground">
                    {items.length} Auction{items.length !== 1 ? "s" : ""} Scheduled
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Grid */}
      <section className="px-6 pb-16">
        <div className="max-w-6xl mx-auto">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <div key={i} className="h-72 rounded-2xl bg-slate-200/70 animate-pulse" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center rounded-2xl border border-border bg-card">
              <Trophy className="w-12 h-12 text-slate-300" />
              <p className="text-muted-foreground text-sm">No upcoming auctions at the moment. Check back soon.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map(t => (
                <TournamentCard key={t.id} t={t} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* CTA */}
      <section className="px-6 pb-14">
        <div className="max-w-6xl mx-auto">
          <div className="rounded-2xl border border-slate-800 bg-[#0F172A] p-8 md:p-10 text-center bw-broadcast-dark shadow-lg">
            <h2 className="text-2xl md:text-3xl font-display font-black text-white mb-2">
              Want to run your own auction?
            </h2>
            <p className="text-slate-300 text-sm mb-6 max-w-sm mx-auto">
              Set up a professional franchise auction in under 15 minutes. Free trial available.
            </p>
            <button
              onClick={() => navigate("/organizer?tab=signup")}
              className="px-8 py-3.5 rounded-xl bg-primary text-slate-950 font-display font-black text-base hover:bg-primary/90 transition-all"
            >
              Start Free on BidWar
            </button>
          </div>
        </div>
      </section>

      <div className="pb-10 text-center px-6">
        <p className="text-xs text-muted-foreground">
          Tournament dates and details are subject to change. Contact respective organizers for confirmation.
        </p>
      </div>
    </PublicWebsiteLayout>
  );
}
