import type { CSSProperties, ReactNode } from "react";
import { useStageTheme } from "../v1/StageThemeProvider";
import { WaitingStadiumAtmosphere } from "../waiting-stage-visuals";

export const IPL_CHAMFER_CLIP =
  "polygon(1.15cqw 0, 100% 0, 100% calc(100% - 1.15cqw), calc(100% - 1.15cqw) 100%, 0 100%, 0 1.15cqw)";

export const IPL_CHAMFER_SM_CLIP =
  "polygon(0.55cqw 0, 100% 0, 100% calc(100% - 0.55cqw), calc(100% - 0.55cqw) 100%, 0 100%, 0 0.55cqw)";

/**
 * 3D Stepped Metallic-Silver + Electric-Blue Hybrid Broadcast Bezel (Plane 3).
 * Outer brushed metallic silver rim -> inner recessed electric-blue specular channel
 * -> translucent deep-indigo studio interior so embossed Texture C shows through.
 */
export function IplHybridFrame({
  children,
  className = "",
  innerClassName = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`relative p-[2.5px] min-h-0 min-w-0 shadow-[0_14px_36px_rgba(2,1,16,0.65)] ${className}`}
      style={{
        clipPath: IPL_CHAMFER_CLIP,
        background:
          "linear-gradient(135deg, #F1F5F9 0%, #94A3B8 28%, #E2E8F0 52%, #475569 78%, #CBD5E1 100%)",
        ...style,
      }}
    >
      {/* Inner recessed electric-blue channel */}
      <div
        className="h-full w-full min-h-0 min-w-0 p-[2px]"
        style={{
          clipPath: IPL_CHAMFER_CLIP,
          background:
            "linear-gradient(145deg, rgba(56, 189, 248, 0.82) 0%, rgba(29, 78, 216, 0.9) 50%, rgba(56, 189, 248, 0.65) 100%)",
        }}
      >
        <div
          className={`relative h-full w-full min-h-0 min-w-0 overflow-hidden ${innerClassName}`}
          style={{
            clipPath: IPL_CHAMFER_CLIP,
            background:
              "linear-gradient(165deg, rgba(12, 22, 72, 0.44) 0%, rgba(6, 11, 36, 0.54) 100%)",
            boxShadow:
              "inset 0 1px 0 rgba(255, 255, 255, 0.2), inset 0 0 22px rgba(37, 99, 235, 0.24)",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Full-bleed IPL Style stage surface inside DisplayStageViewport (16:9 canvas).
 * Plane 1: Deep navy / royal-blue stadium horizon + floodlight depth cones +
 * matte-embossed Broadcast Texture C drift + gentle moving light/shadow sweep.
 */
export function IplStageFrame({
  children,
  isWaiting = false,
}: {
  children: ReactNode;
  isWaiting?: boolean;
}) {
  const { theme } = useStageTheme();
  const styleVars = theme.vars as unknown as CSSProperties;
  const patternImage = theme.vars["--led-pattern-image"];

  return (
    <div
      data-led-design-system={theme.designSystem}
      data-led-theme={theme.id}
      className="auction-stage bidwar-led-surface absolute inset-0 overflow-hidden"
      style={{
        ...styleVars,
        backgroundColor: "#060B24",
        backgroundImage:
          "radial-gradient(ellipse 95% 70% at 50% 30%, #13256B 0%, #0B1442 48%, #060B24 100%)",
        color: "var(--stage-text)",
      }}
    >
      {/* Stadium Floodlight Cones */}
      <div
        aria-hidden="true"
        className="ipl-stadium-floodlights pointer-events-none absolute inset-0"
        style={{
          background: [
            "radial-gradient(ellipse 52% 48% at 14% 0%, rgba(56, 189, 248, 0.24) 0%, rgba(37, 99, 235, 0.08) 45%, transparent 72%)",
            "radial-gradient(ellipse 52% 48% at 86% 0%, rgba(59, 130, 246, 0.26) 0%, rgba(37, 99, 235, 0.08) 45%, transparent 72%)",
            "radial-gradient(ellipse 68% 36% at 50% 100%, rgba(249, 115, 22, 0.1) 0%, transparent 68%)",
          ].join(", "),
        }}
      />

      {patternImage ? (
        <>
          <div
            aria-hidden="true"
            className="ipl-signature-texture"
            style={{
              backgroundImage: patternImage,
              backgroundRepeat: "repeat",
              backgroundSize: theme.vars["--led-pattern-size"] ?? "240px 240px",
              opacity: theme.vars["--led-pattern-opacity"] ?? "1",
            }}
          />
          <div aria-hidden="true" className="ipl-signature-sweep" />
        </>
      ) : null}

      {isWaiting ? <WaitingStadiumAtmosphere /> : null}
      {children}
    </div>
  );
}
