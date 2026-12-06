import { useEffect, useState } from "react";

export type SponsorLogoSurface = "dark-ready" | "light-card";

export type SponsorLogoMeta = {
  src: string;
  surface: SponsorLogoSurface;
  aspectRatio: number;
};

const cropCache = new Map<string, string>();
const metaCache = new Map<string, SponsorLogoMeta>();

function scanLogoPerimeter(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  threshold: number,
): { top: number; bottom: number; left: number; right: number } {
  let top = 0;
  let bottom = h;
  let left = 0;
  let right = w;

  const isBlankAt = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    const a = data[idx + 3];
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    return a < 15 || (r > threshold && g > threshold && b > threshold);
  };

  topLoop: for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isBlankAt(x, y)) {
        top = Math.max(0, y - 4);
        break topLoop;
      }
    }
  }

  botLoop: for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      if (!isBlankAt(x, y)) {
        bottom = Math.min(h, y + 5);
        break botLoop;
      }
    }
  }

  leftLoop: for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (!isBlankAt(x, y)) {
        left = Math.max(0, x - 4);
        break leftLoop;
      }
    }
  }

  rightLoop: for (let x = w - 1; x >= 0; x--) {
    for (let y = 0; y < h; y++) {
      if (!isBlankAt(x, y)) {
        right = Math.min(w, x + 5);
        break rightLoop;
      }
    }
  }

  return { top, bottom, left, right };
}

function classifySurface(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  bounds: { top: number; bottom: number; left: number; right: number },
): SponsorLogoSurface {
  let transparentCount = 0;
  let nearWhiteCount = 0;
  let darkInkCount = 0;
  let sampled = 0;

  const stepX = Math.max(1, Math.floor((bounds.right - bounds.left) / 36));
  const stepY = Math.max(1, Math.floor((bounds.bottom - bounds.top) / 36));

  for (let y = bounds.top; y < bounds.bottom; y += stepY) {
    for (let x = bounds.left; x < bounds.right; x += stepX) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3];
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      sampled++;
      if (a < 32) {
        transparentCount++;
      } else {
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum > 236) nearWhiteCount++;
        else if (lum < 95) darkInkCount++;
      }
    }
  }

  if (sampled === 0) return "light-card";
  const transparentRatio = transparentCount / sampled;
  const whiteRatio = nearWhiteCount / sampled;
  const darkInkRatio = darkInkCount / sampled;

  // Transparent PNGs without heavy dark-ink-only strokes look sharp on dark obsidian glass.
  if (transparentRatio > 0.12 && darkInkRatio < 0.22) {
    return "dark-ready";
  }
  // Opaque bright white backgrounds or dark-ink transparent logos need a pearl mount for readability.
  if (whiteRatio > 0.2 || darkInkRatio >= 0.22) {
    return "light-card";
  }
  return "dark-ready";
}

/**
 * Analyzes and trims excess white/transparent margins from a sponsor logo URL.
 * Returns cropped URL (when CORS permits), aspect ratio, and dark/light stage surface hint.
 */
