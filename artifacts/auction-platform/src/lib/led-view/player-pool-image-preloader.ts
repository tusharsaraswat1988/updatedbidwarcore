import { useEffect, useMemo, useState } from "react";

export type ImagePreloadStatus = "idle" | "loading" | "ready" | "failed";

export type PreloadImageEntry = {
  status: ImagePreloadStatus;
  img: HTMLImageElement | null;
  promise: Promise<ImagePreloadStatus> | null;
  failedAt: number | null;
};

export type PageReadiness = {
  pageIndex: number;
  pendingCount: number;
  readyCount: number;
  failedCount: number;
  totalCount: number;
  /** True when all images on this page are either decoded ("ready") or settled as "failed" (fallback). */
  ready: boolean;
};

export type PoolPreloadProgress = {
  /** True when page 1 is ready to display (either all page-1 images settled or firstPageTimeoutMs elapsed). */
  firstPageReady: boolean;
  /** True only if page 1 unblocked due to firstPageTimeoutMs while some images were still pending. */
  firstPageTimedOut: boolean;
  readyCount: number;
  failedCount: number;
  pendingCount: number;
  totalCount: number;
  pages: PageReadiness[];
};

export const DEFAULT_PRELOAD_CONCURRENCY = 5;
export const DEFAULT_FIRST_PAGE_TIMEOUT_MS = 4_000;
export const DEFAULT_IMAGE_TIMEOUT_MS = 8_000;
export const MAX_REGISTRY_ENTRIES = 300;
export const FAILED_RETRY_COOLDOWN_MS = 30_000;

const imageRegistry = new Map<string, PreloadImageEntry>();

function setRegistryEntry(url: string, entry: PreloadImageEntry): void {
  if (imageRegistry.has(url)) {
    imageRegistry.delete(url);
  }
  imageRegistry.set(url, entry);

  if (imageRegistry.size > MAX_REGISTRY_ENTRIES) {
    for (const [key, candidate] of imageRegistry) {
      if (imageRegistry.size <= MAX_REGISTRY_ENTRIES) break;
      if (candidate.status === "loading") continue;
      if (candidate.img) {
        candidate.img.onload = null;
        candidate.img.onerror = null;
        candidate.img = null;
      }
      imageRegistry.delete(key);
    }
  }
}

/** Returns the current preload status of a URL from the in-memory registry. */
export function getPreloadedImageStatus(url: string): ImagePreloadStatus {
  if (!url) return "idle";
  const entry = imageRegistry.get(url);
  if (!entry) return "idle";
  // Touch on read for LRU ordering when ready
  if (entry.status === "ready") {
    imageRegistry.delete(url);
    imageRegistry.set(url, entry);
  }
  return entry.status;
}

/** Returns true if the URL has been downloaded and decoded in memory. */
export function isPreloadedImageReady(url: string): boolean {
  return Boolean(url) && getPreloadedImageStatus(url) === "ready";
}

/** Returns true if the URL has settled as failed (and should render its fallback). */
export function isPreloadedImageFailed(url: string): boolean {
  return Boolean(url) && getPreloadedImageStatus(url) === "failed";
}

/** Returns the number of entries currently held in the in-memory image registry. */
export function getPreloadedRegistrySize(): number {
  return imageRegistry.size;
}

