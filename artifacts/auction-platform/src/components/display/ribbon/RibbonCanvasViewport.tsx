import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { RibbonDisplayState, RibbonHardwareConfig, RibbonThemeDefinition } from "./types";

const RibbonRatioContext = createContext<number>(10);

/** Returns the active physical/responsive ribbon aspect ratio (e.g. 10 for 20x2, 13 for 26x2). */
export function useRibbonAspectRatio(): number {
  return useContext(RibbonRatioContext);
}

function readViewportSize(): { width: number; height: number; ratio: number } | null {
  if (typeof window === "undefined") return null;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { width: w, height: h, ratio: w / h };
}

/**
 * Returns full-bleed edge-to-edge background + stadium floodlight glow cones
 * for the active ribbon state. Painted OUTSIDE `safeStyle` so outcome colors
 * (SOLD emerald/gold, UNSOLD crimson, DEFERRED amber) ALWAYS cover 100% of the
 * ribbon width from absolute left edge (0px) to absolute right edge (100%).
 */
function resolveFullBleedBackdrop(activeState?: RibbonDisplayState): {
  bg: string;
  glow: string;
  topRail?: string;
  bottomRail?: string;
} {
  switch (activeState) {
    case "PLAYER_SOLD":
      return {
        bg: "linear-gradient(90deg, #054D2B 0%, #0E7A44 38%, #065F46 72%, #043D24 100%)",
        glow: [
          "radial-gradient(ellipse 34% 160% at 14% 50%, rgba(34,197,94,0.48) 0%, transparent 72%)",
          "radial-gradient(ellipse 34% 160% at 52% 50%, rgba(255,255,255,0.18) 0%, transparent 72%)",
          "radial-gradient(ellipse 34% 160% at 88% 50%, rgba(16,185,129,0.44) 0%, transparent 72%)",
        ].join(", "),
        topRail: "linear-gradient(90deg, #22C55E 0%, #DCFCE7 45%, #22C55E 75%, #4ADE80 100%)",
        bottomRail: "linear-gradient(90deg, #4ADE80 0%, #22C55E 40%, #DCFCE7 75%, #16A34A 100%)",
      };
    case "PLAYER_UNSOLD":
      return {
        bg: "linear-gradient(90deg, #6B0E16 0%, #B91C1C 38%, #991B1B 70%, #581018 100%)",
        glow: [
          "radial-gradient(ellipse 34% 160% at 14% 50%, rgba(239,68,68,0.5) 0%, transparent 72%)",
          "radial-gradient(ellipse 34% 160% at 54% 50%, rgba(220,38,38,0.34) 0%, transparent 72%)",
          "radial-gradient(ellipse 34% 160% at 90% 50%, rgba(248,113,113,0.3) 0%, transparent 72%)",
        ].join(", "),
        topRail: "linear-gradient(90deg, #FCA5A5 0%, #EF4444 45%, #991B1B 78%, #EF4444 100%)",
        bottomRail: "linear-gradient(90deg, #991B1B 0%, #EF4444 45%, #FCA5A5 80%, #B91C1C 100%)",
      };
    case "PLAYER_DEFERRED":
      return {
        bg: "linear-gradient(90deg, #713209 0%, #B45309 36%, #92400E 70%, #5C2808 100%)",
        glow: [
          "radial-gradient(ellipse 34% 160% at 14% 50%, rgba(251,191,36,0.46) 0%, transparent 72%)",
          "radial-gradient(ellipse 34% 160% at 52% 50%, rgba(245,158,11,0.32) 0%, transparent 72%)",
          "radial-gradient(ellipse 34% 160% at 88% 50%, rgba(253,230,138,0.28) 0%, transparent 72%)",
        ].join(", "),
        topRail: "linear-gradient(90deg, #FDE68A 0%, #F59E0B 48%, #B45309 80%, #FBBF24 100%)",
        bottomRail: "linear-gradient(90deg, #D97706 0%, #FDE68A 48%, #F59E0B 82%, #92400E 100%)",
      };
    case "PLAYER_INTRO":
      return {
        bg: "linear-gradient(90deg, #072258 0%, #103A8C 42%, #0B2A6B 72%, #1D1B5E 100%)",
        glow: [
          "radial-gradient(ellipse 32% 150% at 16% 50%, rgba(56,189,248,0.46) 0%, transparent 72%)",
          "radial-gradient(ellipse 30% 150% at 52% 50%, rgba(37,99,235,0.3) 0%, transparent 72%)",
          "radial-gradient(ellipse 32% 150% at 86% 50%, rgba(186,230,253,0.26) 0%, transparent 72%)",
        ].join(", "),
      };
    case "BIDWAR_BRANDING":
      return {
        bg: "linear-gradient(90deg, #05070E 0%, #0A1229 28%, #111C3D 50%, #0A1229 72%, #05070E 100%)",
        glow: [
          "radial-gradient(ellipse 32% 150% at 18% 50%, rgba(59,130,246,0.14) 0%, transparent 72%)",
          "radial-gradient(ellipse 36% 145% at 50% 50%, rgba(212,175,55,0.16) 0%, rgba(246,226,122,0.06) 40%, transparent 72%)",
          "radial-gradient(ellipse 32% 150% at 82% 50%, rgba(59,130,246,0.14) 0%, transparent 72%)",
        ].join(", "),
        topRail:
          "linear-gradient(90deg, #1E293B 0%, #9A7418 22%, #D4AF37 38%, #F6E27A 50%, #D4AF37 62%, #9A7418 78%, #1E293B 100%)",
        bottomRail:
          "linear-gradient(90deg, #1E293B 0%, #9A7418 22%, #D4AF37 38%, #F6E27A 50%, #D4AF37 62%, #9A7418 78%, #1E293B 100%)",
      };
    case "TOURNAMENT_BRANDING":
    case "TEAM_SPONSOR_SHOWCASE":
    default:
      return {
        bg: "",
        glow: [
          "radial-gradient(ellipse 30% 140% at 15% 50%, rgba(56,189,248,0.3) 0%, transparent 72%)",
          "radial-gradient(ellipse 32% 140% at 50% 50%, rgba(224,242,254,0.18) 0%, transparent 70%)",
          "radial-gradient(ellipse 30% 140% at 85% 50%, rgba(37,99,235,0.36) 0%, transparent 72%)",
        ].join(", "),
      };
  }
}

