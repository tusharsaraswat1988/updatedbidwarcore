import { useEffect, useMemo, useRef, useState } from "react";
import {
  getGetTournamentQueryKey,
  useGetTournament,
  type AuctionState,
} from "@workspace/api-client-react";
import { parsePrizePlatePresets, type PrizePlatePreset } from "@workspace/platform-core";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Radio,
  Square,
  Tv2,
  WifiOff,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/hooks/use-toast";
import { useSetPresentationContext } from "@/hooks/use-presentation-context";
import {
  formatPlaybackCountdown,
  isObsSponsorSlotReady,
  useObsSponsorStatus,
} from "@/hooks/use-obs-sponsor-status";
import type { PrizePlate, SponsorPresentationMode } from "@/lib/presentation-context";
import { sendAuctionSponsorCue } from "@/lib/sponsor-media-api";
import { cn } from "@/lib/utils";

type Props = {
  tournamentId: number;
  revision: number;
  prize: PrizePlate | null;
  sponsorMode?: SponsorPresentationMode | null;
  prizePlates?: PrizePlatePreset[];
  disabled?: boolean;
  layout: "bar" | "panel";
  onApplied: (state: AuctionState) => void;
};

function formatLastPlayed(iso: string | null): string {
  if (!iso) return "Never played on OBS";
  try {
    return `Last played at ${new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  } catch {
    return "Previously played on OBS";
  }
}

export function AuctionObsBroadcastTools({
  tournamentId,
  revision,
  prize,
  sponsorMode = null,
  prizePlates,
  disabled = false,
  layout,
  onApplied,
}: Props) {
  const { toast } = useToast();
  const setPresentation = useSetPresentationContext();
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const hydratedPrizeRef = useRef(false);
  const panel = layout === "panel";
  const livePrize = Boolean(prize?.line1 && prize?.line2);

  const { data: tournament } = useGetTournament(tournamentId, {
    query: {
      queryKey: getGetTournamentQueryKey(tournamentId),
      enabled: tournamentId > 0 && prizePlates === undefined,
    },
  });

  const presets = useMemo(() => {
    if (prizePlates !== undefined) return prizePlates;
    const raw = (tournament as { prizePlates?: unknown; prizePlatesJson?: unknown } | undefined)?.prizePlates
      ?? (tournament as { prizePlatesJson?: unknown } | undefined)?.prizePlatesJson;
    return parsePrizePlatePresets(raw);
  }, [prizePlates, tournament]);

  const {
    filledSlots: filled,
    obs,
    playbackView,
    wakeObs,
    refetchReadiness,
  } = useObsSponsorStatus(tournamentId, { wakeObsWhenIdle: true });

  // Hydrate inputs once on initial load if a prize plate is already live
  useEffect(() => {
    if (hydratedPrizeRef.current) return;
    if (prize?.line1 && prize?.line2 && !line1 && !line2) {
      setLine1(prize.line1);
      setLine2(prize.line2);
      hydratedPrizeRef.current = true;
    }
  }, [line1, line2, prize?.line1, prize?.line2]);

  const slot = filled.find((item) => item.slotNumber === selected) ?? filled[0] ?? null;
  const ready = slot ? isObsSponsorSlotReady(obs, slot) : false;
  const playing = playbackView.phase === "playing";
  const obsOnline = playbackView.obsOnline;

  useEffect(() => {
    if (!slot) return;
    if (selected !== slot.slotNumber) setSelected(slot.slotNumber);
  }, [selected, slot]);

  async function pushPrizeText(rawLine1: string, rawLine2: string) {
    const nextLine1 = rawLine1.trim();
    const nextLine2 = rawLine2.trim();
    if (!nextLine1 || nextLine1.length > 100 || !nextLine2 || nextLine2.length > 180) {
      toast({
        title: "Two lines required",
        description: "Line 1 can be 100 characters. Line 2 can be 180.",
        variant: "destructive",
      });
      return;
    }
    try {
      const result = await setPresentation.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: revision,
          prize: { line1: nextLine1, line2: nextLine2 },
        },
      });
      onApplied(result);
      setLine1(nextLine1);
      setLine2(nextLine2);
      setPresetsOpen(false);
      toast({
        title: obsOnline ? "Prize is live on OBS" : "Prize saved (OBS offline)",
        description: obsOnline
          ? nextLine1
          : `${nextLine1} — Open/refresh OBS source to display it.`,
      });
    } catch (err: unknown) {
      toast({
        title: "Prize did not reach OBS",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    }
  }

  async function pushPrize() {
    await pushPrizeText(line1, line2);
  }

  async function closePrize() {
    try {
      const result = await setPresentation.mutateAsync({
        tournamentId,
        data: { expectedRevision: revision, prize: null },
      });
      onApplied(result);
      toast({ title: "Prize plate closed" });
    } catch (err: unknown) {
      toast({
        title: "Prize plate stayed up",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    }
  }

  async function pushSponsorMode(nextMode: SponsorPresentationMode) {
    try {
      const result = await setPresentation.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: revision,
          sponsorMode: nextMode === "ticker" ? null : nextMode,
        },
      });
      onApplied(result);
      toast({
        title:
          nextMode === "ticker"
            ? "Ribbon: Auto rotation active"
            : nextMode === "team"
              ? "Ribbon: Team showcase active"
              : nextMode === "tournament"
                ? "Ribbon: Tournament branding active"
                : `Sponsor ${nextMode === "showcase" ? "Showcase" : "Parade"} live`,
        description:
          nextMode === "ticker"
            ? "Regular Ribbon auto flow and bottom sponsor ticker restored."
            : nextMode === "team"
              ? "Stage Ribbon LED is showcasing teams."
              : nextMode === "tournament"
                ? "Stage Ribbon LED is showing tournament branding."
                : "Ticker temporarily hidden while presentation runs.",
      });
    } catch (err: unknown) {
      toast({
        title: "Sponsor mode did not reach OBS",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    }
  }

  async function pushAd() {
    if (!slot?.id || !ready) return;
    setBusy(true);
    try {
      const token = await wakeObs();
      await sendAuctionSponsorCue(tournamentId, {
        action: "play",
        slotId: slot.id,
        slotNumber: slot.slotNumber,
        version: slot.version,
      }, { obs: token });
      toast({
        title: "Sponsor cue sent to OBS",
        description: slot.assetType === "image"
          ? "The graphic holds on OBS, then returns to live."
          : "The video plays once on OBS, then returns to live.",
      });
      refetchReadiness();
    } catch (err: unknown) {
      toast({
        title: "Sponsor did not play",
        description: err instanceof Error ? err.message : "Refresh the OBS browser source, then push again.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  async function cancelAd() {
    setBusy(true);
    try {
      await sendAuctionSponsorCue(tournamentId, {
        action: "stop",
        slotId: slot?.id ?? 0,
        slotNumber: slot?.slotNumber ?? 1,
        version: slot?.version ?? 0,
      });
      toast({ title: "Stopped sponsor ad — back to live" });
      refetchReadiness();
    } catch (err: unknown) {
      toast({
        title: "Could not cancel the sponsor",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  const fieldClass = "h-7 rounded border border-white/15 bg-black/30 px-2 text-[11px] text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400/60";

  const prizeStatusBadge = livePrize ? (
    !obsOnline ? (
      <span
        className="inline-flex items-center gap-1 rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[9px] font-bold text-rose-200"
        title={`Prize is active ("${prize?.line1}"), but OBS browser source has no recent heartbeat.`}
      >
        <WifiOff className="w-2.5 h-2.5 shrink-0" />
        OBS Offline
      </span>
    ) : playing ? (
      <span
        className="inline-flex items-center gap-1 rounded bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-bold text-amber-200"
        title={`Prize "${prize?.line1}" is active beneath the full-screen sponsor ad.`}
      >
        <Tv2 className="w-2.5 h-2.5 shrink-0" />
        Under Ad
      </span>
    ) : (
      <span
        className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300"
        title={`Visible on OBS: ${prize?.line1} — ${prize?.line2}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
        On OBS
      </span>
    )
  ) : !obsOnline ? (
    <span
      className="inline-flex items-center gap-1 text-[9px] font-medium text-white/40"
      title="OBS browser source is currently offline"
    >
      <WifiOff className="w-2.5 h-2.5 shrink-0" />
      {panel ? "OBS Offline" : null}
    </span>
  ) : null;

  const sponsorStatusNode = (() => {
    if (playbackView.phase === "playing") {
      const countdown = playbackView.remainingSec !== null
        ? ` ${formatPlaybackCountdown(playbackView.remainingSec)}`
        : "";
      return (
        <span
          className="inline-flex items-center gap-1 rounded bg-rose-500/25 border border-rose-500/50 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 tabular-nums shrink-0"
          title={`Playing on OBS: ${playbackView.slotTitle ?? "Sponsor Ad"}`}
        >
          <Radio className="w-2.5 h-2.5 text-rose-400 animate-pulse shrink-0" />
          On Air{countdown}
        </span>
      );
    }
    if (playbackView.phase === "ended") {
      return (
        <span
          className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0"
          title={`Completed on OBS: ${playbackView.slotTitle ?? "Sponsor Ad"}`}
        >
          <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
          {panel && playbackView.slotTitle ? `Done · ${playbackView.slotTitle}` : "Done"}
        </span>
      );
    }
    if (playbackView.phase === "stopped") {
      return (
        <span
          className="inline-flex items-center gap-1 rounded bg-white/10 border border-white/20 px-1.5 py-0.5 text-[10px] font-semibold text-white/75 shrink-0"
          title="Stopped manually — back to live screen"
        >
          <Square className="w-2 h-2 fill-current shrink-0" />
          Stopped
        </span>
      );
    }
    if (playbackView.phase === "error") {
      return (
        <span
          className="inline-flex items-center gap-1 rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 shrink-0"
          title={playbackView.error ?? "OBS playback error"}
        >
          <AlertCircle className="w-2.5 h-2.5 shrink-0" />
          Error
        </span>
      );
    }
    if (!slot) return null;
    if (!obsOnline) {
      return (
        <span
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-white/45 shrink-0"
          title="Open or refresh the OBS browser source to connect"
        >
          <WifiOff className="w-2.5 h-2.5 shrink-0" />
          OBS Off
        </span>
      );
    }
    return (
      <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold shrink-0", ready ? "text-emerald-300" : "text-amber-300/80")}>
        {ready ? <CheckCircle2 className="w-2.5 h-2.5 shrink-0" /> : <AlertCircle className="w-2.5 h-2.5 shrink-0" />}
        {ready ? "Ready" : "Preparing"}
      </span>
    );
  })();

  return (
    <div className={cn(
      "flex gap-2",
      panel ? "flex-col" : "flex-wrap items-center",
    )}>
      {/* ── IPL OBS V2 SPONSOR PRESENTATION CONTROLS ── */}
      <div
        className={cn(
          "flex gap-1.5 rounded-lg border border-sky-400/30 bg-sky-400/5",
          panel ? "flex-col p-2.5 gap-2" : "items-center px-1.5 py-1 flex-shrink-0",
        )}
        data-sponsor-presentation-controls=""
      >
        <div className={cn("flex items-center gap-1.5", panel ? "justify-between" : "")}>
          <span className="text-[9px] font-bold uppercase tracking-wider text-sky-200/90 whitespace-nowrap">
            {panel ? "Ribbon & Sponsor Controls" : "Ribbon"}
          </span>
          {sponsorMode === "showcase" ||
          sponsorMode === "parade" ||
          sponsorMode === "team" ||
          sponsorMode === "tournament" ? (
            <span className="inline-flex items-center gap-1 rounded bg-lime-400/20 border border-lime-400/50 px-1.5 py-0.5 text-[9px] font-bold text-lime-200 uppercase whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse shrink-0" />
              {panel ? `${sponsorMode} ON AIR` : sponsorMode}
            </span>
          ) : panel ? (
            <span className="text-[9px] font-semibold uppercase text-emerald-300/80">
              Auto Active
            </span>
          ) : null}
        </div>
        <div className={cn(panel ? "space-y-1.5" : "flex items-center gap-1")}>
          <div className={cn("flex items-center gap-1", panel ? "rounded-md border border-sky-400/25 bg-sky-400/5 p-1" : "")}>
            <span className="text-[8px] font-bold uppercase tracking-wider text-sky-300/80 px-1 shrink-0">
              Sponsors
            </span>
            <Button
              type="button"
              size="sm"
              variant={sponsorMode === "showcase" ? "default" : "outline"}
              className={cn(
                "h-7 px-2 text-[10px] font-bold flex-1",
                sponsorMode === "showcase" && "bg-lime-400 text-slate-950 hover:bg-lime-300",
              )}
              disabled={disabled || setPresentation.isPending}
              onClick={() => { void pushSponsorMode("showcase"); }}
            >
              Showcase
            </Button>
            <Button
              type="button"
              size="sm"
              variant={sponsorMode === "parade" ? "default" : "outline"}
              className={cn(
                "h-7 px-2 text-[10px] font-bold flex-1",
                sponsorMode === "parade" && "bg-sky-400 text-slate-950 hover:bg-sky-300",
              )}
              disabled={disabled || setPresentation.isPending}
              onClick={() => { void pushSponsorMode("parade"); }}
            >
              Parade
            </Button>
          </div>
          <div className={cn(panel ? "grid grid-cols-3 gap-1.5" : "flex items-center gap-1")}>
            <Button
              type="button"
              size="sm"
              variant={sponsorMode === "team" ? "default" : "outline"}
              className={cn(
                "h-7 px-2 text-[10px] font-bold",
                sponsorMode === "team" && "bg-amber-400 text-slate-950 hover:bg-amber-300",
              )}
              disabled={disabled || setPresentation.isPending}
              onClick={() => { void pushSponsorMode("team"); }}
            >
              Team
            </Button>
            <Button
              type="button"
              size="sm"
              variant={sponsorMode === "tournament" ? "default" : "outline"}
              className={cn(
                "h-7 px-2 text-[10px] font-bold",
                sponsorMode === "tournament" && "bg-violet-400 text-slate-950 hover:bg-violet-300",
              )}
              disabled={disabled || setPresentation.isPending}
              onClick={() => { void pushSponsorMode("tournament"); }}
            >
              Tournament
            </Button>
            <Button
              type="button"
              size="sm"
              variant={!sponsorMode || sponsorMode === "ticker" ? "default" : "outline"}
              className={cn(
                "h-7 px-2 text-[10px] font-bold",
                (!sponsorMode || sponsorMode === "ticker") &&
                  "bg-emerald-400 text-slate-950 hover:bg-emerald-300",
              )}
              disabled={disabled || setPresentation.isPending}
              onClick={() => { void pushSponsorMode("ticker"); }}
            >
              Auto
            </Button>
          </div>
        </div>
      </div>

      {/* ── PRIZE PLATE CONTROLS ── */}
      <div className={cn(
        "flex gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/5",
        panel ? "flex-col p-2.5" : "items-center px-1.5 py-1",
      )}>
        <div className={cn("flex items-center gap-1.5", panel ? "justify-between" : "")}>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-amber-200/85">
              Prize
            </span>
            {prizeStatusBadge}
          </div>

          {!panel && presets.length > 0 && (
            <Popover open={presetsOpen} onOpenChange={setPresetsOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  disabled={disabled || setPresentation.isPending}
                  className="inline-flex items-center gap-1 h-6 px-1.5 rounded border border-amber-400/35 bg-amber-400/15 text-[10px] font-bold text-amber-200 hover:bg-amber-400/25 disabled:opacity-40 transition-colors"
                  title="Push a pre-defined prize plate immediately"
                >
                  <Zap className="w-2.5 h-2.5 text-amber-300" />
                  <span>Presets</span>
                  <ChevronDown className="w-2.5 h-2.5 opacity-75" />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-72 p-1.5 bg-[#0c1222] border border-white/15 text-white shadow-2xl z-50"
              >
                <div className="flex items-center justify-between px-2 py-1 border-b border-white/10 mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    1-Click Push to OBS
                  </span>
                  <a
                    href={`/tournament/${tournamentId}/settings?tab=sponsors`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] text-white/55 hover:text-white underline"
                  >
                    Manage ↗
                  </a>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-1">
                  {presets.map((preset) => {
                    const isActive = prize?.line1 === preset.line1 && prize?.line2 === preset.line2;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={disabled || setPresentation.isPending}
                        onClick={() => { void pushPrizeText(preset.line1, preset.line2); }}
                        className={cn(
                          "w-full text-left px-2 py-1.5 rounded-md border transition-colors flex items-center justify-between gap-2",
                          isActive
                            ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-100"
                            : "border-white/10 bg-white/[0.03] hover:bg-amber-400/15 hover:border-amber-400/40 text-white",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold truncate">
                            {preset.label || preset.line1}
                          </p>
                          <p className="text-[10px] text-white/55 truncate">
                            {preset.label ? `${preset.line1} · ${preset.line2}` : preset.line2}
                          </p>
                        </div>
                        <span className={cn(
                          "text-[9px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0",
                          isActive ? "bg-emerald-500/30 text-emerald-200" : "bg-amber-400/20 text-amber-200",
                        )}>
                          {isActive ? "Live" : "Push"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </div>

        {/* Active Prize preview in panel mode so operators always see what is currently on OBS */}
        {panel && livePrize && prize && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1.5">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-emerald-200 truncate">{prize.line1}</p>
              <p className="text-[10px] text-emerald-100/75 truncate">{prize.line2}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-6 px-2 text-[10px] border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/20 shrink-0"
              disabled={disabled || setPresentation.isPending}
              onClick={() => { void closePrize(); }}
            >
              Close
            </Button>
          </div>
        )}

        {/* 1-Click Preset Chips in panel mode */}
        {panel && presets.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-white/50">
              <span className="font-semibold uppercase tracking-wider">Quick Push Presets</span>
              <a
                href={`/tournament/${tournamentId}/settings?tab=sponsors`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white underline"
              >
                Edit ↗
              </a>
            </div>
            <div className="flex flex-wrap gap-1">
              {presets.map((preset) => {
                const isActive = prize?.line1 === preset.line1 && prize?.line2 === preset.line2;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled || setPresentation.isPending}
                    onClick={() => { void pushPrizeText(preset.line1, preset.line2); }}
                    title={`Push immediately: ${preset.line1} — ${preset.line2}`}
                    className={cn(
                      "inline-flex items-center gap-1 h-6 max-w-full px-2 rounded-md border text-[10px] font-bold transition-colors disabled:opacity-40",
                      isActive
                        ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                        : "border-amber-400/30 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20",
                    )}
                  >
                    <Zap className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate max-w-[140px]">{preset.label || preset.line1}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className={cn("flex gap-1.5", panel ? "flex-col" : "items-center")}>
          <input
            value={line1}
            onChange={(event) => setLine1(event.target.value)}
            maxLength={100}
            placeholder="Line 1 (e.g. MAN OF THE MATCH)"
            aria-label="Prize line 1"
            disabled={disabled}
            className={cn(fieldClass, panel ? "w-full" : "w-32")}
          />
          <input
            value={line2}
            onChange={(event) => setLine2(event.target.value)}
            maxLength={180}
            placeholder="Line 2 (e.g. Sponsored by ...)"
            aria-label="Prize line 2"
            disabled={disabled}
            className={cn(fieldClass, panel ? "w-full" : "w-40")}
          />
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className={cn("h-7 px-2.5 text-[11px] font-bold", panel && "flex-1")}
              disabled={disabled || setPresentation.isPending}
              onClick={() => { void pushPrize(); }}
            >
              Push
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-[11px]"
              disabled={disabled || !livePrize || setPresentation.isPending}
              onClick={() => { void closePrize(); }}
            >
              Close
            </Button>
          </div>
        </div>

        {panel && presets.length === 0 && (
          <a
            href={`/tournament/${tournamentId}/settings?tab=sponsors`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-white/45 hover:text-amber-300 transition-colors"
          >
            + Pre-define prize presets in Settings → Sponsors ↗
          </a>
        )}
      </div>

      {/* ── SPONSOR AD CONTROLS ── */}
      <div className={cn(
        "flex gap-1.5 rounded-lg border border-red-500/25 bg-red-500/5",
        panel ? "flex-col p-2.5" : "items-center px-1.5 py-1",
      )}>
        <div className={cn("flex items-center gap-1.5", panel ? "justify-between" : "")}>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-red-200/85">
              Sponsor
            </span>
            {slot && (
              <span
                className="inline-flex items-center rounded bg-white/10 border border-white/15 px-1.5 py-0.5 text-[9px] font-mono font-bold text-white/85 tabular-nums"
                title={`Confirmed OBS plays: ${slot.playCount}. ${formatLastPlayed(slot.lastPlayedAt)}`}
              >
                {slot.playCount}×
              </span>
            )}
          </div>
          {panel && sponsorStatusNode}
        </div>

        {/* Live playback banner + progress bar in panel mode */}
        {panel && playbackView.phase === "playing" && (
          <div className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1.5 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-rose-200 truncate">
                Playing: {playbackView.slotTitle ?? "Sponsor Ad"}
              </span>
              {playbackView.remainingSec !== null && (
                <span className="font-mono font-bold text-rose-100 tabular-nums shrink-0">
                  {formatPlaybackCountdown(playbackView.remainingSec)} left
                </span>
              )}
            </div>
            {playbackView.progressPct !== null && (
              <div className="h-1 w-full rounded-full bg-black/40 overflow-hidden">
                <div
                  className="h-full bg-rose-400 transition-all duration-500"
                  style={{ width: `${playbackView.progressPct}%` }}
                />
              </div>
            )}
          </div>
        )}

        <div className={cn("flex gap-1.5", panel ? "flex-col" : "items-center")}>
          <select
            aria-label="Sponsor ad"
            value={slot ? String(slot.slotNumber) : ""}
            disabled={disabled || filled.length === 0}
            onChange={(event) => setSelected(Number(event.target.value))}
            className={cn(fieldClass, panel ? "w-full" : "max-w-[12.5rem]")}
          >
            {filled.length === 0 ? <option value="">No ads configured</option> : null}
            {filled.map((item) => (
              <option key={item.slotNumber} value={item.slotNumber}>
                {item.title || `Ad ${item.slotNumber}`}
                {item.assetType === "image" ? " · Photo" : item.assetType === "video" ? " · Video" : ""}
                {` (${item.playCount}×)`}
              </option>
            ))}
          </select>

          {!panel && sponsorStatusNode}

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className={cn("h-7 px-2.5 text-[11px] font-bold", panel && "flex-1")}
              disabled={disabled || busy || !ready}
              onClick={() => { void pushAd(); }}
            >
              Push
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn(
                "h-7 px-2.5 text-[11px]",
                playing && "border-rose-400/50 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30 font-bold",
              )}
              disabled={disabled || busy}
              onClick={() => { void cancelAd(); }}
            >
              {playing ? "Stop" : "Cancel"}
            </Button>
          </div>
        </div>

        {filled.length === 0 ? (
          <a
            href={`/tournament/${tournamentId}/settings?tab=sponsors`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-7 items-center gap-1 rounded border border-white/15 px-2 text-[10px] font-medium text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            title="Configure sponsor videos in Tournament Settings"
          >
            Setup in Settings ↗
          </a>
        ) : null}
      </div>
    </div>
  );
}
