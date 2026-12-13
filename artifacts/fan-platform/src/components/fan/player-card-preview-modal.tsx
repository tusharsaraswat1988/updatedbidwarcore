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
}

export function PlayerCardPreviewModal({
  open,
  onClose,
  player,
  team,
  tournament,
  auctionUnit,
}: PlayerCardPreviewModalProps) {
  const { logos } = useBranding();
  const bidwarLogoUrl = getBrandWordmarkSrc(logos, ["mainReverse", "main"]) || null;

  const captureRef = useRef<HTMLDivElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [previewScale, setPreviewScale] = useState(0.72);
  const [preparedBlob, setPreparedBlob] = useState<Blob | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const nativeFileShareSupported = supportsNativeFileShare();
  const clipboardCopySupported = supportsClipboardImageCopy();

  // Scale preview smoothly to fit phone and desktop modal widths without distortion
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const el = stageContainerRef.current;
      if (!el) return;
      const availWidth = el.clientWidth;
      if (availWidth > 0) {
        const nextScale = Math.min(1, availWidth / COLLECTOR_CARD_WIDTH);
        setPreviewScale(nextScale);
      }
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && stageContainerRef.current) ro.observe(stageContainerRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [open]);

  // Reset cached blob when switching player / modal state and pre-render PNG for instant mobile Story sharing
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
        // Fallback: on-demand capture remains active on button click
      }
    }, 180);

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
      setStatusNote("Saved 1080×1350 PNG (4:5).");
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
      setStatusNote("Clipboard copy blocked by browser — use Download PNG instead.");
    }
  }, [player, clipboardCopySupported, getOrCaptureBlob]);

  const handleStoryShare = useCallback(async () => {
    if (!player || isSharing) return;
    setIsSharing(true);
    setStatusNote(null);
    const filename = buildPlayerCardFilename(player.name, tournament.tournamentName);
    const displayName = formatPlayerDisplayName(player.name);

    try {
      // Mobile browsers with Web Share Level 2 file support -> opens Instagram / Facebook Stories directly in OS sheet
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

      // Desktop / non-file-share browsers: cannot invoke Meta Story deep links from web; save PNG (+ copy if allowed) cleanly
      const fallbackBlob = await getOrCaptureBlob();
      if (!fallbackBlob) throw new Error("Unable to generate card");
      triggerBlobDownload(fallbackBlob, filename);
      if (clipboardCopySupported) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": fallbackBlob })]);
        } catch {
          // Ignore clipboard permissions on fallback
        }
      }
      setStatusNote(
        "PNG saved — upload it to Instagram or Facebook Stories from your phone (web browsers on desktop cannot open Stories directly).",
      );
    } catch {
      setStatusNote("Could not prepare Story card. Please use Download PNG.");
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
  const scaledHeight = Math.round(COLLECTOR_CARD_HEIGHT * previewScale);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-[460px] p-4 sm:p-5 gap-3">
        <DialogHeader className="text-left pr-6">
          <DialogTitle className="text-base font-bold text-slate-900 dark:text-white truncate">
            {displayName}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
            Instagram 4:5 Card (1080 × 1350)
          </DialogDescription>
        </DialogHeader>

        {/* Scaled Live Preview */}
        <div
          ref={stageContainerRef}
          className="w-full flex justify-center overflow-hidden rounded-xl bg-slate-950/95 p-2 border border-slate-200 dark:border-white/10"
        >
          <div
            style={{
              width: `${Math.round(COLLECTOR_CARD_WIDTH * previewScale)}px`,
              height: `${scaledHeight}px`,
              position: "relative",
              overflow: "hidden",
              borderRadius: "10px",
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
              />
            </div>
          </div>
        </div>

        {/* Offscreen canonical 540x675 capture node (exports exact 1080x1350 PNG @ 2x) */}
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
          />
        </div>

        {/* Primary Export & Social Story Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            disabled={isDownloading}
            className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer transition-colors"
          >
            {isDownloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>Download PNG</span>
          </button>

          <button
            type="button"
            onClick={handleStoryShare}
            disabled={isSharing}
            className="flex-1 min-w-[155px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E1306C] to-[#1877F2] px-3.5 py-2.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer transition-opacity"
          >
            {isSharing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : nativeFileShareSupported ? (
              <Instagram className="h-4 w-4" />
            ) : (
              <Share2 className="h-4 w-4" />
            )}
            <span>{nativeFileShareSupported ? "Share to Story" : "Insta / FB Story"}</span>
          </button>

          {!nativeFileShareSupported && clipboardCopySupported && (
            <button
              type="button"
              onClick={handleCopyImage}
              title="Copy image to clipboard"
              aria-label="Copy card image"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 cursor-pointer"
            >
              {copiedImage ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
              <span>{copiedImage ? "Copied" : "Copy"}</span>
            </button>
          )}
        </div>

        {statusNote && (
          <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
            {statusNote}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default PlayerCardPreviewModal;
