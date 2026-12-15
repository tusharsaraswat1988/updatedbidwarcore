import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

const processedLogoCache = new Map<string, string>();

function isNearWhite(r: number, g: number, b: number, a: number, threshold = 238): boolean {
  return a >= 240 && r >= threshold && g >= threshold && b >= threshold;
}

/**
 * Edge-connected flood-fill that removes solid white backgrounds from logos
 * while leaving already-transparent PNGs and interior white details untouched.
 */
async function removeExteriorWhiteBackground(src: string): Promise<string> {
  const cached = processedLogoCache.get(src);
  if (cached) return cached;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("CORS or load error"));
    el.src = src;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return src;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return src;

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Check 4 corners: if ANY corner is already transparent, keep original image untouched.
  const corners = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4,
  ];
  for (const idx of corners) {
    if (data[idx + 3] < 200) {
      processedLogoCache.set(src, src);
      return src;
    }
  }

  // Only proceed if at least 3 of 4 corners are opaque near-white.
  let whiteCornerCount = 0;
  for (const idx of corners) {
    if (isNearWhite(data[idx], data[idx + 1], data[idx + 2], data[idx + 3], 240)) {
      whiteCornerCount++;
    }
  }
  if (whiteCornerCount < 3) {
    processedLogoCache.set(src, src);
    return src;
  }

  // BFS flood-fill from all 4 borders
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const pos = y * w + x;
    if (visited[pos]) return;
    const i = pos * 4;
    if (isNearWhite(data[i], data[i + 1], data[i + 2], data[i + 3], 232)) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(w - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const i = pos * 4;
    data[i + 3] = 0;

    const x = pos % w;
    const y = (pos - x) / w;
    if (x > 0) tryEnqueue(x - 1, y);
    if (x + 1 < w) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y + 1 < h) tryEnqueue(x, y + 1);
  }

  ctx.putImageData(imageData, 0, 0);
  const outUrl = await new Promise<string>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(src);
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, "image/png");
  });

  processedLogoCache.set(src, outUrl);
  return outUrl;
}

/**
 * Production-hardened image component for long-running LED displays.
 * Never renders a broken-image icon: gracefully falls back on missing URL or
 * transient CDN/network error, and resets cleanly whenever `src` changes.
 */
export function RibbonImage({
  src,
  alt,
  className,
  style,
  fallback = null,
  removeWhiteBg = false,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallback?: ReactNode;
  /** When true, strips solid exterior white box backgrounds if the image lacks transparency. */
  removeWhiteBg?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string | null | undefined>(src);

  useEffect(() => {
    setFailed(false);
    setResolvedSrc(src);

    if (!src || !removeWhiteBg) return;

    let cancelled = false;
    void removeExteriorWhiteBackground(src)
      .then((nextUrl) => {
        if (!cancelled) setResolvedSrc(nextUrl);
      })
      .catch(() => {
        // Fallback silently to original src (e.g. if external host blocks CORS)
      });

    return () => {
      cancelled = true;
    };
  }, [src, removeWhiteBg]);

  if (!resolvedSrc || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      className={className}
      style={style}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
