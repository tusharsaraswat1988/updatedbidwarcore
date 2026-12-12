import React, { useMemo, useState } from "react";
import {
  parseSponsorLogos,
  getSponsorsByPriority,
  sanitizeSponsorWebsiteUrl,
  SponsorPriorityType,
  type PrioritizedSponsor,
} from "@workspace/api-base/sponsor-priority";
import { SponsorRedirectDialog } from "@/components/fan/sponsor-redirect-dialog";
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
  labelClass: string;
}> = [
  {
    tier: SponsorPriorityType.TITLE,
    heading: "Title Sponsor",
    badgeText: "Title Sponsor",
    icon: Crown,
    labelClass: "text-amber-700 dark:text-amber-400",
  },
  {
    tier: SponsorPriorityType.CO_SPONSOR,
    heading: "Co-Sponsors",
    badgeText: "Co-Sponsor",
    icon: Star,
    labelClass: "text-sky-700 dark:text-sky-400",
  },
  {
    tier: SponsorPriorityType.LIVE_STREAMING_PARTNER,
    heading: "Live Streaming Partner",
    badgeText: "Live Streaming Partner",
    icon: Radio,
    labelClass: "text-rose-700 dark:text-rose-400",
  },
  {
    tier: SponsorPriorityType.PLATINUM,
    heading: "Platinum",
    badgeText: "Platinum",
    icon: Sparkles,
    labelClass: "text-indigo-700 dark:text-indigo-400",
  },
  {
    tier: SponsorPriorityType.GOLD,
    heading: "Gold",
    badgeText: "Gold",
    icon: Award,
    labelClass: "text-amber-700 dark:text-amber-400",
  },
  {
    tier: SponsorPriorityType.SILVER,
    heading: "Silver",
    badgeText: "Silver",
    icon: ShieldCheck,
    labelClass: "text-slate-600 dark:text-slate-300",
  },
  {
    tier: SponsorPriorityType.BRONZE,
    heading: "Bronze",
    badgeText: "Bronze",
    icon: ShieldCheck,
    labelClass: "text-orange-700 dark:text-orange-400",
  },
  {
    tier: SponsorPriorityType.NORMAL,
    heading: "Partners",
    badgeText: "Partner",
    icon: ShieldCheck,
    labelClass: "text-slate-500 dark:text-slate-400",
  },
];

