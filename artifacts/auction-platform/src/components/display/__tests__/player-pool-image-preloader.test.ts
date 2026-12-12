import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cldUrl } from "@/lib/cloudinary";
import {
  clearPreloadedImageRegistry,
  deduplicateImageUrls,
  getPreloadedImageStatus,
  isPreloadedImageReady,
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
    await promise;
  });
});
