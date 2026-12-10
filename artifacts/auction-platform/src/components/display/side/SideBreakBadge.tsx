import { memo } from "react";
import type { LedView } from "@/lib/led-view/types";
import { SIDE_LED_LAYOUT } from "@/lib/broadcast-canvas/constants";

const flexBadgeShellClassName =
  "mx-auto w-full max-w-md border border-amber-400/60 bg-black/85 px-6 py-4 text-center backdrop-blur-sm rounded-lg shadow-[0_0_30px_rgba(245,158,11,0.2)]";

const canvasBadgeStyle = {
  position: "absolute" as const,
  left: 60,
  right: 60,
  top: SIDE_LED_LAYOUT.statusBadgeTop,
  margin: "0 auto",
  maxWidth: 680,
  border: "1.5px solid color-mix(in srgb, var(--accent, #F5D77F) 65%, transparent)",
  background:
    "linear-gradient(180deg, color-mix(in srgb, var(--stage-surface, #0e1526) 94%, transparent) 0%, color-mix(in srgb, var(--stage-bg, #070b16) 96%, transparent) 100%)",
  padding: "20px 32px",
  textAlign: "center" as const,
  backdropFilter: "blur(8px)",
  clipPath:
    "polygon(18px 0, calc(100% - 18px) 0, 100% 18px, 100% calc(100% - 18px), calc(100% - 18px) 100%, 18px 100%, 0 calc(100% - 18px), 0 18px)",
  boxShadow: "0 18px 42px rgba(0, 0, 0, 0.65)",
};

/** Compact break / pause / pre-auction status. */
export const SideBreakBadge = memo(function SideBreakBadge({
  view,
  layout = "canvas",
}: {
  view: LedView;
  layout?: "flex" | "canvas";
}) {
  const { derivedState, breakInfo, pausedSeconds } = view;

  if (derivedState === "paused") {
    if (layout === "flex") {
      return (
        <div className={flexBadgeShellClassName} aria-live="polite">
          <p className="broadcast-kicker" style={{ margin: 0, fontSize: 36, color: "#fbbf24" }}>
            PAUSED
          </p>
          {pausedSeconds != null ? (
            <p className="broadcast-sponsor-footer" style={{ margin: "4px 0 0", fontSize: 28 }}>
              {pausedSeconds}s remaining
            </p>
          ) : null}
        </div>
      );
    }

    return (
      <div style={canvasBadgeStyle} aria-live="polite">
        <p
          className="broadcast-kicker"
          style={{ margin: 0, fontSize: 36, color: "#fbbf24" }}
        >
          PAUSED
        </p>
        {pausedSeconds != null ? (
          <p
            className="broadcast-kicker"
            style={{ margin: "4px 0 0", fontSize: 28, color: "rgba(255,255,255,0.55)" }}
          >
            {pausedSeconds}s remaining
          </p>
        ) : null}
      </div>
    );
  }

  if (derivedState !== "break" && derivedState !== "preAuction") {
    return null;
  }

  const mm = Math.floor(breakInfo.secondsLeft / 60).toString().padStart(2, "0");
  const ss = (breakInfo.secondsLeft % 60).toString().padStart(2, "0");
  const title = derivedState === "preAuction" ? "STARTS IN" : "BREAK";

  if (layout === "flex") {
    return (
      <div className={flexBadgeShellClassName} aria-live="polite">
        <p className="broadcast-kicker" style={{ margin: 0, fontSize: 36, color: "#fbbf24" }}>
          {title}
        </p>
        {breakInfo.secondsLeft > 0 ? (
          <p className="broadcast-bid-amount" style={{ margin: "4px 0 0", fontSize: 72, color: "rgba(255,255,255,0.95)" }}>
            {mm}:{ss}
          </p>
        ) : null}
        {breakInfo.message ? (
          <p className="broadcast-sponsor-footer" style={{ margin: "8px 0 0", fontSize: 28 }}>
            {breakInfo.message}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div style={canvasBadgeStyle} aria-live="polite">
      <p
        className="broadcast-kicker"
        style={{ margin: 0, fontSize: 36, color: "#fbbf24" }}
      >
        {title}
      </p>
      {breakInfo.secondsLeft > 0 ? (
        <p
          className="broadcast-bid-amount"
          style={{ margin: "4px 0 0", fontSize: 64, color: "rgba(255,255,255,0.95)" }}
        >
          {mm}:{ss}
        </p>
      ) : null}
      {breakInfo.message ? (
        <p
          className="broadcast-kicker"
          style={{ margin: "4px 0 0", fontSize: 28, color: "rgba(255,255,255,0.55)" }}
        >
          {breakInfo.message}
        </p>
      ) : null}
    </div>
  );
});

export function sidePanelShowsStatusBadge(view: LedView): boolean {
  const { derivedState } = view;
  return derivedState === "paused" || derivedState === "break" || derivedState === "preAuction";
}
