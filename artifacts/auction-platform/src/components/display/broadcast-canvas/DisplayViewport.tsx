import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  BROADCAST_CANVAS_HEIGHT,
  BROADCAST_CANVAS_WIDTH,
} from "@/lib/broadcast-canvas/constants";
import { useCanvasScale } from "@/lib/broadcast-canvas/use-canvas-scale";
import type { LedHardwareOverride } from "@/lib/led-hardware-config";
import { useBroadcastCanvasPreview } from "./BroadcastCanvasProvider";

/**
 * Fills the browser viewport and positions/scales the 1080×1920 Side LED canvas.
 *
 * P3.8 Sharpness & Native Rendering:
 * - Uses integer pixel offsets (no `-50%` half-pixel centering blur).
 * - When scaleX === 1 && scaleY === 1 (e.g. native 1080×1920), omits `transform`
 *   completely so the browser renders 1:1 without GPU texture resampling.
 * - When `?w=...&h=...` or `?mapping=native|top-left` is provided, pins to top-left
 *   (or `offsetX, offsetY`) and uses CSS `zoom` for uniform scaling so Chromium
 *   re-rasterizes text & SVGs directly at the physical LED pixel grid.
 */
export function DisplayViewport({
  children,
  hardware,
  panelLabel,
}: {
  children: ReactNode;
  hardware?: LedHardwareOverride;
  panelLabel?: "player" | "sponsors";
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const { preview } = useBroadcastCanvasPreview();
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
    w: typeof window !== "undefined" ? window.innerWidth : BROADCAST_CANVAS_WIDTH,
    h: typeof window !== "undefined" ? window.innerHeight : BROADCAST_CANVAS_HEIGHT,
  });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      setViewportSize({
        w: el.clientWidth || window.innerWidth,
        h: el.clientHeight || window.innerHeight,
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  const { scaleX: presetScaleX, scaleY: presetScaleY } = useCanvasScale(
    viewportRef,
    preview.scaleMode,
    BROADCAST_CANVAS_WIDTH,
    BROADCAST_CANVAS_HEIGHT,
    preview.stretchX,
  );

  const hasExplicitPixels =
    hardware?.pixelWidth != null &&
    hardware.pixelWidth > 0 &&
    hardware?.pixelHeight != null &&
    hardware.pixelHeight > 0;
  const mapping = hardware?.mappingMode ?? "contain";
  const isNativeOrTopLeft = mapping === "native" || mapping === "top-left";
  const p3Crisp = hardware?.p3CrispMode !== false;

  let scalerStyle: CSSProperties;

  if (isNativeOrTopLeft) {
    const targetW = hasExplicitPixels ? hardware!.pixelWidth! : viewportSize.w;
    const targetH = hasExplicitPixels ? hardware!.pixelHeight! : viewportSize.h;
    const uniformScale = Math.min(
      targetW / BROADCAST_CANVAS_WIDTH,
      targetH / BROADCAST_CANVAS_HEIGHT,
    );
    const isOneToOne = Math.abs(uniformScale - 1) < 0.001;
    const offsetX = Math.round(hardware?.offsetX ?? 0);
    const offsetY = Math.round(hardware?.offsetY ?? 0);

    scalerStyle = {
      width: BROADCAST_CANVAS_WIDTH,
      height: BROADCAST_CANVAS_HEIGHT,
      left: `${offsetX}px`,
      top: `${offsetY}px`,
      transformOrigin: "top left",
      // CSS `zoom` re-rasterizes vector text & SVGs at the target pixel grid
      // instead of downsampling a 1080x1920 GPU texture.
      ...(isOneToOne ? {} : { zoom: uniformScale }),
    };
  } else {
    const isOneToOne =
      Math.abs(presetScaleX - 1) < 0.001 && Math.abs(presetScaleY - 1) < 0.001;
    const scaledW = BROADCAST_CANVAS_WIDTH * presetScaleX;
    const scaledH = BROADCAST_CANVAS_HEIGHT * presetScaleY;
    const leftPx = Math.round((viewportSize.w - scaledW) / 2);
    const topPx = Math.round((viewportSize.h - scaledH) / 2);
    const isUniform = Math.abs(presetScaleX - presetScaleY) < 0.001;

    scalerStyle = {
      width: BROADCAST_CANVAS_WIDTH,
      height: BROADCAST_CANVAS_HEIGHT,
      left: `${leftPx}px`,
      top: `${topPx}px`,
      transformOrigin: "top left",
      ...(isOneToOne
        ? {}
        : isUniform
          ? { zoom: presetScaleX }
          : { transform: `scale(${presetScaleX}, ${presetScaleY})` }),
    };
  }

  return (
    <div
      ref={viewportRef}
      className="display-viewport"
      data-led-display={panelLabel ? `side-${panelLabel}` : "side"}
      data-led-mapping={mapping}
      data-led-p3={p3Crisp ? "true" : "false"}
      data-led-resolution={
        hasExplicitPixels
          ? `${hardware!.pixelWidth}x${hardware!.pixelHeight}`
          : `${viewportSize.w}x${viewportSize.h}`
      }
    >
      <div className="display-canvas-scaler" style={scalerStyle}>
        {children}
      </div>
    </div>
  );
}
