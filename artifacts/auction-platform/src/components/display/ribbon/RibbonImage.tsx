import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

type LogoSurfaceKind = "transparent-light" | "transparent-dark" | "opaque-white" | "opaque-dark";

const surfaceCache = new Map<string, LogoSurfaceKind>();

/**
 * Non-destructive pixel analysis of a logo image:
 * - Never modifies or mangles image pixels (zero jagged halos).
 * - Detects whether a transparent PNG uses dark ink (needs light broadcast backing)
 *   or bright ink (renders borderless), and whether an opaque image has a white box
 *   (framed cleanly as a rounded broadcast plaque).
 */
async function analyzeLogoSurface(src: string): Promise<LogoSurfaceKind> {
  const cached = surfaceCache.get(src);
  if (cached) return cached;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("CORS or load error"));
    el.src = src;
  });

  const w = Math.min(96, img.naturalWidth || img.width || 0);
  const h = Math.min(96, img.naturalHeight || img.height || 0);
  if (w <= 0 || h <= 0) return "transparent-light";

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "transparent-light";

  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const corners = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4,
  ];

  let transparentCorners = 0;
  let whiteCorners = 0;
  for (const idx of corners) {
    const a = data[idx + 3];
    if (a < 180) {
      transparentCorners++;
    } else if (data[idx] >= 238 && data[idx + 1] >= 238 && data[idx + 2] >= 238) {
      whiteCorners++;
    }
  }

  let kind: LogoSurfaceKind;
  if (transparentCorners >= 2) {
    // Transparent PNG: measure average luminance of visible (non-transparent) pixels
    let lumSum = 0;
    let opaqueCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] >= 120) {
        lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        opaqueCount++;
      }
    }
    const avgLum = opaqueCount > 0 ? lumSum / opaqueCount : 200;
    kind = avgLum < 125 ? "transparent-dark" : "transparent-light";
  } else if (whiteCorners >= 3) {
    kind = "opaque-white";
  } else {
    kind = "opaque-dark";
  }

  surfaceCache.set(src, kind);
  return kind;
}

/**
 * Production-hardened image component for long-running LED displays.
 * Never renders a broken-image icon: gracefully falls back on missing URL or
 * transient CDN/network error, and adapts broadcast framing cleanly for
 * dark-ink transparent PNGs or white-box logos without mangling pixels.
 */
export function RibbonImage({
  src,
  alt,
  className,
  style,
  fallback = null,
  adaptiveLogoPlate = false,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallback?: ReactNode;
  /** When true, frames dark-ink transparent PNGs and white-box logos in a clean broadcast plaque. */
  adaptiveLogoPlate?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [surface, setSurface] = useState<LogoSurfaceKind>("transparent-light");

  useEffect(() => {
    setFailed(false);
    setSurface("transparent-light");

    if (!src || !adaptiveLogoPlate) return;

    let cancelled = false;
    void analyzeLogoSurface(src)
      .then((detected) => {
        if (!cancelled) setSurface(detected);
      })
      .catch(() => {
        // Ignore CORS errors on external hosts and render image directly
      });

    return () => {
      cancelled = true;
    };
  }, [src, adaptiveLogoPlate]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  const needsLightPlaque =
    adaptiveLogoPlate && (surface === "transparent-dark" || surface === "opaque-white");

  if (needsLightPlaque) {
    return (
      <div
        className="flex h-[84cqh] shrink-0 items-center justify-center rounded-md bg-white/95 px-[0.75cqw] py-[5cqh]"
        style={{
          boxShadow: "0 2px 14px rgba(0, 0, 0, 0.45), 0 0 18px rgba(255, 255, 255, 0.25)",
        }}
      >
        <img
          src={src}
          alt={alt}
          className="h-full w-auto max-w-[11cqw] object-contain"
          decoding="async"
          onError={() => setFailed(true)}
        />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
