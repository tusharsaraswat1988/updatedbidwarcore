import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Download, Instagram, Loader2, Share2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useBranding } from "@/hooks/use-branding";
import { getBrandWordmarkSrc } from "@/lib/brand-assets";
import { loadFanDisplayFonts } from "@/lib/load-display-fonts";
import { formatPlayerDisplayName } from "@/lib/display-names";
import type { AuctionUnit } from "@/lib/format";
import {
  buildPlayerCardFilename,
  captureCollectorCardToBlob,
  COLLECTOR_CARD_HEIGHT,
  COLLECTOR_CARD_WIDTH,
  PlayerCollectorCard4x5,
  triggerBlobDownload,
  type PlayerCardPlayer,
  type PlayerCardTeamInfo,
  type PlayerCardTournamentInfo,
} from "@/components/fan/player-collector-card";

export function supportsNativeFileShare(): boolean {
  if (typeof navigator === "undefined" || typeof File === "undefined") return false;
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
    return false;
  }
  try {
    const probe = new File([new Uint8Array([0])], "card.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function supportsClipboardImageCopy(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.write === "function" &&
    typeof ClipboardItem !== "undefined"
  );
}

export interface PlayerCardPreviewModalProps {
  open: boolean;
  onClose: () => void;
  player: PlayerCardPlayer | null;
  team: PlayerCardTeamInfo | null;
  tournament: PlayerCardTournamentInfo;
  auctionUnit: AuctionUnit;
  topSoldRank?: number | null;
}

function computePreviewScale(measuredWidth?: number | null): number {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 900;
  const maxWidth =
    measuredWidth && measuredWidth > 120
      ? measuredWidth
      : Math.max(240, Math.min(460, vw - 44));
  const chromeReserve = vh < 640 ? 175 : 210;
  const availHeight = Math.max(300, vh - chromeReserve);
  const scaleW = maxWidth / COLLECTOR_CARD_WIDTH;
  const scaleH = availHeight / COLLECTOR_CARD_HEIGHT;
  return Math.max(0.42, Math.min(1, scaleW, scaleH));
}

