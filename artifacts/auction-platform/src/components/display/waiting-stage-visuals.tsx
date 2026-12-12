import { memo } from "react";

/**
 * Animated stadium atmosphere rendered ONLY when the auction is waiting
 * for the next player (`derivedState === "awaitingNext"`).
 * Uses GPU-composited transforms and opacity only.
 */
export const WaitingStadiumAtmosphere = memo(function WaitingStadiumAtmosphere() {
  return (
    <div
      aria-hidden="true"
      data-waiting-atmosphere
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Ambient cyan/blue stadium floodlight illumination */}
      <div
        className="led-waiting-breath absolute inset-0"
        style={{
          background: [
            "radial-gradient(ellipse 56% 42% at 18% 0%, rgba(56, 189, 248, 0.20) 0%, rgba(37, 99, 235, 0.06) 46%, transparent 74%)",
            "radial-gradient(ellipse 56% 42% at 82% 0%, rgba(59, 130, 246, 0.22) 0%, rgba(37, 99, 235, 0.06) 46%, transparent 74%)",
            "radial-gradient(ellipse 70% 45% at 50% 55%, rgba(14, 165, 233, 0.10) 0%, transparent 70%)",
          ].join(", "),
        }}
      />

      {/* Soft geometric grid drift */}
      <div
        className="led-waiting-grid absolute -inset-[64px] opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(125, 211, 252, 0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(125, 211, 252, 0.45) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
        }}
      />

      {/* Slow-moving radial light sweep */}
      <div
        className="led-waiting-sweep absolute -inset-x-[25%] -inset-y-[10%]"
        style={{
          background:
            "linear-gradient(115deg, transparent 20%, rgba(56, 189, 248, 0.10) 42%, rgba(251, 191, 36, 0.05) 50%, rgba(59, 130, 246, 0.09) 58%, transparent 78%)",
        }}
      />
    </div>
  );
});

/**
 * Left Player Display waiting placeholder — cricket-themed silhouette,
 * subtle rotating concentric light rings, gentle cyan/blue illumination,
 * and clear standby label (zero fake player info).
 */
export const WaitingPlayerSilhouette = memo(function WaitingPlayerSilhouette({
  label = "Next Lot Standby",
  sublabel = "Awaiting Player",
}: {
  label?: string;
  sublabel?: string;
}) {
  return (
    <div
      data-waiting-player-placeholder
      className="led-waiting-enter relative flex h-full w-full flex-col items-center justify-center overflow-hidden p-6 text-center"
    >
      {/* Ambient radial illumination */}
      <div
        aria-hidden="true"
        className="led-waiting-breath pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 46%, rgba(56, 189, 248, 0.18) 0%, rgba(37, 99, 235, 0.07) 42%, transparent 72%)",
        }}
      />

      {/* Rotating concentric light rings + cricket silhouette */}
      <div className="relative flex items-center justify-center w-[min(22cqw,260px)] h-[min(22cqw,260px)] max-w-[78%] aspect-square">
        {/* Outer rotating cyan arc */}
        <div
          aria-hidden="true"
          className="led-waiting-ring-spin-slow absolute inset-0 rounded-full p-[2px]"
          style={{
            background:
              "conic-gradient(from 0deg, rgba(56, 189, 248, 0.75) 0deg 65deg, rgba(56, 189, 248, 0.08) 65deg 180deg, rgba(251, 191, 36, 0.45) 180deg 230deg, rgba(56, 189, 248, 0.08) 230deg 360deg)",
            WebkitMask:
              "radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))",
            mask: "radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px))",
          }}
        />

        {/* Inner counter-rotating dashed ring */}
        <div
          aria-hidden="true"
          className="led-waiting-ring-spin-reverse absolute inset-[12%] rounded-full border border-dashed border-sky-300/35"
        />

        {/* Core medallion with cricket batter silhouette */}
        <div className="relative z-10 flex h-[68%] w-[68%] items-center justify-center rounded-full border border-sky-400/30 bg-slate-950/75 shadow-[0_0_32px_rgba(56,189,248,0.18)]">
          <svg
            viewBox="0 0 96 96"
            className="h-[58%] w-[58%] text-sky-200/80"
            fill="none"
            aria-hidden="true"
          >
            {/* Helmet / head */}
            <circle cx="48" cy="24" r="9.5" stroke="currentColor" strokeWidth="2.4" />
            <path d="M55 23h7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            {/* Shoulders & torso */}
            <path
              d="M30 62c1.5-13 8.5-21 18-21s16.5 8 18 21"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Cricket bat silhouette */}
            <path
              d="M64 31l10 22-4.5 2-10-22 4.5-2z"
              fill="currentColor"
              fillOpacity="0.32"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path d="M61 25l3 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            {/* Stumps accent */}
            <path
              d="M24 72h48"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      <div className="relative z-10 mt-5 flex flex-col items-center gap-1.5">
        <span className="led-status font-['Space_Grotesk'] text-[clamp(0.85rem,1.15cqw,1.35rem)] font-extrabold uppercase tracking-[0.14em] text-sky-200">
          {label}
        </span>
        <span className="led-caption font-['Space_Grotesk'] text-[clamp(0.72rem,0.92cqw,1.05rem)] font-semibold uppercase tracking-[0.12em] text-white/55">
          {sublabel}
        </span>
      </div>
    </div>
  );
});