/**
 * V2.1 Configurable Ultra-Wide LED Canvas Viewport.
 * Full-bleed outcome backgrounds cover 100% edge-to-edge (zero blue gutters on
 * SOLD / UNSOLD / DEFERRED) while safe-area padding keeps foreground content crisp.
 */
export function RibbonCanvasViewport({
  hardware,
  theme,
  activeState,
  showcaseAccent,
  calibrationOverlay,
  children,
}: {
  hardware: RibbonHardwareConfig;
  theme: RibbonThemeDefinition;
  activeState?: RibbonDisplayState;
  /** Optional full-bleed accent color for TEAM_SPONSOR_SHOWCASE (painted edge-to-edge outside safe-area). */
  showcaseAccent?: string | null;
  /** Optional isolated P3 calibration pattern covering 100% of the active canvas (outside safe-area). */
  calibrationOverlay?: ReactNode;
  children: ReactNode;
}) {
  const hasExplicitPixels =
    hardware.pixelWidth != null &&
    hardware.pixelWidth > 0 &&
    hardware.pixelHeight != null &&
    hardware.pixelHeight > 0;

  const [viewport, setViewport] = useState<{ width: number; height: number; ratio: number } | null>(
    () => readViewportSize(),
  );

  useEffect(() => {
    const onResize = () => setViewport(readViewportSize());
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const viewportRatio = viewport?.ratio ?? null;

  // When running inside an actual ultra-wide LED viewport (>= 6:1) without explicit URL overrides,
  // adapt to the physical screen ratio so the ribbon fills 100% edge-to-edge with zero letterboxing.
  const responsiveUltraWideRatio =
    !hasExplicitPixels && !hardware.hasExplicitRatio && viewportRatio != null && viewportRatio >= 6
      ? Math.min(40, Math.max(2, viewportRatio))
      : null;

  const effectiveRatio = hasExplicitPixels
    ? hardware.pixelWidth! / hardware.pixelHeight!
    : responsiveUltraWideRatio ?? hardware.aspectRatio;

  const mappingMode = hardware.mappingMode ?? "contain";

  const resolutionLabel = hasExplicitPixels
    ? `${hardware.pixelWidth}x${hardware.pixelHeight}`
    : Number.isInteger(Number(effectiveRatio.toFixed(1)))
      ? `responsive-${Math.round(effectiveRatio)}x1`
      : `responsive-${effectiveRatio.toFixed(1)}x1`;

  const themeVars = theme.vars as unknown as CSSProperties;
  const backdrop = resolveFullBleedBackdrop(activeState);

  let widthCss: string;
  let heightCss: string;
  let transformCss: string | undefined;

  const stretchYMultiplier = hardware.stretchY ?? 1;

  if (mappingMode === "stretch" && viewport) {
    const logicalW = hasExplicitPixels ? hardware.pixelWidth! : viewport.width;
    const logicalH = hasExplicitPixels ? hardware.pixelHeight! : viewport.width / effectiveRatio;
    const scaleX = viewport.width / logicalW;
    const scaleY = (viewport.height / logicalH) * stretchYMultiplier;
    widthCss = `${logicalW}px`;
    heightCss = `${logicalH}px`;
    transformCss = `scale(${scaleX}, ${scaleY})`;
  } else if (mappingMode === "top-left") {
    widthCss = hasExplicitPixels
      ? `${hardware.pixelWidth}px`
      : `min(100vw, calc(100vh * ${effectiveRatio}))`;
    heightCss = hasExplicitPixels
      ? `${hardware.pixelHeight}px`
      : `min(100vh, calc(100vw / ${effectiveRatio}))`;
    if (stretchYMultiplier !== 1) {
      transformCss = `scale(1, ${stretchYMultiplier})`;
    }
  } else {
    widthCss = hasExplicitPixels
      ? `min(100vw, ${hardware.pixelWidth}px, calc(100vh * ${effectiveRatio}), calc(${hardware.pixelHeight}px * ${effectiveRatio}))`
      : `min(100vw, calc(100vh * ${effectiveRatio}))`;
    heightCss = hasExplicitPixels
      ? `min(100vh, ${hardware.pixelHeight}px, calc(100vw / ${effectiveRatio}), calc(${hardware.pixelWidth}px / ${effectiveRatio}))`
      : `min(100vh, calc(100vw / ${effectiveRatio}))`;
    if (stretchYMultiplier !== 1) {
      transformCss = `scale(1, ${stretchYMultiplier})`;
    }
  }

  const canvasStyle: CSSProperties = {
    width: widthCss,
    height: heightCss,
    containerType: "size",
    containerName: "ribbon",
    boxSizing: "border-box",
    ...(transformCss ? { transform: transformCss } : {}),
    ...(mappingMode === "stretch"
      ? {
          position: "fixed",
          top: 0,
          left: 0,
          transformOrigin: "top left",
        }
      : mappingMode === "top-left"
        ? {
            position: "fixed",
            top: `${hardware.offsetY ?? 0}px`,
            left: `${hardware.offsetX ?? 0}px`,
            transformOrigin: "top left",
          }
        : {}),
  };

  const safeStyle: CSSProperties = {
    paddingLeft: `${hardware.safePaddingXPercent}cqw`,
    paddingRight: `${hardware.safePaddingXPercent}cqw`,
    paddingTop: `${hardware.safePaddingYPercent}cqh`,
    paddingBottom: `${hardware.safePaddingYPercent}cqh`,
    boxSizing: "border-box",
  };

  const rootAlignClass =
    mappingMode === "contain" ? "flex items-center justify-center" : "block";

  return (
    <div
      className={`bw-ribbon-root ${theme.cssClassName} fixed inset-0 ${rootAlignClass} overflow-hidden select-none`}
      style={themeVars}
      data-ribbon-theme={theme.id}
      data-ribbon-state={activeState ?? "TOURNAMENT_BRANDING"}
      data-ribbon-ratio={effectiveRatio.toFixed(2)}
      data-ribbon-resolution={resolutionLabel}
      data-ribbon-mapping={mappingMode}
      data-ribbon-viewport={viewport ? `${viewport.width}x${viewport.height}` : "unknown"}
    >
      <div
        className="relative overflow-hidden shadow-[0_0_90px_rgba(0,0,0,0.65)]"
        style={canvasStyle}
      >
        {/* Plane 1: Full-Bleed Edge-to-Edge State Backdrop (ZERO side gutters) */}
        {backdrop.bg ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-colors duration-300"
            style={{ background: backdrop.bg }}
          />
        ) : (
          <div
            aria-hidden="true"
            className="bw-ribbon-ambient pointer-events-none absolute inset-0"
          />
        )}

        {/* Plane 1.5: Full-Bleed Edge-to-Edge Showcase Accent Wash (ZERO side gutters) */}
        {activeState === "TEAM_SPONSOR_SHOWCASE" && showcaseAccent ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-35 transition-opacity duration-300"
            style={{
              background: `linear-gradient(90deg, ${showcaseAccent} 0%, transparent 48%, transparent 52%, ${showcaseAccent} 100%)`,
            }}
          />
        ) : null}

        {/* Plane 2: Full-Width Floodlight Glow Cones */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: backdrop.glow }}
        />

        {/* Plane 3: Subtle Moving Embossed Texture */}
        <div
          aria-hidden="true"
          className="bw-ribbon-texture pointer-events-none absolute inset-0"
        />

        {/* Plane 3.5: Subtle Stadium Particles (Tournament & BidWar Branding) */}
        {activeState === "TOURNAMENT_BRANDING" || activeState === "BIDWAR_BRANDING" || !activeState ? (
          <div
            aria-hidden="true"
            className="bw-ribbon-particles pointer-events-none absolute inset-0"
          />
        ) : null}

        {/* Outer LED Physical Boundary Rails (edge-to-edge) */}
        <div
          aria-hidden="true"
          className="bw-ribbon-rail-top pointer-events-none absolute inset-x-0 top-0 h-[3cqh] z-30"
          style={backdrop.topRail ? { background: backdrop.topRail, backgroundSize: "200% 100%" } : undefined}
        />
        <div
          aria-hidden="true"
          className="bw-ribbon-rail-bottom pointer-events-none absolute inset-x-0 bottom-0 h-[3cqh] z-30"
          style={backdrop.bottomRail ? { background: backdrop.bottomRail, backgroundSize: "200% 100%" } : undefined}
        />

        {/* Dual Continuous Horizontal Light Sweeps (left-to-right) */}
        <div aria-hidden="true" className="bw-ribbon-sweep z-20" />
        <div aria-hidden="true" className="bw-ribbon-sweep bw-ribbon-sweep-delayed z-20" />

        {/* Isolated P3 Hardware Calibration Pattern (100% full-canvas, outside safe-area) */}
        {calibrationOverlay}

        {/* Single-Line Full-Height Safe-Area Stage */}
        <RibbonRatioContext.Provider value={effectiveRatio}>
          <div className="relative z-10 h-full w-full" style={safeStyle}>
            {children}
          </div>
        </RibbonRatioContext.Provider>
      </div>
    </div>
  );
}
