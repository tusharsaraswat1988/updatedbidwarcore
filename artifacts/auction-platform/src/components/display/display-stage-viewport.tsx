import type { CSSProperties, ReactNode } from "react";
import type { LedHardwareOverride } from "@/lib/led-hardware-config";

/** Contain the 16:9 LED canvas inside the viewport without cropping. */
export const DISPLAY_STAGE_SIZE_STYLE: CSSProperties = {
  width: "min(100vw, calc(100vh * 16 / 9))",
  height: "min(100vh, calc(100vw * 9 / 16))",
};

function resolveStageStyle(hardware?: LedHardwareOverride): {
  stageStyle: CSSProperties;
  isTopLeft: boolean;
} {
  const hasExplicitPixels =
    hardware?.pixelWidth != null &&
    hardware.pixelWidth > 0 &&
    hardware?.pixelHeight != null &&
    hardware.pixelHeight > 0;
  const mapping = hardware?.mappingMode ?? "contain";

  if (hasExplicitPixels) {
    const w = hardware!.pixelWidth!;
    const h = hardware!.pixelHeight!;
    const ratio = w / h;

    if (mapping === "top-left" || mapping === "native") {
      return {
        isTopLeft: true,
        stageStyle: {
          position: "fixed",
          top: `${hardware?.offsetY ?? 0}px`,
          left: `${hardware?.offsetX ?? 0}px`,
          width: `${w}px`,
          height: `${h}px`,
        },
      };
    }

    if (mapping === "stretch") {
      return {
        isTopLeft: true,
        stageStyle: {
          position: "fixed",
          top: 0,
          left: 0,
          width: "100vw",
          height: "100vh",
        },
      };
    }

    // Contain within viewport using the display's own hardware aspect ratio (never upscaling past w×h)
    return {
      isTopLeft: false,
      stageStyle: {
        width: `min(100vw, ${w}px, calc(100vh * ${ratio}), calc(${h}px * ${ratio}))`,
        height: `min(100vh, ${h}px, calc(100vw / ${ratio}), calc(${w}px / ${ratio}))`,
      },
    };
  }

  if (mapping === "native" || mapping === "top-left" || mapping === "stretch") {
    return {
      isTopLeft: true,
      stageStyle: {
        position: "fixed",
        top: `${hardware?.offsetY ?? 0}px`,
        left: `${hardware?.offsetX ?? 0}px`,
        width: "100vw",
        height: "100vh",
      },
    };
  }

  return { isTopLeft: false, stageStyle: DISPLAY_STAGE_SIZE_STYLE };
}

/**
 * Centers the broadcast stage (or pins 1:1 top-left when hardware pixel dimensions
 * or native mapping are configured) and keeps all chrome inside the same canvas.
 */
export function DisplayStageViewport({
  children,
  hardware,
}: {
  children: ReactNode;
  hardware?: LedHardwareOverride;
}) {
  const { stageStyle, isTopLeft } = resolveStageStyle(hardware);
  const p3Crisp = hardware?.p3CrispMode !== false;

  return (
    <div
      className={`fixed inset-0 overflow-hidden bg-black ${
        isTopLeft ? "block" : "flex items-center justify-center"
      }`}
      data-led-display="main"
      data-led-mapping={hardware?.mappingMode ?? "contain"}
      data-led-p3={p3Crisp ? "true" : "false"}
      data-led-resolution={
        hardware?.pixelWidth && hardware?.pixelHeight
          ? `${hardware.pixelWidth}x${hardware.pixelHeight}`
          : "viewport"
      }
    >
      <div
        className="@container/stage relative isolate overflow-hidden"
        style={{
          ...stageStyle,
          containerType: "size",
          ...(p3Crisp
            ? {
                WebkitFontSmoothing: "antialiased",
                textRendering: "optimizeLegibility",
                fontSynthesis: "none",
              }
            : {}),
        }}
      >
        {children}
      </div>
    </div>
  );
}
