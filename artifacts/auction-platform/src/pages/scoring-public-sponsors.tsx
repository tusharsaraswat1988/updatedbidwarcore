import { useState } from "react";
import { useRoute } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { getPublicSchedule } from "@/lib/scoring-foundation-api";
import {
  CricketFanEmpty,
  CricketFanExperienceShell,
  CricketFanLoading,
} from "@/components/scoring/public-tournament-shell";
import { PublicSponsorsStrip, parseTournamentSponsors } from "@/components/scoring/public-sponsors-strip";
import { SponsorRedirectDialog } from "@/components/scoring/sponsor-redirect-dialog";
import { cricketCardClass, cricketSectionTitleClass } from "@/components/scoring/cricket-page-chrome";
import { sanitizeSponsorWebsiteUrl, type SponsorLogo } from "@/lib/sponsor-logo";
import type { PublicSchedulePayload } from "@/lib/public-tournament-types";
import { cn } from "@/lib/utils";

export default function ScoringPublicSponsorsPage() {
  const [, params] = useRoute("/tournament/:id/cricket/sponsors");
  const tournamentId = parseInt(params?.id || "0");
  const [selectedSponsor, setSelectedSponsor] = useState<SponsorLogo | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["scoring-public", tournamentId],
    queryFn: () => getPublicSchedule(tournamentId) as Promise<PublicSchedulePayload>,
    enabled: !!tournamentId,
  });

  const liveMatchId = (data?.matches ?? []).find((m) => m.status === "live")?.id ?? null;
  const sponsors = parseTournamentSponsors(data?.tournament?.sponsorLogos);

  if (isLoading) return <CricketFanLoading tournamentId={tournamentId} />;
  if (error || !data?.tournament) {
    return <CricketFanEmpty tournamentId={tournamentId} message="Sponsors not available." />;
  }

  return (
    <CricketFanExperienceShell tournamentId={tournamentId} liveMatchId={liveMatchId}>
      <header className="mb-6 space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Partners</p>
        <h1 className="font-display text-3xl font-bold tracking-tight">{data.tournament.name}</h1>
        <p className="text-sm text-muted-foreground">Official sponsors of this tournament.</p>
      </header>

      {sponsors.length === 0 ? (
        <div className={cn(cricketCardClass, "px-4 py-8 text-center text-sm text-muted-foreground")}>
          Sponsors will appear here when the organizer publishes partner logos.
        </div>
      ) : (
        <div className="space-y-8">
          <PublicSponsorsStrip sponsors={sponsors} title="All sponsors" />
          <section>
            <h2 className={cn(cricketSectionTitleClass, "mb-3")}>Partner directory</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {sponsors.map((s, idx) => {
                const hasLink = Boolean(sanitizeSponsorWebsiteUrl(s.websiteUrl));
                const inner = (
                  <>
                    {s.url ? (
                      <img
                        src={s.url}
                        alt={s.name || "Sponsor"}
                        className="h-14 max-w-[120px] object-contain shrink-0"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-lg bg-muted/40 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1 text-left">
                      <p className="font-semibold truncate">{s.name || "Sponsor"}</p>
                      {s.type ? (
                        <p className="text-xs text-muted-foreground mt-0.5 capitalize">
                          {String(s.type).replace(/_/g, " ")}
                        </p>
                      ) : null}
                      {hasLink ? (
                        <p className="text-[11px] text-amber-400/90 mt-1 inline-flex items-center gap-1 font-medium">
                          Visit website
                          <ExternalLink className="h-3 w-3" />
                        </p>
                      ) : null}
                    </div>
                  </>
                );

                return (
                  <li key={`${s.url}-${idx}`}>
                    {hasLink ? (
                      <button
                        type="button"
                        onClick={() => setSelectedSponsor(s)}
                        className={cn(
                          cricketCardClass,
                          "w-full px-4 py-4 flex items-center gap-4 cursor-pointer hover:border-amber-400/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60",
                        )}
                        aria-label={s.name ? `Visit ${s.name} website` : "Visit sponsor website"}
                      >
                        {inner}
                      </button>
                    ) : (
                      <div className={cn(cricketCardClass, "px-4 py-4 flex items-center gap-4")}>
                        {inner}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}

      <SponsorRedirectDialog
        sponsor={selectedSponsor}
        open={Boolean(selectedSponsor)}
        onOpenChange={(open) => {
          if (!open) setSelectedSponsor(null);
        }}
      />
    </CricketFanExperienceShell>
  );
}
