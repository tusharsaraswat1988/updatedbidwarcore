import { memo } from "react";
import type { LedView } from "@/lib/led-view/types";

/**
 * Side-panel overlays — unsold on player panel only.
 * Sold state is shown in the bid footer (SidePlayerProfilePanel).
 */
export const SideEffectsLayer = memo(function SideEffectsLayer({
  view,
  panel = "player",
}: {
  view: LedView;
  panel?: "sponsors" | "player";
}) {
  const {
    derivedState,
    currentPlayer,
    basePriceLabel,
    lastOutcome,
  } = view;

  if (panel === "sponsors") {
    return null;
  }

  if (derivedState === "sold") {
    return null;
  }

  if (derivedState === "unsold") {
    const playerName = lastOutcome?.playerName ?? currentPlayer?.name ?? "";
    return (
      <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-[#040710]/85 px-[60px] backdrop-blur-sm">
        <div
          className="w-full max-w-[780px] p-[2.5px]"
          style={{
            clipPath:
              "polygon(24px 0, calc(100% - 24px) 0, 100% 24px, 100% calc(100% - 24px), calc(100% - 24px) 100%, 24px 100%, 0 calc(100% - 24px), 0 24px)",
            background: "linear-gradient(135deg, #FCA5A5 0%, #EF4444 45%, #7F1D1D 100%)",
            animation: "auction-sold-slam 0.65s cubic-bezier(0.34, 1.56, 0.64, 1) both",
            boxShadow: "0 24px 60px rgba(0, 0, 0, 0.75)",
          }}
        >
          <div
            className="px-10 py-12 text-center"
            style={{
              clipPath:
                "polygon(22px 0, calc(100% - 22px) 0, 100% 22px, 100% calc(100% - 22px), calc(100% - 22px) 100%, 22px 100%, 0 calc(100% - 22px), 0 22px)",
              background:
                "radial-gradient(ellipse 85% 75% at 50% 40%, rgba(45, 14, 20, 0.96) 0%, rgba(12, 6, 10, 0.98) 100%)",
            }}
          >
            <p className="font-['Space_Grotesk'] text-[22px] font-extrabold uppercase tracking-[0.22em] text-red-300/80">
              Lot Passed
            </p>
            <p className="mt-2 font-['Barlow_Condensed'] text-[112px] font-extrabold leading-none tracking-[0.04em] text-red-400">
              UNSOLD
            </p>
            <p className="mt-4 font-['Space_Grotesk'] text-[26px] font-bold uppercase tracking-[0.08em] text-white/90">
              {playerName} · Base {basePriceLabel}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return null;
});