/**
 * Central waiting experience with animated concentric radar rings,
 * subtle radar sweep, ambient illumination, and high-contrast broadcast copy.
 */
export const WaitingBroadcastCenter = memo(function WaitingBroadcastCenter({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div
      data-waiting-broadcast-center
      className="led-waiting-enter relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-6 py-4 text-center"
    >
      {/* Concentric radar rings + subtle radar sweep */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div
          className={`relative flex items-center justify-center rounded-full ${
            compact ? "h-[34cqh] w-[34cqh]" : "h-[46cqh] w-[46cqh]"
          } max-h-[88%] aspect-square`}
        >
          {/* Ambient radial glow */}
          <div
            className="led-waiting-breath absolute inset-0 rounded-full"
            style={{
              background:
                "radial-gradient(circle, rgba(56, 189, 248, 0.16) 0%, rgba(37, 99, 235, 0.06) 45%, transparent 72%)",
            }}
          />

          {/* Radar sweep */}
          <div
            className="led-waiting-ring-spin-slow absolute inset-[4%] rounded-full opacity-55"
            style={{
              background:
                "conic-gradient(from 0deg, rgba(56, 189, 248, 0.28) 0deg, rgba(56, 189, 248, 0.05) 38deg, transparent 78deg 360deg)",
            }}
          />

          {/* Concentric rings */}
          <div className="absolute inset-0 rounded-full border border-sky-400/20" />
          <div className="absolute inset-[18%] rounded-full border border-sky-300/20" />
          <div className="absolute inset-[36%] rounded-full border border-amber-300/20" />
        </div>
      </div>

      {/* Primary + supporting broadcast messages */}
      <div className="relative z-10 flex max-w-[92%] flex-col items-center gap-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/35 bg-slate-950/70 px-4 py-1 backdrop-blur-sm">
          <span className="size-2 rounded-full bg-sky-400 animate-pulse" />
          <span className="led-caption font-['Space_Grotesk'] text-[clamp(0.7rem,0.9cqw,1.05rem)] font-bold uppercase tracking-[0.16em] text-sky-200">
            Live Stage Standby
          </span>
        </div>

        <div className="border border-amber-400/35 bg-slate-950/75 px-7 py-5 shadow-[0_0_40px_rgba(14,165,233,0.14)] backdrop-blur-sm">
          <p
            className={`led-status font-['Bebas_Neue'] leading-[0.95] tracking-[0.06em] uppercase text-amber-300 font-bold ${
              compact
                ? "text-[clamp(1.75rem,3cqw,3.4rem)]"
                : "text-[clamp(2rem,4cqw,4.4rem)]"
            }`}
          >
            WAITING FOR NEXT AVAILABLE PLAYER
          </p>
          <p className="led-label mt-2.5 font-['Space_Grotesk'] text-[clamp(0.82rem,1.05cqw,1.25rem)] font-semibold tracking-[0.04em] text-slate-200/85">
            Awaiting operator to introduce the next player.
          </p>
        </div>
      </div>
    </div>
  );
});

/**
 * Circular Hammer Time waiting indicator:
 * slowly rotating light segment, gentle breathing glow, and stable AWAITING label.
 * Never simulates a countdown timer.
 */
export const WaitingHammerIndicator = memo(function WaitingHammerIndicator({
  sizeClass = "w-[13.8cqh] h-[13.8cqh]",
  innerSizeClass = "w-[11.2cqh] h-[11.2cqh]",
}: {
  sizeClass?: string;
  innerSizeClass?: string;
}) {
  return (
    <div
      data-waiting-hammer
      className={`relative flex items-center justify-center rounded-full ${sizeClass}`}
    >
      {/* Gentle breathing outer aura */}
      <div
        aria-hidden="true"
        className="led-waiting-breath absolute -inset-1 rounded-full"
        style={{
          boxShadow: "0 0 22px rgba(56, 189, 248, 0.28)",
          background: "radial-gradient(circle, rgba(56, 189, 248, 0.14) 0%, transparent 70%)",
        }}
      />

      {/* Slowly rotating light segment */}
      <div
        aria-hidden="true"
        className="led-waiting-ring-spin absolute inset-0 rounded-full p-[3px]"
        style={{
          background:
            "conic-gradient(from 0deg, rgba(56, 189, 248, 0.92) 0deg 72deg, rgba(148, 163, 184, 0.18) 72deg 360deg)",
        }}
      >
        <div className="h-full w-full rounded-full bg-[#060B24]" />
      </div>

      {/* Stable AWAITING core */}
      <div
        className={`relative z-10 flex flex-col items-center justify-center rounded-full border border-sky-400/35 bg-[#060B24]/95 ${innerSizeClass}`}
      >
        <span className="led-label font-['Space_Grotesk'] text-[clamp(0.72rem,0.95cqw,1.1rem)] font-extrabold uppercase tracking-[0.14em] text-sky-200">
          AWAITING
        </span>
      </div>
    </div>
  );
});
