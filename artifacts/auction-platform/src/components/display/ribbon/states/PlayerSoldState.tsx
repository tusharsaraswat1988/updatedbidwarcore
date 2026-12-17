import { memo } from "react";
import { cldUrl } from "@/lib/cloudinary";
import { fitSingleLineCqH } from "../ribbon-fit";
import { useRibbonAspectRatio } from "../RibbonCanvasViewport";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";
import type { RibbonOutcomePayload } from "../types";

/**
 * STATE 4 — PLAYER SOLD (V2)
 * Strictly ONE horizontal line, ZERO truncation, ZERO borders/boxes.
 * Explosive emerald/gold SOLD impact + player name + full-height buying team logo
 * + team name + luminous divider + massive tabular FINAL BID amount.
 */
export const PlayerSoldState = memo(function PlayerSoldState({
  outcome,
}: {
  outcome: RibbonOutcomePayload;
}) {
  const ratio = useRibbonAspectRatio();
  const teamAccent = outcome.teamColor || "#22C55E";

  return (
    <div className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.4cqw] overflow-hidden">
      {/* High-energy emerald + white wipe flash on entrance */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.78) 50%, rgba(34,197,94,0.68) 85%, transparent 100%)",
        }}
      />

      {/* 1. Explosive Borderless SOLD Stamp */}
      <div className="bw-ribbon-sold-slam relative z-10 flex shrink-0 items-center">
        <div
          className="bw-ribbon-chamfer flex h-[86cqh] items-center justify-center px-[1.5cqw]"
          style={{
            background: "linear-gradient(135deg, #22C55E 0%, #16A34A 100%)",
            boxShadow: "0 0 34px rgba(34,197,94,0.85)",
          }}
        >
          <span
            className="font-black uppercase tracking-[0.06em] text-white whitespace-nowrap leading-none"
            style={{
              fontSize: "58cqh",
              textShadow: "0 3px 14px rgba(0,0,0,0.45)",
            }}
          >
            SOLD
          </span>
        </div>
      </div>

      {/* 2. Complete Single-Line Player Name + Full-Height Buying Team Crest & Name */}
      <div className="bw-ribbon-enter-ltr relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.1cqw] overflow-hidden">
        <RibbonFitText
          text={outcome.playerName}
          initialFontSize={fitSingleLineCqH(outcome.playerName, outcome.teamName ? 22 : 52, {
            maxCqH: 64,
            minCqH: 12,
            charWidthEm: 0.68,
            ratio,
          })}
          className="bw-ribbon-text-white font-black uppercase tracking-[0.02em]"
        />

        {outcome.teamName ? (
          <>
            <span
              className="font-black uppercase text-[#DCFCE7] leading-none whitespace-nowrap shrink-0"
              style={{ fontSize: "22cqh", fontFamily: "var(--rb-font-label)" }}
            >
              TO
            </span>

            <RibbonImage
              src={outcome.teamLogoUrl ? cldUrl(outcome.teamLogoUrl, "teamLogo") : null}
              alt={outcome.teamName}
              adaptiveLogoPlate
              className="h-[80cqh] w-auto max-w-[7cqw] shrink-0 object-contain"
              fallback={
                <span
                  className="inline-block h-[24cqh] w-[24cqh] rounded-full shrink-0"
                  style={{
                    backgroundColor: teamAccent,
                    boxShadow: `0 0 14px ${teamAccent}`,
                  }}
                />
              }
            />

            <RibbonFitText
              text={outcome.teamName}
              initialFontSize={fitSingleLineCqH(outcome.teamName, outcome.teamLogoUrl ? 17 : 20, {
                maxCqH: 44,
                minCqH: 11,
                charWidthEm: 0.74,
                ratio,
              })}
              className="font-black uppercase tracking-[0.03em] text-[#DCFCE7]"
              style={{
                fontFamily: "var(--rb-font-label)",
                textShadow: `0 0 16px ${teamAccent}`,
              }}
            />
          </>
        ) : null}
      </div>

      {/* Luminous Emerald-White Diagonal Separator */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[82cqh] w-[0.55cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #DCFCE7 0%, #22C55E 100%)",
          boxShadow: "0 0 18px rgba(34,197,94,0.85)",
        }}
      />

      {/* 3. Exceptionally Large Illuminated Tabular Final Bid (Single Line) */}
      <div className="bw-ribbon-price-reveal relative z-10 flex shrink-0 items-center justify-end whitespace-nowrap max-w-[22cqw]">
        <RibbonFitText
          text={outcome.amountLabel || "—"}
          initialFontSize={fitSingleLineCqH(outcome.amountLabel || "—", 20, {
            maxCqH: 64,
            minCqH: 14,
            charWidthEm: 0.56,
            ratio,
          })}
          containerClassName="justify-end"
          className="bw-ribbon-text-white font-black tabular-nums"
          style={{
            fontFamily: "var(--rb-font-num)",
            textShadow: "0 0 20px rgba(74,222,128,0.75), 0 2px 6px rgba(0,0,0,0.7)",
          }}
        />
      </div>
    </div>
  );
});
