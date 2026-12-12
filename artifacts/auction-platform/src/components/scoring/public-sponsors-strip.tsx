import { useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  getSponsorsByPriority,
  parseSponsorLogos,
  sanitizeSponsorWebsiteUrl,
  type SponsorLogo,
} from "@/lib/sponsor-logo";
import { cn } from "@/lib/utils";
import { cricketCardClass, cricketSectionTitleClass } from "@/components/scoring/cricket-page-chrome";
import { SponsorRedirectDialog } from "@/components/scoring/sponsor-redirect-dialog";

export function parseTournamentSponsors(raw: string | null | undefined): SponsorLogo[] {
  return getSponsorsByPriority(parseSponsorLogos(raw ?? null));
}

export function PublicSponsorsStrip({
  sponsors,
  title = "Sponsors",
  className,
}: {
  sponsors: SponsorLogo[];
  title?: string;
  className?: string;
}) {
  const [selectedSponsor, setSelectedSponsor] = useState<SponsorLogo | null>(null);

  if (sponsors.length === 0) return null;

  return (
    <section className={cn("space-y-3", className)}>
      <h2 className={cricketSectionTitleClass}>{title}</h2>
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        {sponsors.map((s, idx) => {
          const hasLink = Boolean(sanitizeSponsorWebsiteUrl(s.websiteUrl));
          const cardContent = s.url ? (
            <img
              src={s.url}
              alt={s.name || "Sponsor"}
              className="max-h-12 max-w-[140px] object-contain opacity-90"
              loading="lazy"
            />
          ) : (
            <span className="text-xs text-muted-foreground">{s.name || "Sponsor"}</span>
          );

          if (hasLink) {
            return (
              <button
                key={`${s.url}-${idx}`}
                type="button"
                onClick={() => setSelectedSponsor(s)}
                className={cn(
                  cricketCardClass,
                  "group relative flex items-center justify-center bg-card/60 px-4 py-3 min-h-[72px] min-w-[96px] cursor-pointer hover:border-amber-400/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60",
                )}
                title={s.name ? `Visit ${s.name}` : "Visit sponsor website"}
                aria-label={s.name ? `Visit ${s.name} website` : "Visit sponsor website"}
              >
                {cardContent}
                <ExternalLink className="absolute top-1.5 right-1.5 h-3 w-3 text-amber-400/70 opacity-70 group-hover:opacity-100 transition-opacity" />
              </button>
            );
          }

          return (
            <div
              key={`${s.url}-${idx}`}
              className={cn(
                cricketCardClass,
                "flex items-center justify-center bg-card/60 px-4 py-3 min-h-[72px] min-w-[96px]",
              )}
              title={s.name || undefined}
            >
              {cardContent}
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
