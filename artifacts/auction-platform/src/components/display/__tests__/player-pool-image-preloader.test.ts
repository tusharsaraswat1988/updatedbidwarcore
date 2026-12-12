import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cldUrl } from "@/lib/cloudinary";
import {
  clearPreloadedImageRegistry,
  deduplicateImageUrls,
  evaluatePageReadiness,
  getPreloadedImageStatus,
  getPreloadedRegistrySize,
  isPreloadedImageFailed,
  isPreloadedImageReady,
  MAX_REGISTRY_ENTRIES,
  preloadPlayerPoolImages,
  preloadSingleImage,
} from "@/lib/led-view/player-pool-image-preloader";

type MockImgBehavior = {
  delayMs?: number;
  shouldFail?: boolean;
  decodeReject?: boolean;
};

function installMockImage(behaviorByUrl: Record<string, MockImgBehavior>) {
  const requestedUrls: string[] = [];
  let activeCount = 0;
  let maxConcurrent = 0;

  class MockImage {
    decoding = "async";
    naturalWidth = 320;
    complete = false;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private _src = "";

    get src() {
      return this._src;
    }

    set src(value: string) {
      this._src = value;
      requestedUrls.push(value);
      const cfg = behaviorByUrl[value] ?? {};
      activeCount += 1;
      if (activeCount > maxConcurrent) maxConcurrent = activeCount;

      setTimeout(() => {
        activeCount -= 1;
        if (cfg.shouldFail) {
          this.naturalWidth = 0;
          this.complete = true;
          this.onerror?.();
        } else {
          this.naturalWidth = 320;
          this.complete = true;
          this.onload?.();
        }
      }, cfg.delayMs ?? 5);
    }

    decode() {
      const cfg = behaviorByUrl[this._src] ?? {};
      if (cfg.decodeReject) {
        return Promise.reject(new Error("decode failed"));
      }
      return Promise.resolve();
    }
  }

  vi.stubGlobal("Image", MockImage);
  return {
    requestedUrls,
    getMaxConcurrent: () => maxConcurrent,
  };
}

