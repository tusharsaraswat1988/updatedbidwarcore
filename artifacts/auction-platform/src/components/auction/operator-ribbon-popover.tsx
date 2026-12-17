import { useEffect, useRef, useState } from "react";
import type { AuctionState } from "@workspace/api-client-react";
import { ChevronDown, ExternalLink, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSetPresentationContext } from "@/hooks/use-presentation-context";
import { useToast } from "@/hooks/use-toast";
import type { SponsorPresentationMode } from "@/lib/presentation-context";

interface OperatorRibbonPopoverProps {
  tournamentId: number;
  revision: number;
  sponsorMode: SponsorPresentationMode | null | undefined;
  disabled?: boolean;
  onApplied: (state: AuctionState) => void;
  onOpenStudio?: () => void;
  compact?: boolean;
}

export function OperatorRibbonPopover({
  tournamentId,
  revision,
  sponsorMode,
  disabled = false,
  onApplied,
  onOpenStudio,
  compact = false,
}: OperatorRibbonPopoverProps) {
  const { toast } = useToast();
  const setPresentationMut = useSetPresentationContext();
  const [bidwarActive, setBidwarActive] = useState(false);
  const bidwarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (bidwarTimerRef.current != null) {
        clearTimeout(bidwarTimerRef.current);
      }
    };
  }, []);

  const isCustomActive =
    sponsorMode === "showcase" ||
    sponsorMode === "parade" ||
    sponsorMode === "team" ||
    sponsorMode === "tournament";

  const triggerLabel =
    sponsorMode === "showcase"
      ? "Ribbon: Sponsor Showcase"
      : sponsorMode === "parade"
        ? "Ribbon: Sponsor Parade"
        : sponsorMode === "team"
          ? "Ribbon: Team"
          : sponsorMode === "tournament"
            ? "Ribbon: Tournament"
            : bidwarActive
              ? "Ribbon: BIDWAR (8s)"
              : "Ribbon: Auto";

  async function triggerBidwarStinger() {
    try {
      const res = await setPresentationMut.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: revision,
          triggerRibbonBrand: true,
        },
      });
      onApplied(res);
      setBidwarActive(true);
      if (bidwarTimerRef.current != null) {
        clearTimeout(bidwarTimerRef.current);
      }
      bidwarTimerRef.current = setTimeout(() => {
        setBidwarActive(false);
        bidwarTimerRef.current = null;
      }, 8000);
      toast({ title: "Ribbon: BIDWAR Branding (8s) active" });
    } catch (err) {
      toast({
        title: "Failed to trigger BIDWAR Branding",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    }
  }

  async function applyMode(mode: SponsorPresentationMode | null, successTitle: string) {
    try {
      const res = await setPresentationMut.mutateAsync({
        tournamentId,
        data: {
          expectedRevision: revision,
          sponsorMode: mode,
        },
      });
      onApplied(res);
      toast({ title: successTitle });
    } catch (err) {
      toast({
        title: "Failed to update Ribbon mode",
        description: err instanceof Error ? err.message : "Try again.",
        variant: "destructive",
      });
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer shadow-xs ${
            compact ? "h-7 px-2" : "h-8 px-2.5"
          } ${
            isCustomActive
              ? "bg-lime-400/20 text-lime-200 border-lime-400/60 hover:bg-lime-400/30"
              : "bg-sky-500/15 text-sky-200 border-sky-400/35 hover:bg-sky-500/25"
          }`}
          title="Control Stage Ribbon & OBS Sponsor Showcase / Parade / Team / Tournament / Auto"
          data-operator-sponsors-trigger=""
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="font-bold uppercase tracking-wide text-[11px] whitespace-nowrap">
            {triggerLabel}
          </span>
          <ChevronDown className="w-3 h-3 opacity-75 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 p-3 bg-[#0c1222] border border-white/15 text-white shadow-2xl z-50 space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
            Ribbon &amp; Broadcast Controls
          </span>
          {isCustomActive ? (
            <span className="inline-flex items-center gap-1 rounded bg-lime-400/20 border border-lime-400/50 px-1.5 py-0.5 text-[9px] font-bold text-lime-200 uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse" />
              {sponsorMode}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded bg-sky-400/15 border border-sky-400/40 px-1.5 py-0.5 text-[9px] font-bold text-sky-200 uppercase">
              Auto Flow
            </span>
          )}
        </div>

        {/* Clubbed Sponsors Group */}
        <div className="rounded-lg border border-sky-400/25 bg-sky-400/5 p-2 space-y-1.5">
          <span className="block text-[9px] font-bold uppercase tracking-wider text-sky-200/80">
            Sponsors
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { mode: "showcase", label: "Showcase", activeClass: "bg-lime-400 text-slate-950 hover:bg-lime-300" },
                { mode: "parade", label: "Parade", activeClass: "bg-sky-400 text-slate-950 hover:bg-sky-300" },
              ] as const
            ).map(({ mode, label, activeClass }) => {
              const isActiveMode = sponsorMode === mode;
              return (
                <Button
                  key={mode}
                  type="button"
                  size="sm"
                  variant={isActiveMode ? "default" : "outline"}
                  className={`h-8 text-xs font-bold ${isActiveMode ? activeClass : ""}`}
                  disabled={disabled || setPresentationMut.isPending}
                  onClick={() => {
                    void applyMode(mode, `Ribbon: Sponsor ${label} active`);
                  }}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        </div>

        {/* Team, Tournament & Auto Flow */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { mode: "team", label: "Team", activeClass: "bg-amber-400 text-slate-950 hover:bg-amber-300" },
              { mode: "tournament", label: "Tournament", activeClass: "bg-violet-400 text-slate-950 hover:bg-violet-300" },
            ] as const
          ).map(({ mode, label, activeClass }) => {
            const isActiveMode = sponsorMode === mode;
            return (
              <Button
                key={mode}
                type="button"
                size="sm"
                variant={isActiveMode ? "default" : "outline"}
                className={`h-8 text-xs font-bold ${isActiveMode ? activeClass : ""}`}
                disabled={disabled || setPresentationMut.isPending}
                onClick={() => {
                  void applyMode(mode, `Ribbon: ${label} active`);
                }}
              >
                {label}
              </Button>
            );
          })}
          <Button
            type="button"
            size="sm"
            variant={!sponsorMode || sponsorMode === "ticker" ? "default" : "outline"}
            className={`h-8 text-xs font-bold ${
              !sponsorMode || sponsorMode === "ticker"
                ? "bg-emerald-400 text-slate-950 hover:bg-emerald-300"
                : ""
            }`}
            disabled={disabled || setPresentationMut.isPending}
            onClick={() => {
              void applyMode(null, "Ribbon: Auto rotation active");
            }}
          >
            Auto
          </Button>
        </div>

        {/* 8-Second BidWar Brand Stinger */}
        <Button
          type="button"
          size="sm"
          variant={bidwarActive ? "default" : "outline"}
          className={`w-full h-8 text-xs font-bold gap-1.5 ${
            bidwarActive
              ? "bg-sky-400 text-slate-950 hover:bg-sky-300"
              : "border-sky-400/45 bg-sky-400/10 text-sky-200 hover:bg-sky-400/20"
          }`}
          disabled={disabled || setPresentationMut.isPending}
          onClick={() => {
            void triggerBidwarStinger();
          }}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          BIDWAR Branding (8s Flash)
        </Button>

        <div className="space-y-1.5 pt-1 border-t border-white/10">
          <div className="flex items-center justify-between">
            <a
              href={`/tournament/${tournamentId}/ribbon-led?mapping=stretch`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-300 hover:text-sky-200 underline"
            >
              Open Ribbon LED (Full Height) <ExternalLink className="w-2.5 h-2.5" />
            </a>
            {onOpenStudio ? (
              <button
                type="button"
                onClick={onOpenStudio}
                className="text-[10px] font-semibold text-white/55 hover:text-white underline"
              >
                Studio OBS Tab ↗
              </button>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-2">
            <a
              href={`/tournament/${tournamentId}/ribbon-led?calibrate=1&mapping=stretch`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-400/20"
            >
              Calibrate LED <ExternalLink className="w-2.5 h-2.5" />
            </a>
            <a
              href={`/tournament/${tournamentId}/ribbon-led`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] text-white/45 hover:text-white/80 underline"
            >
              10:1 Preview
            </a>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
