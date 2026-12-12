import React, { useMemo } from "react";
import {
  parseSponsorLogos,
  getSponsorsByPriority,
  SponsorPriorityType,
  type PrioritizedSponsor,
} from "@workspace/api-base/sponsor-priority";
import { cldUrl } from "@/lib/cloudinary";
import { Award, Crown, ExternalLink, Radio, ShieldCheck, Sparkles, Star } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AuctionSponsorsViewProps {
  sponsorLogos?: string | null;
  tournamentName?: string;
}

const TIER_ORDER: Array<{
  tier: SponsorPriorityType;
  heading: string;
  badgeText: string;
  icon: React.ElementType;
  accentClass: string;
}> = [
  {
    tier: SponsorPriorityType.TITLE,
    heading: "Title Sponsor",
    badgeText: "Title Sponsor",
    icon: Crown,
    accentClass: "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-500/30",
  },
  {
    tier: SponsorPriorityType.CO_SPONSOR,
    heading: "Co-Sponsor",
    badgeText: "Co-Sponsor",
    icon: Star,
    accentClass: "text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-500/15 dark:border-sky-500/30",
  },
  {
    tier: SponsorPriorityType.LIVE_STREAMING_PARTNER,
    heading: "Live Streaming Partner",
    badgeText: "Live Streaming Partner",
    icon: Radio,
    accentClass: "text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-500/15 dark:border-rose-500/30",
  },
  {
    tier: SponsorPriorityType.PLATINUM,
    heading: "Platinum",
    badgeText: "Platinum",
    icon: Sparkles,
    accentClass: "text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-500/15 dark:border-indigo-500/30",
  },
  {
    tier: SponsorPriorityType.GOLD,
    heading: "Gold",
    badgeText: "Gold",
    icon: Award,
    accentClass: "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-500/30",
  },
  {
    tier: SponsorPriorityType.SILVER,
    heading: "Silver",
    badgeText: "Silver",
    icon: ShieldCheck,
    accentClass: "text-slate-700 bg-slate-100 border-slate-300 dark:text-slate-300 dark:bg-white/10 dark:border-white/15",
  },
  {
    tier: SponsorPriorityType.BRONZE,
    heading: "Bronze",
    badgeText: "Bronze",
    icon: ShieldCheck,
    accentClass: "text-orange-700 bg-orange-50 border-orange-200 dark:text-orange-300 dark:bg-orange-500/15 dark:border-orange-500/30",
  },
  {
    tier: SponsorPriorityType.NORMAL,
    heading: "Partners",
    badgeText: "Partner",
    icon: ShieldCheck,
    accentClass: "text-slate-600 bg-slate-100 border-slate-200 dark:text-slate-300 dark:bg-white/10 dark:border-white/15",
  },
];

function normalizeSponsorUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URLs
  }
  return null;
}

function SponsorDirectoryCard({
  sponsor,
  tierMeta,
  featured = false,
}: {
  sponsor: PrioritizedSponsor;
  tierMeta: (typeof TIER_ORDER)[number];
  featured?: boolean;
}) {
  const safeHref = normalizeSponsorUrl((sponsor as { websiteUrl?: string }).websiteUrl);
  const logoSrc = sponsor.url ? cldUrl(sponsor.url, "banner") : null;
  const typeLabel = sponsor.type?.trim() || tierMeta.badgeText;
  const TierIcon = tierMeta.icon;

  const content = (
    <div
      className={cn(
        "group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300 dark:border-white/10 dark:bg-[#131B2E] dark:hover:border-white/20",
        featured && "sm:flex-row sm:items-center sm:gap-5 sm:p-5",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-center rounded-xl border border-slate-200/90 bg-slate-100 p-3 dark:border-white/10 dark:bg-slate-800/80",
          featured ? "h-24 w-full sm:h-24 sm:w-44 shrink-0" : "h-20 w-full",
        )}
      >
        {logoSrc ? (
          <img
            src={logoSrc}
            alt={sponsor.name || typeLabel}
            className="max-h-full max-w-full object-contain"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1 text-slate-400">
            <TierIcon className="h-6 w-6" />
            <span className="text-[10px] font-semibold uppercase tracking-wider">No Logo</span>
          </div>
        )}
      </div>

      <div className={cn("mt-3 flex-1 min-w-0", featured && "sm:mt-0")}>
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
              tierMeta.accentClass,
            )}
          >
            <TierIcon className="h-3 w-3 shrink-0" />
            <span>{typeLabel}</span>
          </span>
          {safeHref && (
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-slate-700 dark:group-hover:text-white" />
          )}
        </div>

        <h4 className="mt-2 truncate font-display text-base font-bold text-slate-900 dark:text-white">
          {sponsor.name || "Official Partner"}
        </h4>

        {safeHref && (
          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {safeHref.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
          </p>
        )}
      </div>
    </div>
  );

  if (safeHref) {
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-2xl"
      >
        {content}
      </a>
    );
  }

  return content;
}

export function AuctionSponsorsView({
  sponsorLogos,
  tournamentName,
}: AuctionSponsorsViewProps) {
  const groupedSponsors = useMemo(() => {
    const parsed = parseSponsorLogos(sponsorLogos);
    if (parsed.length === 0) return [];
    const sorted = getSponsorsByPriority(parsed);

    const byTier = new Map<SponsorPriorityType, PrioritizedSponsor[]>();
    for (const s of sorted) {
      const list = byTier.get(s.priorityType) ?? [];
      list.push(s);
      byTier.set(s.priorityType, list);
    }

    return TIER_ORDER.map((meta) => ({
      meta,
      items: byTier.get(meta.tier) ?? [],
    })).filter((group) => group.items.length > 0);
  }, [sponsorLogos]);

  if (groupedSponsors.length === 0) {
    return (
      <section
        aria-label="Tournament Sponsors"
        className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-white/10 dark:bg-[#131B2E]"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400">
          <Award className="h-6 w-6" />
        </div>
        <h3 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
          No Sponsors Listed Yet
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Official tournament partners{tournamentName ? ` for ${tournamentName}` : ""} will appear here once configured.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Tournament Sponsors" className="space-y-6 pb-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            Official Sponsors & Partners
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ordered by official tournament partnership tier
          </p>
        </div>
      </div>

      <div className="space-y-6">
        {groupedSponsors.map(({ meta, items }) => {
          const isTopTier =
            meta.tier === SponsorPriorityType.TITLE ||
            meta.tier === SponsorPriorityType.CO_SPONSOR ||
            meta.tier === SponsorPriorityType.LIVE_STREAMING_PARTNER;

          return (
            <div key={meta.tier} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {meta.heading}
                </h3>
                <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              </div>

              <div
                className={cn(
                  "grid gap-3",
                  meta.tier === SponsorPriorityType.TITLE
                    ? "grid-cols-1"
                    : isTopTier
                      ? "grid-cols-1 sm:grid-cols-2"
                      : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
                )}
              >
                {items.map((sponsor, idx) => (
                  <SponsorDirectoryCard
                    key={`${meta.tier}-${sponsor.name}-${idx}`}
                    sponsor={sponsor}
                    tierMeta={meta}
                    featured={meta.tier === SponsorPriorityType.TITLE}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default AuctionSponsorsView;