/** Clears the in-memory image registry (intended for tests or hard resets). */
export function clearPreloadedImageRegistry(): void {
  for (const entry of imageRegistry.values()) {
    if (entry.img) {
      entry.img.onload = null;
      entry.img.onerror = null;
      entry.img = null;
    }
  }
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

/** Computes readiness for a single page from its deduplicated image URLs. */
export function evaluatePageReadiness(
  pageIndex: number,
  pageUrls: readonly string[],
): PageReadiness {
  const unique = deduplicateImageUrls(pageUrls);
  let readyCount = 0;
  let failedCount = 0;
  let pendingCount = 0;

  for (const url of unique) {
    const st = getPreloadedImageStatus(url);
    if (st === "ready") readyCount += 1;
    else if (st === "failed") failedCount += 1;
    else pendingCount += 1;
  }

  return {
    pageIndex,
    pendingCount,
    readyCount,
    failedCount,
    totalCount: unique.length,
    ready: pendingCount === 0,
  };
}

/**
 * Downloads and decodes a single image URL, reusing any in-flight or already-ready entry.
 * Failed entries are retried if `retryFailed` is true or `FAILED_RETRY_COOLDOWN_MS` has elapsed.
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
    if (existing.status === "ready") {
      setRegistryEntry(trimmed, existing);
      return Promise.resolve("ready");
    }
    if (existing.status === "loading" && existing.promise) {
      return existing.promise;
    }
    if (existing.status === "failed") {
      const cooldownElapsed =
        existing.failedAt != null && Date.now() - existing.failedAt >= FAILED_RETRY_COOLDOWN_MS;
      if (!options.retryFailed && !cooldownElapsed) {
        return Promise.resolve("failed");
      }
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
      setRegistryEntry(trimmed, {
        status,
        img: status === "ready" ? img : null,
        promise: null,
        failedAt: status === "failed" ? Date.now() : null,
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

  setRegistryEntry(trimmed, { status: "loading", img, promise, failedAt: null });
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
  pagesUrls?: readonly (readonly string[])[];
  concurrency?: number;
  firstPageTimeoutMs?: number;
  imageTimeoutMs?: number;
  retryFailed?: boolean;
  signal?: AbortSignal;
  onFirstPageReady?: () => void;
  onProgress?: (progress: PoolPreloadProgress) => void;
};

/**
 * Two-phase all-page preloader with per-page readiness tracking:
 * 1. Loads and decodes all first-page images (subject to `firstPageTimeoutMs`).
 * 2. Signals `onFirstPageReady`, then background-preloads remaining pages with controlled concurrency.
 */
export async function preloadPlayerPoolImages(params: PreloadPoolParams): Promise<PoolPreloadProgress> {
  const {
    firstPageUrls,
    remainingUrls,
    pagesUrls,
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
  const effectivePages: readonly (readonly string[])[] =
    pagesUrls && pagesUrls.length > 0
      ? pagesUrls
      : remainingUnique.length > 0
        ? [firstUnique, remainingUnique]
        : [firstUnique];

  let firstPageReady = firstUnique.length === 0;
  let firstPageTimedOut = false;

  const computeProgress = (): PoolPreloadProgress => {
    let readyCount = 0;
    let failedCount = 0;
    let pendingCount = 0;
    for (const u of allUrls) {
      const st = getPreloadedImageStatus(u);
      if (st === "ready") readyCount += 1;
      else if (st === "failed") failedCount += 1;
      else pendingCount += 1;
    }
    const pages = effectivePages.map((urls, idx) => evaluatePageReadiness(idx, urls));
    return {
      firstPageReady,
      firstPageTimedOut,
      readyCount,
      failedCount,
      pendingCount,
      totalCount,
      pages,
    };
  };

  const emitProgress = () => {
    onProgress?.(computeProgress());
  };

  if (firstPageReady) {
    onFirstPageReady?.();
    emitProgress();
  } else {
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let settledAllFirst = false;

    const firstPageAllSettled = runWithConcurrency(
      firstUnique,
      Math.max(concurrency, 6),
      async (url) => {
        await preloadSingleImage(url, { timeoutMs: imageTimeoutMs, retryFailed });
        if (!signal?.aborted) emitProgress();
      },
      signal,
    ).then(() => {
      settledAllFirst = true;
    });

    const timeoutPromise = new Promise<void>((resolve) => {
      timerId = setTimeout(resolve, firstPageTimeoutMs);
    });

    await Promise.race([firstPageAllSettled, timeoutPromise]);
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }

    if (signal?.aborted) {
      return computeProgress();
    }

    firstPageTimedOut = !settledAllFirst;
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

  return computeProgress();
}

function buildSyncProgress(pagesUrls: readonly (readonly string[])[]): PoolPreloadProgress {
  const firstUnique = deduplicateImageUrls(pagesUrls[0] ?? []);
  const firstSet = new Set(firstUnique);
  const remainingUnique = deduplicateImageUrls(pagesUrls.slice(1).flat()).filter(
    (u) => !firstSet.has(u),
  );
  const allUrls = [...firstUnique, ...remainingUnique];
  const pages = pagesUrls.map((urls, idx) => evaluatePageReadiness(idx, urls));
  let readyCount = 0;
  let failedCount = 0;
  let pendingCount = 0;
  for (const u of allUrls) {
    const st = getPreloadedImageStatus(u);
    if (st === "ready") readyCount += 1;
    else if (st === "failed") failedCount += 1;
    else pendingCount += 1;
  }
  return {
    firstPageReady: pages[0]?.ready ?? true,
    firstPageTimedOut: false,
    readyCount,
    failedCount,
    pendingCount,
    totalCount: allUrls.length,
    pages,
  };
}

/**
 * React hook that manages first-page priority loading, background all-page preloading,
 * and per-page readiness tracking. Independent of `pageIndex` so pagination never restarts loading.
 */
export function usePlayerPoolImagePreloader(
  pagesUrlsInput: readonly (readonly string[])[],
): PoolPreloadProgress {
  const pagesUrls = useMemo(
    () => pagesUrlsInput.map((urls) => deduplicateImageUrls(urls)),
    [pagesUrlsInput],
  );
  const signature = useMemo(
    () => pagesUrls.map((urls) => urls.join("\0")).join("||"),
    [pagesUrls],
  );

  const [progress, setProgress] = useState<PoolPreloadProgress>(() => buildSyncProgress(pagesUrls));

  useEffect(() => {
    const controller = new AbortController();
    setProgress(buildSyncProgress(pagesUrls));

    const firstPageUrls = pagesUrls[0] ?? [];
    const remainingUrls = pagesUrls.slice(1).flat();

    void preloadPlayerPoolImages({
      firstPageUrls,
      remainingUrls,
      pagesUrls,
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