export function PlayerCardPreviewModal({
  open,
  onClose,
  player,
  team,
  tournament,
  auctionUnit,
  topSoldRank = null,
}: PlayerCardPreviewModalProps) {
  const { logos } = useBranding();
  const bidwarLogoUrl = getBrandWordmarkSrc(logos, ["mainReverse", "main"]) || null;

  const captureRef = useRef<HTMLDivElement | null>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);

  const [previewScale, setPreviewScale] = useState(() => computePreviewScale(null));
  const [preparedBlob, setPreparedBlob] = useState<Blob | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const nativeFileShareSupported = supportsNativeFileShare();
  const clipboardCopySupported = supportsClipboardImageCopy();

  // Fit 4:5 card cleanly on initial portal mount AND resize (mobile + desktop)
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      setPreviewScale(computePreviewScale(stageEl?.clientWidth));
    };
    measure();
    const raf = window.requestAnimationFrame(measure);
    const settleTimer = window.setTimeout(measure, 120);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && stageEl) ro.observe(stageEl);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open, stageEl]);

  // Reset cached blob when switching player and warm-cache PNG for synchronous mobile Web Share activation
  useEffect(() => {
    if (!open || !player) {
      setPreparedBlob(null);
      setStatusNote(null);
      setCopiedImage(false);
      return;
    }
    loadFanDisplayFonts();
    let cancelled = false;
    setPreparedBlob(null);
    setStatusNote(null);
    setCopiedImage(false);

    const timer = window.setTimeout(async () => {
      try {
        const el = captureRef.current;
        if (!el || cancelled) return;
        const blob = await captureCollectorCardToBlob(el);
        if (!cancelled) setPreparedBlob(blob);
      } catch {
        // Fallback: captured on button tap
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, player?.id, player?.status, player?.teamId, player?.soldPrice, player?.retainedPrice]);

  const getOrCaptureBlob = useCallback(async (): Promise<Blob | null> => {
    if (preparedBlob) return preparedBlob;
    const el = captureRef.current;
    if (!el) return null;
    const blob = await captureCollectorCardToBlob(el);
    setPreparedBlob(blob);
    return blob;
  }, [preparedBlob]);

  const handleDownload = useCallback(async () => {
    if (!player || isDownloading) return;
    setIsDownloading(true);
    setStatusNote(null);
    try {
      const blob = await getOrCaptureBlob();
      if (!blob) throw new Error("Unable to generate card");
      triggerBlobDownload(blob, buildPlayerCardFilename(player.name, tournament.tournamentName));
      setStatusNote("Downloaded 1080 × 1350 PNG (4:5).");
    } catch {
      setStatusNote("Could not export PNG. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  }, [player, tournament.tournamentName, getOrCaptureBlob, isDownloading]);

  const handleCopyImage = useCallback(async () => {
    if (!player || !clipboardCopySupported) return;
    setStatusNote(null);
    try {
      const blob = await getOrCaptureBlob();
      if (!blob) throw new Error("Unable to generate card");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopiedImage(true);
      setStatusNote("Card image copied to clipboard.");
      window.setTimeout(() => setCopiedImage(false), 2500);
    } catch {
      setStatusNote("Clipboard image copy blocked by browser — use Download PNG.");
    }
  }, [player, clipboardCopySupported, getOrCaptureBlob]);

  const handleStoryShare = useCallback(async () => {
    if (!player || isSharing) return;
    setIsSharing(true);
    setStatusNote(null);
    const filename = buildPlayerCardFilename(player.name, tournament.tournamentName);
    const displayName = formatPlayerDisplayName(player.name);

    try {
      if (nativeFileShareSupported) {
        let blob = preparedBlob;
        const hadCachedBlob = Boolean(blob);
        if (!blob) {
          blob = await getOrCaptureBlob();
        }
        if (blob) {
          const file = new File([blob], filename, { type: "image/png" });
          try {
            await navigator.share({
              files: [file],
              title: `${displayName} — ${tournament.tournamentName}`,
            });
            return;
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") {
              return;
            }
            if (!hadCachedBlob && err instanceof DOMException && err.name === "NotAllowedError") {
              setStatusNote("Card is ready — tap Share to Story once more.");
              return;
            }
          }
        }
      }

      // Unsupported desktop/browser fallback: never fake Story success; download clean 1080x1350 PNG
      const fallbackBlob = await getOrCaptureBlob();
      if (!fallbackBlob) throw new Error("Unable to generate card");
      triggerBlobDownload(fallbackBlob, filename);
      if (clipboardCopySupported) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": fallbackBlob })]);
        } catch {
          // Ignore clipboard refusal
        }
      }
      setStatusNote(
        "Direct Story upload requires a mobile share sheet. Downloaded 1080 × 1350 PNG so you can upload it directly to Instagram or Facebook Stories.",
      );
    } catch {
      setStatusNote("Could not share card. Please use Download PNG.");
    } finally {
      setIsSharing(false);
    }
  }, [
    player,
    isSharing,
    tournament.tournamentName,
    nativeFileShareSupported,
    preparedBlob,
    getOrCaptureBlob,
    clipboardCopySupported,
  ]);

  if (!player) return null;

  const displayName = formatPlayerDisplayName(player.name);
  const scaledWidth = Math.round(COLLECTOR_CARD_WIDTH * previewScale);
  const scaledHeight = Math.round(COLLECTOR_CARD_HEIGHT * previewScale);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        data-testid="player-card-preview-modal"
        className="w-[calc(100%-0.75rem)] max-w-[490px] sm:max-w-[500px] max-h-[96dvh] p-3.5 sm:p-5 gap-3 rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-white/10 dark:bg-[#0D1526] dark:text-white overflow-x-hidden overflow-y-auto"
      >
        <DialogHeader className="text-left pr-8 space-y-0.5">
          <DialogTitle className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
            {displayName}
          </DialogTitle>
          <DialogDescription className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Instagram 4:5 Card (1080 × 1350)
          </DialogDescription>
        </DialogHeader>

        {/* Centered Scaled Preview Stage (exact 1:1 parity with exported PNG) */}
        <div
          ref={setStageEl}
          className="w-full flex items-center justify-center py-0.5"
        >
          <div
            data-testid="player-card-preview-stage"
            className="relative overflow-hidden rounded-[14px] shadow-xl ring-1 ring-slate-900/10 dark:ring-white/15 bg-[#071426]"
            style={{
              width: `${scaledWidth}px`,
              height: `${scaledHeight}px`,
            }}
          >
            <div
              style={{
                width: `${COLLECTOR_CARD_WIDTH}px`,
                height: `${COLLECTOR_CARD_HEIGHT}px`,
                transform: `scale(${previewScale})`,
                transformOrigin: "top left",
              }}
            >
              <PlayerCollectorCard4x5
                player={player}
                team={team}
                tournament={tournament}
                auctionUnit={auctionUnit}
                bidwarLogoUrl={bidwarLogoUrl}
                topSoldRank={topSoldRank}
              />
            </div>
          </div>
        </div>

        {/* Dedicated Offscreen Canonical 540x675 Node (exports clean 1080x1350 PNG without modal chrome) */}
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: "-10000px",
            top: 0,
            pointerEvents: "none",
            opacity: 1,
          }}
        >
          <PlayerCollectorCard4x5
            cardRef={captureRef}
            player={player}
            team={team}
            tournament={tournament}
            auctionUnit={auctionUnit}
            bidwarLogoUrl={bidwarLogoUrl}
            topSoldRank={topSoldRank}
          />
        </div>

        {/* Primary Export & Social Story Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="flex-1 min-w-[140px] min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#071426] px-4 py-2.5 text-xs sm:text-[13px] font-bold text-white hover:bg-[#0B1D35] disabled:opacity-60 dark:bg-[#A6FF00] dark:text-[#04121F] dark:hover:bg-[#b7ff33] cursor-pointer transition-colors"
          >
            {isDownloading ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span>Download PNG</span>
          </button>

          <button
            type="button"
            onClick={handleStoryShare}
            disabled={isSharing}
            className="flex-1 min-w-[150px] min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E1306C] to-[#1877F2] px-4 py-2.5 text-xs sm:text-[13px] font-bold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer transition-opacity"
          >
            {isSharing ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : nativeFileShareSupported ? (
              <Instagram className="h-4 w-4 shrink-0" />
            ) : (
              <Share2 className="h-4 w-4 shrink-0" />
            )}
            <span>Share to Story</span>
          </button>

          {!nativeFileShareSupported && clipboardCopySupported && (
            <button
              type="button"
              onClick={handleCopyImage}
              title="Copy card image to clipboard"
              aria-label="Copy card image"
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 cursor-pointer"
            >
              {copiedImage ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
              <span>{copiedImage ? "Copied" : "Copy"}</span>
            </button>
          )}
        </div>

        {statusNote && (
          <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300 text-center">
            {statusNote}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default PlayerCardPreviewModal;
