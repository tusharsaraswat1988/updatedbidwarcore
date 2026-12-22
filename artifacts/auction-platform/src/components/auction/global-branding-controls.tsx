import { useEffect, useMemo, useState } from "react";
import type { AuctionState } from "@workspace/api-client-react";
import { Award, ChevronDown, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSetPresentationContext } from "@/hooks/use-presentation-context";
import { useToast } from "@/hooks/use-toast";
import type { GlobalBrandingPayload } from "@/lib/presentation-context";
import {
  getSponsorsByPriority,
  resolveSponsorPriorityType,
  type SponsorLogo,
} from "@/lib/sponsor-logo";
import { cn } from "@/lib/utils";

type GlobalBrandingControlsProps = {
  tournamentId: number;
  revision: number;
  globalBranding: GlobalBrandingPayload | null;
  sponsorLogos: SponsorLogo[];
  disabled?: boolean;
  layout?: "panel" | "popover";
  onApplied: (state: AuctionState) => void;
  onConflictRefresh?: () => void;
};

export function GlobalBrandingControls({
  tournamentId,
  revision,
  globalBranding,
  sponsorLogos,
  disabled = false,
  layout = "panel",
  onApplied,
  onConflictRefresh,
}: GlobalBrandingControlsProps) {
  const { toast } = useToast();
  const setPresentation = useSetPresentationContext();
  const orderedSponsors = useMemo(
    () => getSponsorsByPriority(sponsorLogos).filter((s) => Boolean(s.url?.trim() || s.name?.trim())),
    [sponsorLogos],
  );

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [sponsorHeading, setSponsorHeading] = useState("");
  const [sponsorDetails, setSponsorDetails] = useState("");
  const [bidwarHeading, setBidwarHeading] = useState("");
  const [bidwarInfo, setBidwarInfo] = useState("");

  const activeSponsor = orderedSponsors[selectedIdx] ?? orderedSponsors[0] ?? null;
  const activeSponsorKey = activeSponsor
    ? `${selectedIdx}:${activeSponsor.id ?? ""}:${activeSponsor.url ?? ""}:${activeSponsor.name ?? ""}:${activeSponsor.heading ?? ""}:${activeSponsor.details ?? ""}`
    : "none";

  useEffect(() => {
    if (!activeSponsor) {
      setSponsorHeading("");
      setSponsorDetails("");
      return;
    }
    setSponsorHeading(activeSponsor.heading ?? "");
    setSponsorDetails(activeSponsor.details ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when selected sponsor identity/defaults change, not on parent array re-creation
  }, [activeSponsorKey]);

  async function pushGlobalSponsor() {
    if (!activeSponsor) {
      toast({
        title: "No sponsor configured",
        description: "Add sponsors in Tournament Settings → Sponsors first.",
        variant: "destructive",
      });
      return;
    }
    try {
      const result = await setPresentation.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: revision,
          globalBranding: {
            kind: "sponsor",
            sponsorId: activeSponsor.id ?? null,
            sponsorIndex: selectedIdx,
            name: activeSponsor.name?.trim() || "Official Sponsor",
            logoUrl: activeSponsor.url?.trim() || "",
            tier: resolveSponsorPriorityType(activeSponsor),
            heading: sponsorHeading.trim() || null,
            details: sponsorDetails.trim() || null,
          },
        },
      });
      onApplied(result);
      toast({
        title: globalBranding
          ? `Global Branding replaced: ${activeSponsor.name || "Sponsor"}`
          : `Global Sponsor live on all 4 screens`,
      });
    } catch (err) {
      onConflictRefresh?.();
      toast({
        title: "Could not trigger Global Sponsor",
        description: err instanceof Error ? err.message : "Broadcast changed. Try again.",
        variant: "destructive",
      });
    }
  }

  async function pushGlobalBidwar() {
    try {
      const result = await setPresentation.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: revision,
          globalBranding: {
            kind: "bidwar",
            heading: bidwarHeading.trim() || null,
            info: bidwarInfo.trim() || null,
          },
        },
      });
      onApplied(result);
      toast({
        title: globalBranding
          ? "Global Branding replaced: BidWar"
          : "Global BidWar Branding live on all 4 screens",
      });
    } catch (err) {
      onConflictRefresh?.();
      toast({
        title: "Could not trigger Global BidWar Branding",
        description: err instanceof Error ? err.message : "Broadcast changed. Try again.",
        variant: "destructive",
      });
    }
  }

  async function clearGlobalBranding() {
    try {
      const result = await setPresentation.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: revision,
          globalBranding: null,
        },
      });
      onApplied(result);
      toast({ title: "Global Branding cleared across all 4 screens" });
    } catch (err) {
      onConflictRefresh?.();
      toast({
        title: "Could not clear Global Branding",
        description: err instanceof Error ? err.message : "Broadcast changed. Try again.",
        variant: "destructive",
      });
    }
  }

  const activeBadgeLabel =
    globalBranding?.kind === "sponsor"
      ? `ON AIR: ${globalBranding.name || "Sponsor"}`
      : globalBranding?.kind === "bidwar"
        ? "ON AIR: BIDWAR"
        : null;

  const body = (
    <div className="space-y-2.5" data-global-branding-controls="">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
          <Sparkles className="w-3 h-3" />
          4-Screen Global Branding
        </span>
        {activeBadgeLabel ? (
          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-400/50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200 uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {activeBadgeLabel}
          </span>
        ) : (
          <span className="text-[9px] font-semibold uppercase text-white/45">Inactive</span>
        )}
      </div>

      {/* Global Sponsor Trigger */}
      <div className="rounded-lg border border-white/10 bg-black/25 p-2 space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-wider text-white/60 block">
          Global Sponsor Takeover
        </label>
        {orderedSponsors.length > 0 ? (
          <>
            <select
              disabled={disabled || setPresentation.isPending}
              value={selectedIdx}
              onChange={(e) => setSelectedIdx(Number(e.target.value))}
              className="w-full h-7 rounded border border-white/15 bg-slate-900 px-2 text-[11px] text-white focus:outline-none focus:border-amber-400"
            >
              {orderedSponsors.map((s, idx) => (
                <option key={s.id || `${s.name}-${idx}`} value={idx}>
                  {s.name || `Sponsor ${idx + 1}`} ({resolveSponsorPriorityType(s)})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input
                type="text"
                maxLength={140}
                disabled={disabled || setPresentation.isPending}
                value={sponsorHeading}
                onChange={(e) => setSponsorHeading(e.target.value)}
                placeholder="Heading override (optional)"
                className="h-7 rounded border border-white/15 bg-black/30 px-2 text-[11px] text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400/60"
              />
              <input
                type="text"
                maxLength={280}
                disabled={disabled || setPresentation.isPending}
                value={sponsorDetails}
                onChange={(e) => setSponsorDetails(e.target.value)}
                placeholder="Details override (optional)"
                className="h-7 rounded border border-white/15 bg-black/30 px-2 text-[11px] text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400/60"
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={disabled || setPresentation.isPending}
              onClick={() => {
                void pushGlobalSponsor();
              }}
              className="w-full h-7 text-[11px] font-bold bg-amber-400 text-slate-950 hover:bg-amber-300"
            >
              {globalBranding ? "Replace with Sponsor" : "Push Global Sponsor"}
            </Button>
          </>
        ) : (
          <p className="text-[11px] text-white/45">
            No sponsors configured in Settings yet.
          </p>
        )}
      </div>

      {/* Global BidWar Branding Trigger */}
      <div className="rounded-lg border border-white/10 bg-black/25 p-2 space-y-1.5">
        <label className="text-[10px] font-bold uppercase tracking-wider text-white/60 block">
          Global BidWar Branding
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <input
            type="text"
            maxLength={140}
            disabled={disabled || setPresentation.isPending}
            value={bidwarHeading}
            onChange={(e) => setBidwarHeading(e.target.value)}
            placeholder="BIDWAR LIVE (optional)"
            className="h-7 rounded border border-white/15 bg-black/30 px-2 text-[11px] text-white placeholder:text-white/35 focus:outline-none focus:border-sky-400/60"
          />
          <input
            type="text"
            maxLength={280}
            disabled={disabled || setPresentation.isPending}
            value={bidwarInfo}
            onChange={(e) => setBidwarInfo(e.target.value)}
            placeholder="Info / tagline (optional)"
            className="h-7 rounded border border-white/15 bg-black/30 px-2 text-[11px] text-white placeholder:text-white/35 focus:outline-none focus:border-sky-400/60"
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || setPresentation.isPending}
          onClick={() => {
            void pushGlobalBidwar();
          }}
          className="w-full h-7 text-[11px] font-bold border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
        >
          {globalBranding ? "Replace with BidWar Branding" : "Push BidWar Branding"}
        </Button>
      </div>

      {globalBranding ? (
        <Button
          type="button"
          size="sm"
          variant="destructive"
          disabled={disabled || setPresentation.isPending}
          onClick={() => {
            void clearGlobalBranding();
          }}
          className="w-full h-7 text-[11px] font-bold"
          data-global-branding-clear=""
        >
          <X className="w-3.5 h-3.5 mr-1" />
          Clear Global Branding
        </Button>
      ) : null}
    </div>
  );

  if (layout === "popover") {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-xs font-bold border transition-all cursor-pointer shrink-0",
              globalBranding
                ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/60 hover:bg-emerald-500/30"
                : "bg-amber-500/15 text-amber-200 border-amber-400/35 hover:bg-amber-500/25",
            )}
            data-global-branding-trigger=""
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span className="uppercase tracking-wide text-[11px] whitespace-nowrap">
              {globalBranding
                ? globalBranding.kind === "sponsor"
                  ? `Global: ${globalBranding.name || "Sponsor"}`
                  : "Global: BIDWAR"
                : "Global Branding"}
            </span>
            <ChevronDown className="w-3 h-3 opacity-75 shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-80 p-3 bg-[#0c1222] border border-white/15 text-white shadow-2xl z-50"
        >
          {body}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
      {body}
    </div>
  );
}