export async function analyzeSponsorLogo(
  url: string,
  threshold = 240,
): Promise<SponsorLogoMeta> {
  const fallback: SponsorLogoMeta = {
    src: url,
    surface: "light-card",
    aspectRatio: 1.4,
  };
  if (!url || typeof window === "undefined") return fallback;
  const cached = metaCache.get(url);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;

    const timeout = setTimeout(() => {
      metaCache.set(url, fallback);
      resolve(fallback);
    }, 2500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) {
          metaCache.set(url, fallback);
          resolve(fallback);
          return;
        }

        const rawAspect = Math.max(0.45, Math.min(3.4, w / h));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          const meta: SponsorLogoMeta = { src: url, surface: "light-card", aspectRatio: rawAspect };
          metaCache.set(url, meta);
          resolve(meta);
          return;
        }

        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, w, h);
        const bounds = scanLogoPerimeter(imgData.data, w, h, threshold);

        const cropW = Math.max(1, bounds.right - bounds.left);
        const cropH = Math.max(1, bounds.bottom - bounds.top);
        const croppedAspect = Math.max(0.45, Math.min(3.4, cropW / cropH));
        const surface = classifySurface(imgData.data, w, h, bounds);

        if (cropW >= w * 0.96 && cropH >= h * 0.96) {
          const meta: SponsorLogoMeta = { src: url, surface, aspectRatio: rawAspect };
          cropCache.set(url, url);
          metaCache.set(url, meta);
          resolve(meta);
          return;
        }

        const outCanvas = document.createElement("canvas");
        outCanvas.width = cropW;
        outCanvas.height = cropH;
        const outCtx = outCanvas.getContext("2d");
        if (!outCtx) {
          const meta: SponsorLogoMeta = { src: url, surface, aspectRatio: rawAspect };
          metaCache.set(url, meta);
          resolve(meta);
          return;
        }

        outCtx.drawImage(canvas, bounds.left, bounds.top, cropW, cropH, 0, 0, cropW, cropH);
        const croppedUrl = outCanvas.toDataURL("image/png");
        const meta: SponsorLogoMeta = {
          src: croppedUrl,
          surface,
          aspectRatio: croppedAspect,
        };
        cropCache.set(url, croppedUrl);
        metaCache.set(url, meta);
        resolve(meta);
      } catch {
        const ratio =
          img.naturalWidth && img.naturalHeight
            ? Math.max(0.45, Math.min(3.4, img.naturalWidth / img.naturalHeight))
            : 1.4;
        const meta: SponsorLogoMeta = { src: url, surface: "light-card", aspectRatio: ratio };
        cropCache.set(url, url);
        metaCache.set(url, meta);
        resolve(meta);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      metaCache.set(url, fallback);
      resolve(fallback);
    };
  });
}

/**
 * Trims excess white or transparent bounding box margins from an image URL.
 * Scans perimeter pixels and extracts the tight bounding box of actual logo glyphs.
 * Fallbacks gracefully to the original URL if CORS prevents canvas access.
 */
export async function autoCropSponsorLogo(url: string, threshold = 240): Promise<string> {
  if (!url || typeof window === "undefined") return url;
  if (cropCache.has(url)) return cropCache.get(url)!;
  const meta = await analyzeSponsorLogo(url, threshold);
  return meta.src;
}

/**
 * React hook that returns the auto-cropped logo URL.
 * Yields original URL instantly while background crop computation executes.
 */
export function useAutoCroppedLogo(rawUrl: string | undefined): string | undefined {
  const [cropped, setCropped] = useState<string | undefined>(() => {
    if (!rawUrl) return undefined;
    return cropCache.get(rawUrl) || rawUrl;
  });

  useEffect(() => {
    if (!rawUrl) {
      setCropped(undefined);
      return;
    }

    if (cropCache.has(rawUrl)) {
      setCropped(cropCache.get(rawUrl));
      return;
    }

    let active = true;
    autoCropSponsorLogo(rawUrl).then((res) => {
      if (active) setCropped(res);
    });

    return () => {
      active = false;
    };
  }, [rawUrl]);

  return cropped;
}

/**
 * React hook returning cropped source, dark/light surface recommendation, and aspect ratio.
 */
export function useSponsorLogoMeta(rawUrl: string | undefined): SponsorLogoMeta | undefined {
  const [meta, setMeta] = useState<SponsorLogoMeta | undefined>(() => {
    if (!rawUrl) return undefined;
    return metaCache.get(rawUrl) ?? { src: rawUrl, surface: "light-card", aspectRatio: 1.4 };
  });

  useEffect(() => {
    if (!rawUrl) {
      setMeta(undefined);
      return;
    }

    const cached = metaCache.get(rawUrl);
    if (cached) {
      setMeta(cached);
      return;
    }

    let active = true;
    analyzeSponsorLogo(rawUrl).then((res) => {
      if (active) setMeta(res);
    });

    return () => {
      active = false;
    };
  }, [rawUrl]);

  return meta;
}
