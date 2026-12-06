import { useEffect, useState } from "react";
import {
  BROADCAST_CANVAS_HEIGHT,
  BROADCAST_CANVAS_WIDTH,
} from "@/lib/broadcast-canvas/constants";
import { resolveCanvasScale2D } from "@/lib/broadcast-canvas/preview-mode";
import { useBroadcastCanvasPreviewOptional } from "./BroadcastCanvasProvider";

/**
 * Inverse X-scale compensation so circles, faces, badges, and logos stay geometrically
 * true when the 1080×1920 broadcast canvas is compressed horizontally (e.g. 6x3 1:2 or 8x2 1:4).
 */
export function useAspectCompensation(): number {
  const ctx = useBroadcastCanvasPreviewOptional();
  const scaleMode = ctx?.preview.scaleMode ?? "6x3";
  const stretchX = ctx?.preview.stretchX ?? 1;
  const [compX, setCompX] = useState(1);

  useEffect(() => {
    const compute = () => {
      if (typeof window === "undefined") return;
      const { scaleX, scaleY } = resolveCanvasScale2D(
        window.innerWidth,
        window.innerHeight,
        scaleMode,
        BROADCAST_CANVAS_WIDTH,
        BROADCAST_CANVAS_HEIGHT,
        stretchX,
      );
      if (scaleX > 0 && scaleY > 0) {
        const ratio = scaleY / scaleX;
        setCompX(Math.max(0.75, Math.min(1.45, Math.round(ratio * 1000) / 1000)));
      }
    };
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, [scaleMode, stretchX]);

  return compX;
}