describe("player-pool-image-preloader", () => {
  beforeEach(() => {
    clearPreloadedImageRegistry();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("generates crisp 320x480 poolPortrait Cloudinary URLs and passes non-Cloudinary URLs through", () => {
    const raw = "https://res.cloudinary.com/dja0upxxe/image/upload/v1782546923/bidwar/player1.jpg";
    expect(cldUrl(raw, "poolPortrait")).toBe(
      "https://res.cloudinary.com/dja0upxxe/image/upload/w_320,h_480,c_fill,g_face,f_auto,q_auto:good/v1782546923/bidwar/player1.jpg",
    );
    expect(cldUrl("/assets/players/top-1.png", "poolPortrait")).toBe("/assets/players/top-1.png");
  });

  it("deduplicates URLs while preserving order", () => {
    expect(deduplicateImageUrls(["a", " ", "b", "a", "", "c", "b"])).toEqual(["a", "b", "c"]);
  });

  it("loads first page before remaining pages, enforces concurrency, and continues past failures", async () => {
    const firstPage = Array.from({ length: 12 }, (_, i) => `https://cdn.example/p1-${i}.jpg`);
    const remaining = Array.from({ length: 24 }, (_, i) => `https://cdn.example/p2-${i}.jpg`);
    const tracker = installMockImage({
      "https://cdn.example/p2-3.jpg": { shouldFail: true },
      "https://cdn.example/p1-2.jpg": { decodeReject: true },
    });

    let firstPageReadyAtRequestCount = -1;
    const result = await preloadPlayerPoolImages({
      firstPageUrls: firstPage,
      remainingUrls: remaining,
      concurrency: 5,
      firstPageTimeoutMs: 2_000,
      onFirstPageReady: () => {
        firstPageReadyAtRequestCount = tracker.requestedUrls.length;
      },
    });

    // First page (12) must complete before any remaining page requests start
    expect(firstPageReadyAtRequestCount).toBe(12);
    expect(tracker.requestedUrls.length).toBe(36);
    expect(tracker.getMaxConcurrent()).toBeLessThanOrEqual(6);
    expect(result.firstPageReady).toBe(true);
    expect(result.totalCount).toBe(36);
    expect(result.failedCount).toBe(1);
    expect(result.readyCount).toBe(35);
    expect(isPreloadedImageReady("https://cdn.example/p1-2.jpg")).toBe(true);
    expect(getPreloadedImageStatus("https://cdn.example/p2-3.jpg")).toBe("failed");

    // Re-preloading an already-ready URL does not trigger another Image request
    const beforeCount = tracker.requestedUrls.length;
    const status = await preloadSingleImage("https://cdn.example/p1-0.jpg");
    expect(status).toBe("ready");
    expect(tracker.requestedUrls.length).toBe(beforeCount);
  });

  it("unblocks first page display when firstPageTimeoutMs expires", async () => {
    installMockImage({
      "https://cdn.example/slow.jpg": { delayMs: 5_000 },
      "https://cdn.example/fast.jpg": { delayMs: 5 },
    });

    let firstReady = false;
    const controller = new AbortController();
    const promise = preloadPlayerPoolImages({
      firstPageUrls: ["https://cdn.example/slow.jpg", "https://cdn.example/fast.jpg"],
      remainingUrls: [],
      firstPageTimeoutMs: 50,
      imageTimeoutMs: 100,
      signal: controller.signal,
      onFirstPageReady: () => {
        firstReady = true;
      },
    });

    await new Promise((r) => setTimeout(r, 80));
    expect(firstReady).toBe(true);
    controller.abort();
    const settled = await promise;
    expect(settled.firstPageTimedOut).toBe(true);
    expect(settled.readyCount).toBe(1);
    expect(isPreloadedImageReady("https://cdn.example/slow.jpg")).toBe(false);
  });

  it("preloads a full 96-player (8 pages x 12) Cloudinary dataset with per-page readiness and team logos", async () => {
    const teamLogos = Array.from(
      { length: 8 },
      (_, t) =>
        `https://res.cloudinary.com/dja0upxxe/image/upload/v178000000${t}/bidwar/team_${t}.png`,
    );
    const players96 = Array.from({ length: 96 }, (_, i) => ({
      id: String(i + 1),
      portrait: `https://res.cloudinary.com/dja0upxxe/image/upload/v17825469${String(i).padStart(2, "0")}/bidwar/player_${i + 1}.jpg`,
      teamLogo: i % 3 === 0 ? teamLogos[i % teamLogos.length]! : null,
    }));

    const pagesUrls: string[][] = Array.from({ length: 8 }, () => []);
    for (let i = 0; i < players96.length; i += 1) {
      const pageIdx = Math.floor(i / 12);
      pagesUrls[pageIdx]!.push(cldUrl(players96[i]!.portrait, "poolPortrait"));
      if (players96[i]!.teamLogo) {
        pagesUrls[pageIdx]!.push(cldUrl(players96[i]!.teamLogo, "teamLogo"));
      }
    }

    // Include one broken portrait on page 3 (index 2) to verify failure isolation
    const brokenUrl = cldUrl(players96[27]!.portrait, "poolPortrait");
    const tracker = installMockImage({
      [brokenUrl]: { shouldFail: true, delayMs: 5 },
    });

    const page2Snapshots: boolean[] = [];
    const result = await preloadPlayerPoolImages({
      firstPageUrls: pagesUrls[0]!,
      remainingUrls: pagesUrls.slice(1).flat(),
      pagesUrls,
      concurrency: 5,
      firstPageTimeoutMs: 4_000,
      onProgress: (p) => {
        if (p.pages[1]) page2Snapshots.push(p.pages[1].ready);
      },
    });

    // 96 unique portraits + 8 unique team logos = 104 unique URLs
    expect(result.totalCount).toBe(104);
    expect(tracker.requestedUrls.length).toBe(104);
    expect(result.firstPageReady).toBe(true);
    expect(result.firstPageTimedOut).toBe(false);
    expect(result.failedCount).toBe(1);
    expect(result.readyCount).toBe(103);
    expect(result.pendingCount).toBe(0);

    // Every page 0..7 must be marked ready (including page 2 with 1 failed image)
    expect(result.pages).toHaveLength(8);
    for (let p = 0; p < 8; p += 1) {
      expect(result.pages[p]!.ready).toBe(true);
      expect(result.pages[p]!.pendingCount).toBe(0);
    }
    expect(result.pages[2]!.failedCount).toBe(1);
    expect(isPreloadedImageFailed(brokenUrl)).toBe(true);
    expect(page2Snapshots).toContain(false);
    expect(page2Snapshots[page2Snapshots.length - 1]).toBe(true);
  });

  it("caps in-memory image registry at MAX_REGISTRY_ENTRIES to prevent unbounded memory growth", async () => {
    installMockImage({});
    const urls = Array.from(
      { length: MAX_REGISTRY_ENTRIES + 25 },
      (_, i) => `https://cdn.example/bulk-${i}.jpg`,
    );

    await preloadPlayerPoolImages({
      firstPageUrls: urls.slice(0, 12),
      remainingUrls: urls.slice(12),
      concurrency: 10,
    });

    expect(getPreloadedRegistrySize()).toBe(MAX_REGISTRY_ENTRIES);
    // Page readiness helper still works accurately
    const pageCheck = evaluatePageReadiness(0, urls.slice(-12));
    expect(pageCheck.ready).toBe(true);
  });

  it("allows retrying a failed image when retryFailed is true", async () => {
    const url = "https://cdn.example/flaky.jpg";
    installMockImage({ [url]: { shouldFail: true } });
    expect(await preloadSingleImage(url)).toBe("failed");
    expect(isPreloadedImageFailed(url)).toBe(true);

    // Recover on retry
    installMockImage({ [url]: { shouldFail: false } });
    expect(await preloadSingleImage(url, { retryFailed: true })).toBe("ready");
    expect(isPreloadedImageReady(url)).toBe(true);
  });
});
