import { useEffect, useMemo, useState } from "react";

export type ImagePreloadStatus = "idle" | "loading" | "ready" | "failed";

export type PreloadImageEntry = {
  status: ImagePreloadStatus;
  img: HTMLImageElement | null;
  promise: Promise<ImagePreloadStatus> | null;
};

export type PoolPreloadProgress = {
  firstPageReady: boolean;
  readyCount: number;
  failedCount: number;
  totalCount: number;
};

export const DEFAULT_PRELOAD_CONCURRENCY = 5;
export const DEFAULT_FIRST_PAGE_TIMEOUT_MS = 4_000;
export const DEFAULT_IMAGE_TIMEOUT_MS = 8_000;

const imageRegistry = new Map<string, PreloadImageEntry>();

/** Returns the current preload status of a URL from the in-memory registry. */
export function getPreloadedImageStatus(url: string): ImagePreloadStatus {
  if (!url) return "idle";
  return imageRegistry.get(url)?.status ?? "idle";
}

/** Returns true if the URL has been downloaded and decoded in memory. */
export function isPreloadedImageReady(url: string): boolean {
  return Boolean(url) && imageRegistry.get(url)?.status === "ready";
}

/** Clears the in-memory image registry (intended for tests or hard resets). */
export function clearPreloadedImageRegistry(): void {
  imageRegistry.clear();
}

/** Deduplicates non-empty URLs while preserving first-seen order. */
export function deduplicateImageUrls(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    const url = raw.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

/**
 * Downloads and decodes a single image URL, reusing any in-flight or already-ready entry.
 * Never throws; resolves to `"ready"` or `"failed"`.
 */
export function preloadSingleImage(
  url: string,
  options: { timeoutMs?: number; retryFailed?: boolean } = {},
): Promise<ImagePreloadStatus> {
  const trimmed = url.trim();
  if (!trimmed) return Promise.resolve("failed");

  const existing = imageRegistry.get(trimmed);
  if (existing) {
    if (existing.status === "ready") return Promise.resolve("ready");
    if (existing.status === "loading" && existing.promise) return existing.promise;
    if (existing.status === "failed" && !options.retryFailed) {
      return Promise.resolve("failed");
    }
  }

  if (typeof Image === "undefined") {
    return Promise.resolve("failed");
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS;
  const img = new Image();
  img.decoding = "async";

  const promise = new Promise<ImagePreloadStatus>((resolve) => {
    let settled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const finish = (status: "ready" | "failed") => {
      if (settled) return;
      settled = true;
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      img.onload = null;
      img.onerror = null;
      imageRegistry.set(trimmed, {
        status,
        img: status === "ready" ? img : null,
        promise: null,
      });
      resolve(status);
    };

    const handleLoaded = () => {
      if (typeof img.decode === "function") {
        img.decode().then(
          () => finish("ready"),
          () => finish(img.naturalWidth > 0 ? "ready" : "failed"),
        );
      } else {
        finish("ready");
      }
    };

    img.onload = handleLoaded;
    img.onerror = () => finish("failed");

    timerId = setTimeout(() => finish("failed"), timeoutMs);
    img.src = trimmed;

    // Handle synchronously cached images in some environments
    if (img.complete && img.naturalWidth > 0) {
      handleLoaded();
    }
  });

  imageRegistry.set(trimmed, { status: "loading", img, promise });
  return promise;
}

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (items.length === 0 || signal?.aborted) return;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (!signal?.aborted) {
      const idx = cursor++;
      if (idx >= items.length) return;
      await worker(items[idx]!);
    }
  });

  await Promise.all(runners);
}

export type PreloadPoolParams = {
  firstPageUrls: readonly string[];
  remainingUrls: readonly string[];
  concurrency?: number;
  firstPageTimeoutMs?: number;
  imageTimeoutMs?: number;
  retryFailed?: boolean;
  signal?: AbortSignal;
  onFirstPageReady?: () => void;
  onProgress?: (progress: PoolPreloadProgress) => void;
};

/**
 * Two-phase all-page preloader:
 * 1. Loads and decodes all first-page images (subject to `firstPageTimeoutMs`).
 * 2. Signals `onFirstPageReady`, then background-preloads remaining pages with controlled concurrency.
 */
