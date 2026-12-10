import { memo } from "react";
import { User, UserRound } from "lucide-react";
import type { LedView, PlayerGender } from "@/lib/led-view/types";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { buildPortraitInfoRows } from "@/lib/led-view/portrait-footer-stats";
import { cldUrl } from "@/lib/cloudinary";
import {
  PortraitPlayerTagBadge,
  PortraitPlayerTagGlow,
  portraitTagFrameStyle,
  resolvePortraitPlayerTag,
} from "../v1/portrait-player-tag";
import { LedPlayerHistoryBanner } from "../v1/PlayerPortrait";
import { IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";

function GenderFallbackIcon({ gender }: { gender: PlayerGender }) {
  const Icon = gender === "female" ? UserRound : User;
  return (
    <div className="flex flex-col items-center justify-center gap-2 text-slate-300/60">
      <Icon className="h-[14cqh] w-[14cqh]" strokeWidth={1.3} />
    </div>
  );
}

/**
 * IPL PLAYER MONOLITH (36% left zone) — Clean hero portrait (no baked-in duplicate text),
 * Lot # badge, player tag, angled nameplate with orange decorative slash, spec pills,
 * and previous auction history.
 */
export const IplPlayerMonolith = memo(function IplPlayerMonolith({ view }: { view: LedView }) {
  const { currentPlayer, roleLabel, basePriceLabel, tournament } = view;

  if (!currentPlayer) {
    return (
      <IplHybridFrame className="h-full w-full">
        <div className="h-full w-full flex flex-col items-center justify-center text-center p-[2cqw]">
          <span className="led-label text-[clamp(0.9rem,1.2cqw,1.4rem)] text-slate-400">
            Awaiting Next Player
          </span>
        </div>
      </IplHybridFrame>
    );
  }

  const usablePhoto = hasUsablePortrait(currentPlayer.portrait);
  const portraitSrc = usablePhoto ? cldUrl(currentPlayer.portrait, "playerCard") : "";
  const resolvedTag = resolvePortraitPlayerTag(currentPlayer.playerTag);
  const infoRows = buildPortraitInfoRows(currentPlayer.age, currentPlayer.specs);

  return (
    <IplHybridFrame className="h-full w-full">
      <div
        className="relative grid h-full w-full grid-rows-[1fr_auto_auto] overflow-hidden"
        style={resolvedTag ? portraitTagFrameStyle(resolvedTag) : undefined}
      >
        {/* Clean Portrait Area */}
        <div
          className="relative flex items-center justify-center overflow-hidden min-h-0"
          style={{
            background:
              "radial-gradient(circle at 50% 42%, rgba(37, 99, 235, 0.34) 0%, rgba(11, 10, 43, 0.90) 76%)",
          }}
        >
          {usablePhoto ? (
            <>
              <img
                src={portraitSrc}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center scale-110 blur-2xl opacity-25"
              />
              <img
                src={portraitSrc}
                alt={currentPlayer.name}
                className="relative z-[1] h-full w-full object-cover object-[center_15%]"
              />
            </>
          ) : (
            <GenderFallbackIcon gender={currentPlayer.gender} />
          )}

          {resolvedTag && <PortraitPlayerTagGlow tag={resolvedTag} />}

          {/* Lot Number Tag */}
          <div
            className="absolute top-[1.4cqh] left-[1.2cqw] z-[3] px-[0.9cqw] py-[0.45cqh] bg-[#07061F]/92 border-l-[3px] font-mono text-[clamp(0.85rem,1.15cqw,1.35rem)] font-extrabold tabular-nums"
            style={{
              borderLeftColor: "var(--accent)",
              color: "var(--accent)",
              clipPath: IPL_CHAMFER_SM_CLIP,
            }}
          >
            LOT #{String(currentPlayer.serialNo).padStart(3, "0")}
          </div>

          {/* Player Tag Badge */}
          {resolvedTag && (
            <div className="absolute top-[1.4cqh] right-[1.2cqw] z-[3]">
              <PortraitPlayerTagBadge tag={resolvedTag} />
            </div>
          )}
        </div>

        {/* Angled Nameplate with Sweeping Orange + Electric-Blue Wave */}
        <div
          className="relative px-[1.5cqw] py-[1.2cqh] border-t-2 border-b border-b-slate-300/25 overflow-hidden"
          style={{
            borderTopColor: "var(--accent)",
            background: "linear-gradient(90deg, #1E2A78 0%, #0D1642 65%, #080E2C 100%)",
          }}
        >
          <IplOrangeWave
            variant="nameplate-arc"
            className="absolute right-0 bottom-0 h-full w-[42%] opacity-95"
          />
          <div className="relative z-[1] led-player text-[clamp(1.65rem,2.6cqw,3.1rem)] font-extrabold uppercase tracking-[0.02em] text-[#F8FAFC] leading-[0.95] truncate pr-[1.5cqw]">
            {currentPlayer.name}
          </div>
          <div className="relative z-[1] led-label text-[clamp(0.8rem,1.05cqw,1.2rem)] font-bold uppercase tracking-[0.08em] text-slate-200 mt-[0.4cqh] truncate">
            {[roleLabel, currentPlayer.city].filter(Boolean).join(" • ")}
          </div>
        </div>

        {/* Specs Telemetry Pills + Optional Previous Auction History */}
        <div className="grid grid-cols-2 gap-[0.65cqw] px-[1.2cqw] py-[1cqh] bg-[#07061F]/80">
          {infoRows.slice(0, 4).map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-2 px-[0.8cqw] py-[0.55cqh] bg-[#1E1B6E]/55 border border-slate-400/25 min-w-0"
              style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
            >
              <span className="led-caption text-[clamp(0.65rem,0.82cqw,0.92rem)] text-slate-300/85 shrink-0">
                {row.shortLabel}
              </span>
              <span className="led-value text-[clamp(0.82rem,1.1cqw,1.25rem)] font-bold text-[#F8FAFC] truncate tabular-nums">
                {row.value}
              </span>
            </div>
          ))}

          <div className="col-span-2">
            <LedPlayerHistoryBanner
              tournamentId={tournament.id}
              playerId={currentPlayer.id}
              features={tournament.featuresJson}
              auctionUnit={tournament.auctionUnit}
            />
          </div>
        </div>
      </div>
    </IplHybridFrame>
  );
});