function SponsorShowcaseItem({
  sponsor,
  tierMeta,
  variant,
  onSelectSponsor,
}: {
  sponsor: PrioritizedSponsor;
  tierMeta: (typeof TIER_ORDER)[number];
  variant: "title" | "co" | "standard";
  onSelectSponsor: (sponsor: PrioritizedSponsor) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeHref = sanitizeSponsorWebsiteUrl(sponsor.websiteUrl);
  const logoSrc = sponsor.url ? cldUrl(sponsor.url, "banner") || sponsor.url : null;
  const showLogo = Boolean(logoSrc && !imgFailed);
  const typeLabel = sponsor.type?.trim() || tierMeta.badgeText;
  const displayName = sponsor.name?.trim() || typeLabel;
  const TierIcon = tierMeta.icon;

  const inner = (
    <div
      className={cn(
        "group flex flex-col items-center text-center",
        variant === "title" &&
          "relative rounded-2xl border border-amber-500/30 bg-gradient-to-b from-amber-50/70 via-white/80 to-transparent px-4 py-5 dark:border-amber-400/25 dark:from-amber-500/[0.08] dark:via-white/[0.02] dark:to-transparent",
        variant === "co" &&
          "rounded-xl border-b border-slate-200/80 px-2 pb-4 pt-2 dark:border-white/10",
        variant === "standard" && "px-1 py-1.5",
      )}
    >
      {showLogo ? (
        <div
          className={cn(
            "flex w-full items-center justify-center",
            variant === "title" && "min-h-[84px] sm:min-h-[112px]",
            variant === "co" && "min-h-[64px] sm:min-h-[80px]",
            variant === "standard" && "min-h-[48px] sm:min-h-[56px]",
          )}
        >
          <img
            src={logoSrc!}
            alt={`${displayName} — ${typeLabel}`}
            onError={() => setImgFailed(true)}
            loading="lazy"
            className={cn(
              "object-contain transition-transform duration-200 group-hover:scale-[1.03]",
              variant === "title" && "max-h-28 sm:max-h-36 max-w-[260px] sm:max-w-[340px]",
              variant === "co" && "max-h-20 sm:max-h-24 max-w-[190px] sm:max-w-[220px]",
              variant === "standard" && "max-h-14 sm:max-h-16 max-w-[140px] sm:max-w-[160px]",
            )}
          />
        </div>
      ) : (
        <div className="flex items-center justify-center py-2">
          <TierIcon
            className={cn(
              tierMeta.labelClass,
              variant === "title" ? "h-8 w-8" : variant === "co" ? "h-6 w-6" : "h-5 w-5",
            )}
          />
        </div>
      )}

      <div className={cn("mt-2 w-full min-w-0", variant === "title" && "mt-3")}>
        <p
          className={cn(
            "font-display font-bold text-slate-900 dark:text-white leading-snug break-words",
            variant === "title" && "text-lg sm:text-2xl font-black tracking-tight",
            variant === "co" && "text-sm sm:text-base font-extrabold",
            variant === "standard" && "text-xs sm:text-sm font-bold",
          )}
        >
          {displayName}
          {safeHref && (
            <ExternalLink className="ml-1 inline-block h-3 w-3 align-middle text-slate-400 group-hover:text-amber-500" />
          )}
        </p>
        <p
          className={cn(
            "mt-0.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider leading-tight break-words",
            tierMeta.labelClass,
          )}
        >
          {typeLabel}
        </p>
      </div>
    </div>
  );

  if (safeHref) {
    return (
      <button
        type="button"
        onClick={() => onSelectSponsor(sponsor)}
        className="block w-full rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        aria-label={`Visit ${displayName} website`}
      >
        {inner}
      </button>
    );
  }

  return inner;
}

export function AuctionSponsorsView({
  sponsorLogos,
  tournamentName,
}: AuctionSponsorsViewProps) {
  const [selectedSponsor, setSelectedSponsor] = useState<PrioritizedSponsor | null>(null);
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
        className="py-10 text-center"
      >
        <Award className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" />
        <h3 className="mt-2.5 font-display text-base font-bold text-slate-900 dark:text-white">
          No Sponsors Listed Yet
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Official tournament partners{tournamentName ? ` for ${tournamentName}` : ""} will appear here once configured.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Tournament Sponsors" className="space-y-6 pb-8">
      <div className="space-y-7">
        {groupedSponsors.map(({ meta, items }) => {
          const isTitle = meta.tier === SponsorPriorityType.TITLE;
          const isCo = meta.tier === SponsorPriorityType.CO_SPONSOR;
          const variant = isTitle ? "title" : isCo ? "co" : "standard";

          return (
            <div key={meta.tier} className="space-y-3">
              <div className="flex items-center gap-2.5">
                <h2
                  className={cn(
                    "text-[11px] font-black uppercase tracking-[0.16em] shrink-0",
                    meta.labelClass,
                  )}
                >
                  {meta.heading}
                </h2>
                <span className="h-px flex-1 bg-slate-200/90 dark:bg-white/10" />
              </div>

              <div
                className={cn(
                  "grid items-start",
                  isTitle
                    ? "grid-cols-1 gap-4"
                    : isCo
                      ? "grid-cols-1 xs:grid-cols-2 gap-x-5 gap-y-4"
                      : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-5",
                )}
              >
                {items.map((sponsor, idx) => (
                  <SponsorShowcaseItem
                    key={`${meta.tier}-${sponsor.name}-${idx}`}
                    sponsor={sponsor}
                    tierMeta={meta}
                    variant={variant}
                    onSelectSponsor={setSelectedSponsor}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <SponsorRedirectDialog
        sponsor={selectedSponsor}
        open={Boolean(selectedSponsor)}
        onOpenChange={(open) => {
          if (!open) setSelectedSponsor(null);
        }}
      />
    </section>
  );
}

export default AuctionSponsorsView;
