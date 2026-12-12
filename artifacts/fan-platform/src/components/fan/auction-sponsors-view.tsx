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
    labelClass: "text-slate-600 dark:text-slate-300",
  },
  {
    tier: SponsorPriorityType.CO_SPONSOR,
    heading: "Co-Sponsors",
    badgeText: "Co-Sponsor",
    icon: Star,
    labelClass: "text-[#176B9A] dark:text-sky-400",
  },
  {
    tier: SponsorPriorityType.LIVE_STREAMING_PARTNER,
    heading: "Live Streaming Partner",
    badgeText: "Live Streaming Partner",
    icon: Radio,
    labelClass: "text-slate-500 dark:text-slate-400",
  },
  {
    tier: SponsorPriorityType.PLATINUM,
    heading: "Platinum",
    badgeText: "Platinum",
    icon: Sparkles,
    labelClass: "text-slate-500 dark:text-slate-400",
  },
  {
    tier: SponsorPriorityType.GOLD,
    heading: "Gold",
    badgeText: "Gold",
    icon: Award,
    labelClass: "text-slate-500 dark:text-slate-400",
  },
  {
    tier: SponsorPriorityType.SILVER,
    heading: "Silver",
    badgeText: "Silver",
    icon: ShieldCheck,
    labelClass: "text-slate-500 dark:text-slate-400",
  },
  {
    tier: SponsorPriorityType.BRONZE,
    heading: "Bronze",
    badgeText: "Bronze",
    icon: ShieldCheck,
    labelClass: "text-slate-500 dark:text-slate-400",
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
          "relative rounded-2xl border border-slate-200/80 bg-white/75 px-5 py-6 shadow-[0_8px_28px_-14px_rgba(15,41,66,0.16)] dark:border-white/10 dark:bg-white/[0.03]",
        variant === "co" &&
          "rounded-2xl border border-slate-200/60 bg-white/55 px-4 py-5 shadow-[0_6px_20px_-14px_rgba(23,107,154,0.18)] dark:border-white/10 dark:bg-white/[0.025]",
        variant === "standard" && "px-1",
      )}
    >
      {showLogo ? (
        <div
          className={cn(
            "flex items-center justify-center rounded-2xl bg-white border border-slate-200/75 shadow-[0_6px_18px_-8px_rgba(23,107,154,0.18),0_2px_6px_-2px_rgba(15,23,42,0.06)] transition-transform duration-200 ease-out group-hover:-translate-y-0.5 motion-reduce:transform-none dark:border-white/15 dark:shadow-[0_6px_20px_-8px_rgba(56,189,248,0.18)]",
            variant === "title" && "px-5 py-4 min-h-[104px] sm:min-h-[124px] max-w-[280px] sm:max-w-[340px] w-full",
            variant === "co" && "px-4 py-3 min-h-[80px] sm:min-h-[92px] max-w-[210px] sm:max-w-[240px] w-full",
            variant === "standard" && "px-3 py-2.5 h-[72px] sm:h-[80px] w-full max-w-[144px] sm:max-w-[160px]",
          )}
        >
          <img
            src={logoSrc!}
            alt={`${displayName} — ${typeLabel}`}
            onError={() => setImgFailed(true)}
            loading="lazy"
            className={cn(
              "max-h-full max-w-full object-contain",
              variant === "title" && "max-h-24 sm:max-h-28",
              variant === "co" && "max-h-16 sm:max-h-20",
              variant === "standard" && "max-h-12 sm:max-h-14",
            )}
          />
        </div>
      ) : (
        <div
          className={cn(
            "flex items-center justify-center rounded-2xl bg-slate-100/90 border border-slate-200/75 dark:bg-white/[0.06] dark:border-white/10",
            variant === "title" && "h-20 w-20",
            variant === "co" && "h-16 w-16",
            variant === "standard" && "h-14 w-14",
          )}
        >
          <TierIcon
            className={cn(
              tierMeta.labelClass,
              variant === "title" ? "h-8 w-8" : variant === "co" ? "h-6 w-6" : "h-5 w-5",
            )}
          />
        </div>
      )}

      <div className={cn("w-full min-w-0", variant === "title" ? "mt-4" : "mt-3")}>
        <p
          className={cn(
            "text-slate-800 dark:text-slate-100 leading-snug break-words",
            variant === "title" && "text-base sm:text-xl font-bold tracking-tight",
            variant === "co" && "text-sm sm:text-base font-semibold",
            variant === "standard" && "text-xs sm:text-sm font-medium",
          )}
        >
          {displayName}
          {safeHref && (
            <ExternalLink className="ml-1 inline-block h-3 w-3 align-middle text-slate-400 transition-colors group-hover:text-[#176B9A] dark:group-hover:text-sky-400" />
          )}
        </p>
        <p
          className={cn(
            "mt-1 text-[10px] font-medium uppercase tracking-[0.12em] leading-tight break-words",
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
        className="block w-full rounded-2xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#176B9A] dark:focus-visible:ring-sky-400"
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
                    ? "grid-cols-1 gap-5"
                    : isCo
                      ? "grid-cols-1 xs:grid-cols-2 gap-x-6 gap-y-6"
                      : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 sm:gap-x-6 gap-y-7 sm:gap-y-8",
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
