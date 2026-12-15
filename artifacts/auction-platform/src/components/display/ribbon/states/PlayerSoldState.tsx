import { memo } from "react";
import { cldUrl } from "@/lib/cloudinary";
import { fitSingleLineCqH } from "../ribbon-fit";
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
  const teamAccent = outcome.teamColor || "#22C55E";

  return (
    <div className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.6cqw] overflow-hidden">
      {/* High-energy gold wipe flash on entrance */}
      <div
        aria-hidden="true"
        className="bw-ribbon-wipe-flash z-20"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(255,215,0,0.88) 50%, rgba(34,197,94,0.65) 85%, transparent 100%)",
        }}
      />

      {/* 1. Explosive Borderless SOLD Stamp */}
      <div className="bw-ribbon-sold-slam relative z-10 flex shrink-0 items-center">
        <div
          className="bw-ribbon-chamfer flex h-[86cqh] items-center justify-center px-[1.8cqw]"
          style={{
            background: "linear-gradient(135deg, #22C55E 0%, #16A34A 100%)",
            boxShadow: "0 0 34px rgba(34,197,94,0.85)",
          }}
        >
          <span
            className="font-black uppercase tracking-[0.06em] text-white whitespace-nowrap leading-none"
            style={{
              fontSize: "62cqh",
              textShadow: "0 3px 14px rgba(0,0,0,0.45)",
            }}
          >
            SOLD
          </span>
        </div>
      </div>

      {/* 2. Complete Single-Line Player Name + Full-Height Buying Team Crest & Name */}
      <div className="bw-ribbon-enter-ltr relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.1cqw] overflow-hidden">
        <span
          className="bw-ribbon-text-white font-black uppercase leading-none tracking-[0.02em] whitespace-nowrap"
          style={{
            fontSize: fitSingleLineCqH(outcome.playerName, outcome.teamName ? 24 : 52, {
              maxCqH: 56,
              minCqH: 20,
              charWidthEm: 0.64,
            }),
          }}
        >
          {outcome.playerName}
        </span>

        {outcome.teamName ? (
          <>
            <span
              className="font-black uppercase text-[#FFE28A] leading-none whitespace-nowrap shrink-0"
              style={{ fontSize: "22cqh", fontFamily: "var(--rb-font-label)" }}
            >
              TO
            </span>

            <RibbonImage
              src={outcome.teamLogoUrl ? cldUrl(outcome.teamLogoUrl, "teamLogo") : null}
              alt={outcome.teamName}
              className="h-[80cqh] w-auto max-w-[7cqw] shrink-0 object-contain"
              style={{
                filter: `drop-shadow(0 0 12px ${teamAccent}) drop-shadow(0 2px 6px rgba(0,0,0,0.6))`,
              }}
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

            <span
              className="font-black uppercase tracking-[0.03em] text-[#DCFCE7] leading-none whitespace-nowrap"
              style={{
                fontFamily: "var(--rb-font-label)",
                fontSize: fitSingleLineCqH(outcome.teamName, outcome.teamLogoUrl ? 20 : 23, {
                  maxCqH: 46,
                  minCqH: 18,
                  charWidthEm: 0.72,
                }),
                textShadow: `0 0 16px ${teamAccent}`,
              }}
            >
              {outcome.teamName}
            </span>
          </>
        ) : null}
      </div>

      {/* Luminous Gold Diagonal Separator */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[82cqh] w-[0.55cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #FFE28A 0%, #F5C542 100%)",
          boxShadow: "0 0 18px rgba(245,197,66,0.8)",
        }}
      />

      {/* 3. Exceptionally Large Illuminated Tabular Final Bid (Single Line) */}
      <div className="bw-ribbon-price-reveal relative z-10 flex shrink-0 items-center justify-end whitespace-nowrap max-w-[21cqw]">
        <span
          className="bw-ribbon-text-gold font-black tabular-nums whitespace-nowrap leading-none"
          style={{
            fontFamily: "var(--rb-font-num)",
            fontSize: fitSingleLineCqH(outcome.amountLabel || "—", 19, {
              maxCqH: 68,
              minCqH: 24,
              charWidthEm: 0.54,
            }),
          }}
        >
          {outcome.amountLabel || "—"}
        </span>
      </div>
    </div>
  );
});
