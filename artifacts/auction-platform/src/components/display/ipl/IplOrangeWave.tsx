import { memo } from "react";

export type IplOrangeWaveVariant =
  | "header-ribbon"
  | "nameplate-arc"
  | "deck-accent"
  | "outcome-sweep";

/**
 * Reusable aerodynamic orange + electric-blue broadcast wave system (Plane 2).
 * All variants share the same smooth Bezier curve language.
 */
export const IplOrangeWave = memo(function IplOrangeWave({
  variant,
  className = "",
}: {
  variant: IplOrangeWaveVariant;
  className?: string;
}) {
  if (variant === "header-ribbon") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 800 24"
        preserveAspectRatio="none"
        className={`pointer-events-none ${className}`}
      >
        <defs>
          <linearGradient id="bw-hdr-orange" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F97316" stopOpacity="0.92" />
            <stop offset="55%" stopColor="#FB923C" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#EA580C" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="bw-hdr-blue" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 17 C210 17, 360 8, 560 4 L800 2 L800 6 L560 9 C365 13, 215 22, 0 24 Z"
          fill="url(#bw-hdr-orange)"
        />
        <path
          d="M0 12 C190 12, 340 4, 530 1 L720 0 L720 3 L530 4 C345 7, 195 15, 0 15 Z"
          fill="url(#bw-hdr-blue)"
        />
      </svg>
    );
  }

  if (variant === "nameplate-arc") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 420 90"
        preserveAspectRatio="none"
        className={`pointer-events-none ${className}`}
      >
        <defs>
          <linearGradient id="bw-np-orange" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FB923C" stopOpacity="0.95" />
            <stop offset="60%" stopColor="#F97316" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#EA580C" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id="bw-np-blue" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M420 0 L420 90 L220 90 C310 72, 368 42, 420 0 Z"
          fill="url(#bw-np-orange)"
        />
        <path
          d="M420 18 L420 90 L275 90 C340 72, 384 48, 420 18 Z"
          fill="url(#bw-np-blue)"
        />
      </svg>
    );
  }

  if (variant === "deck-accent") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 220 22"
        preserveAspectRatio="none"
        className={`pointer-events-none ${className}`}
      >
        <defs>
          <linearGradient id="bw-deck-orange" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F97316" stopOpacity="0.95" />
            <stop offset="65%" stopColor="#FB923C" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#EA580C" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="bw-deck-blue" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 14 C64 14, 118 5, 220 2 L220 6 C122 10, 68 19, 0 20 Z"
          fill="url(#bw-deck-orange)"
        />
        <path
          d="M0 7 C52 7, 102 2, 175 0 L175 3 C104 5, 54 10, 0 10 Z"
          fill="url(#bw-deck-blue)"
        />
      </svg>
    );
  }

  // outcome-sweep
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 180"
      preserveAspectRatio="none"
      className={`pointer-events-none ${className}`}
    >
      <defs>
        <linearGradient id="bw-out-orange" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#EA580C" stopOpacity="0" />
          <stop offset="45%" stopColor="#F97316" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#FB923C" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id="bw-out-blue" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0" />
          <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.78" />
        </linearGradient>
      </defs>
      <path
        d="M0 175 C240 150, 480 95, 800 10 L800 44 C495 122, 255 170, 0 180 Z"
        fill="url(#bw-out-orange)"
      />
      <path
        d="M80 180 C310 148, 530 104, 800 50 L800 70 C540 120, 325 160, 140 180 Z"
        fill="url(#bw-out-blue)"
      />
    </svg>
  );
});
