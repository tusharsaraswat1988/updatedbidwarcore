import { describe, expect, it } from "vitest";
import { SPONSOR_MEDIA_COMPLETION_DISPLAY_MS } from "@workspace/scoring-core";
import { deriveObsPlaybackView, formatPlaybackCountdown } from "../use-obs-sponsor-status";
import type { SponsorMediaSlotDto, SponsorSurfaceReportDto } from "@/lib/sponsor-media-api";

function makeSlot(overrides: Partial<SponsorMediaSlotDto> = {}): SponsorMediaSlotDto {
  return {
    id: 1,
    tournamentId: 10,
    slotNumber: 1,
    title: "Title Commercial",
    assetType: "video",
    broadcastUrl: "https://cdn.example/ad.mp4",
    posterUrl: null,
    durationMs: 15_000,
    fileSizeBytes: 1024,
    mimeType: "video/mp4",
    width: 1920,
    height: 1080,
    hasAudio: true,
    processingStatus: "ready",
    active: true,
    version: 1,
    checksum: "abc",
    errorMessage: null,
    playCount: 3,
    lastPlayedAt: null,
    ...overrides,
  };
}

function makeReport(playback: SponsorSurfaceReportDto["playback"]): SponsorSurfaceReportDto {
  return {
    surface: "obs",
    reportedAt: 10_000,
    slots: [{ slotNumber: 1, version: 1, status: "ready" }],
    playback,
  };
}

describe("deriveObsPlaybackView", () => {
  it("reports offline when OBS surface report is absent", () => {
    const view = deriveObsPlaybackView(null, [makeSlot()], 10_000);
    expect(view.obsOnline).toBe(false);
    expect(view.phase).toBe("idle");
  });

  it("computes remaining countdown and progress while playing", () => {
    const view = deriveObsPlaybackView(
      makeReport({
        status: "playing",
        slotNumber: 1,
        cueId: "cue-12345678",
        startedAt: 10_000,
        durationMs: 15_000,
      }),
      [makeSlot()],
      15_000,
    );
    expect(view.obsOnline).toBe(true);
    expect(view.phase).toBe("playing");
    expect(view.slotTitle).toBe("Title Commercial");
    expect(view.remainingSec).toBe(10);
    expect(view.progressPct).toBe(33);
    expect(formatPlaybackCountdown(view.remainingSec!)).toBe("0:10");
  });

  it("shows ended completion state within window and decays to idle afterwards", () => {
    const report = makeReport({
      status: "ended",
      slotNumber: 1,
      cueId: "cue-12345678",
      endedAt: 20_000,
    });
    const recent = deriveObsPlaybackView(report, [makeSlot()], 25_000);
    expect(recent.phase).toBe("ended");
    expect(recent.slotTitle).toBe("Title Commercial");

    const expired = deriveObsPlaybackView(
      report,
      [makeSlot()],
      20_000 + SPONSOR_MEDIA_COMPLETION_DISPLAY_MS + 1,
    );
    expect(expired.phase).toBe("idle");
  });
});