export async function preloadPlayerPoolImages(params: PreloadPoolParams): Promise<PoolPreloadProgress> {
  const {
    firstPageUrls,
    remainingUrls,
    concurrency = DEFAULT_PRELOAD_CONCURRENCY,
    firstPageTimeoutMs = DEFAULT_FIRST_PAGE_TIMEOUT_MS,
    imageTimeoutMs = DEFAULT_IMAGE_TIMEOUT_MS,
    retryFailed = false,
    signal,
    onFirstPageReady,
    onProgress,
  } = params;

  const firstUnique = deduplicateImageUrls(firstPageUrls);
  const firstSet = new Set(firstUnique);
  const remainingUnique = deduplicateImageUrls(remainingUrls).filter((u) => !firstSet.has(u));
  const allUrls = [...firstUnique, ...remainingUnique];
  const totalCount = allUrls.length;

  let firstPageReady = firstUnique.length === 0;
  const computeCounts = () => {
    let readyCount = 0;
    let failedCount = 0;
    for (const u of allUrls) {
      const st = getPreloadedImageStatus(u);
      if (st === "ready") readyCount += 1;
      else if (st === "failed") failedCount += 1;
    }
    return { firstPageReady, readyCount, failedCount, totalCount };
  };

  const emitProgress = () => {
    onProgress?.(computeCounts());
  };

  if (firstPageReady) {
    onFirstPageReady?.();
    emitProgress();
  } else {
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const firstPageAllSettled = runWithConcurrency(
      firstUnique,
      Math.max(concurrency, 6),
      async (url) => {
        await preloadSingleImage(url, { timeoutMs: imageTimeoutMs, retryFailed });
        if (!signal?.aborted) emitProgress();
      },
      signal,
    );

    const timeoutPromise = new Promise<void>((resolve) => {
      timerId = setTimeout(resolve, firstPageTimeoutMs);
    });

    await Promise.race([firstPageAllSettled, timeoutPromise]);
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }

    if (signal?.aborted) {
      return computeCounts();
    }

    firstPageReady = true;
    onFirstPageReady?.();
    emitProgress();
  }

  if (!signal?.aborted && remainingUnique.length > 0) {
    await runWithConcurrency(
      remainingUnique,
      concurrency,
      async (url) => {
        await preloadSingleImage(url, { timeoutMs: imageTimeoutMs, retryFailed });
        if (!signal?.aborted) emitProgress();
      },
      signal,
    );
  }

  return computeCounts();
}

/**
 * React hook that manages first-page priority loading and background all-page preloading.
 * Independent of `pageIndex` so pagination never restarts the loading lifecycle.
 */
export function usePlayerPoolImagePreloader(
  firstPageUrlsInput: readonly string[],
  remainingUrlsInput: readonly string[],
): PoolPreloadProgress {
  const firstPageUrls = useMemo(
    () => deduplicateImageUrls(firstPageUrlsInput),
    [firstPageUrlsInput],
  );
  const firstSet = useMemo(() => new Set(firstPageUrls), [firstPageUrls]);
  const remainingUrls = useMemo(
    () => deduplicateImageUrls(remainingUrlsInput).filter((u) => !firstSet.has(u)),
    [remainingUrlsInput, firstSet],
  );
  const allUrls = useMemo(
    () => [...firstPageUrls, ...remainingUrls],
    [firstPageUrls, remainingUrls],
  );
  const signature = useMemo(
    () => `${firstPageUrls.join("\0")}||${remainingUrls.join("\0")}`,
    [firstPageUrls, remainingUrls],
  );

  const allFirstReadySync = firstPageUrls.every((u) => isPreloadedImageReady(u));

  const [progress, setProgress] = useState<PoolPreloadProgress>(() => ({
    firstPageReady: allFirstReadySync,
    readyCount: allUrls.filter((u) => isPreloadedImageReady(u)).length,
    failedCount: 0,
    totalCount: allUrls.length,
  }));

  useEffect(() => {
    const controller = new AbortController();
    const syncReady = firstPageUrls.every((u) => isPreloadedImageReady(u));

    setProgress({
      firstPageReady: syncReady,
      readyCount: allUrls.filter((u) => isPreloadedImageReady(u)).length,
      failedCount: 0,
      totalCount: allUrls.length,
    });

    void preloadPlayerPoolImages({
      firstPageUrls,
      remainingUrls,
      concurrency: DEFAULT_PRELOAD_CONCURRENCY,
      firstPageTimeoutMs: DEFAULT_FIRST_PAGE_TIMEOUT_MS,
      imageTimeoutMs: DEFAULT_IMAGE_TIMEOUT_MS,
      retryFailed: true,
      signal: controller.signal,
      onFirstPageReady: () => {
        if (controller.signal.aborted) return;
        setProgress((prev) => (prev.firstPageReady ? prev : { ...prev, firstPageReady: true }));
      },
      onProgress: (next) => {
        if (controller.signal.aborted) return;
        setProgress(next);
      },
    });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return progress;
}
