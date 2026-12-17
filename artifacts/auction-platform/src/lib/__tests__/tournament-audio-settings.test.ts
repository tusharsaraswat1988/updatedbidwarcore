import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { deriveAuctionDisplayMode } from "@/lib/auction-display-status";
import {
  buildSoldAudioKey,
  extractDisplayCountdownAudioState,
  resolveTournamentAudioSettings,
} from "@/lib/tournament-audio-settings";

const SRC_ROOT = path.resolve(__dirname, "../..");

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(SRC_ROOT, relPath), "utf8");
}

describe("Tournament Auction Settings Audio Resolution & IPL Theme Coverage", () => {
  it("returns null when tournament record is unavailable", () => {
    expect(resolveTournamentAudioSettings(null)).toBeNull();
    expect(resolveTournamentAudioSettings(undefined)).toBeNull();
  });

  it("resolves soldSoundEnabled, custom soldSoundUrl, and soldSoundVolume from Auction Settings", () => {
    const resolved = resolveTournamentAudioSettings({
      audioEnabled: true,
      masterVolume: 90,
      soldSoundEnabled: false,
      soldSoundUrl: "https://cdn.example.com/custom-sold.mp3",
      soldSoundVolume: 65,
      countdownSoundEnabled: true,
      countdownSoundUrl: null,
      countdownSoundVolume: 55,
      breakEndMusicEnabled: true,
      breakEndMusicUrl: "https://cdn.example.com/break.mp3",
      breakEndMusicVolume: 40,
      platformAudioDefaults: {
        countdownSoundUrl: "https://cdn.example.com/default-tick.mp3",
        soldSoundUrl: "https://cdn.example.com/default-sold.mp3",
        breakEndMusicUrl: null,
      },
    });

    expect(resolved).toEqual({
      audioEnabled: true,
      masterVolume: 90,
      countdownSoundEnabled: true,
      countdownSoundUrl: "https://cdn.example.com/default-tick.mp3",
      countdownSoundVolume: 55,
      soldSoundEnabled: false,
      soldSoundUrl: "https://cdn.example.com/custom-sold.mp3",
      soldSoundVolume: 65,
      breakEndMusicEnabled: true,
      breakEndMusicUrl: "https://cdn.example.com/break.mp3",
      breakEndMusicVolume: 40,
    });
  });

  it("falls back to platformAudioDefaults.soldSoundUrl when tournament soldSoundUrl is unset", () => {
    const resolved = resolveTournamentAudioSettings({
      soldSoundEnabled: true,
      soldSoundUrl: null,
      soldSoundVolume: 85,
      platformAudioDefaults: {
        countdownSoundUrl: null,
        soldSoundUrl: "https://cdn.example.com/platform-sold.mp3",
        breakEndMusicUrl: null,
      },
    });

    expect(resolved?.soldSoundEnabled).toBe(true);
    expect(resolved?.soldSoundUrl).toBe("https://cdn.example.com/platform-sold.mp3");
    expect(resolved?.soldSoundVolume).toBe(85);
  });

  it("builds unique non-empty soldKey only during sold phase or derived sold state", () => {
    const liveMode = deriveAuctionDisplayMode({ status: "active" });
    expect(buildSoldAudioKey(liveMode, { soldPlayersCount: 3 })).toBe("");

    const soldMode = deriveAuctionDisplayMode({
      status: "active",
      lastAction: "SOLD: Player A to Lions for ₹50,00,000",
      outcome: {
        type: "sold",
        playerId: 12,
        playerName: "Player A",
        teamName: "Lions",
        amount: 5000000,
      },
    });

    expect(buildSoldAudioKey(soldMode, { soldPlayersCount: 4 })).toBe(
      "SOLD: Player A to Lions for ₹50,00,000:4",
    );
    expect(buildSoldAudioKey(soldMode, { soldPlayersCount: 5 })).toBe(
      "SOLD: Player A to Lions for ₹50,00,000:5",
    );

    // Fallback when LED derivedState enters sold before outcome text arrives
    expect(buildSoldAudioKey(liveMode, { soldPlayersCount: 2 }, "sold")).toBe("2");
  });

  it("extracts display countdown audio metadata cleanly", () => {
    expect(
      extractDisplayCountdownAudioState({
        displayCountdown: {
          type: "break",
          endsAt: "2026-12-17T10:00:00.000Z",
          musicMuted: true,
        },
      }),
    ).toEqual({
      displayCountdownType: "break",
      displayCountdownEndsAt: "2026-12-17T10:00:00.000Z",
      displayCountdownMusicMuted: true,
    });

    expect(extractDisplayCountdownAudioState(null)).toEqual({
      displayCountdownType: undefined,
      displayCountdownEndsAt: null,
      displayCountdownMusicMuted: false,
    });
  });

  it("wires Auction Settings broadcast audio across Main LED, Side LED, Ribbon LED, and OBS V2", () => {
    const displayShellSrc = readSrc("components/display/display-shell.tsx");
    const sideShellSrc = readSrc("components/display/side-display-shell.tsx");
    const ribbonShellSrc = readSrc("components/display/ribbon/RibbonDisplayShell.tsx");
    const obsV2Src = readSrc("pages/obs-v2-overlay.tsx");
    const obsLabSrc = readSrc("pages/obs-lab-overlay.tsx");
    const broadcastLayoutSrc = readSrc("components/broadcast/broadcast-lab-layout.tsx");

    expect(displayShellSrc).toContain("resolveTournamentAudioSettings");
    expect(displayShellSrc).toContain("useBroadcastAudio");

    expect(sideShellSrc).toContain("resolveTournamentAudioSettings");
    expect(sideShellSrc).toContain("useBroadcastAudio");

    expect(ribbonShellSrc).toContain("resolveTournamentAudioSettings");
    expect(ribbonShellSrc).toContain("useBroadcastAudio");
    expect(ribbonShellSrc).toContain("buildSoldAudioKey");

    expect(obsV2Src).toContain("resolveTournamentAudioSettings");
    expect(obsV2Src).toContain("audioSettings={audioSettings}");

    expect(obsLabSrc).toContain("resolveTournamentAudioSettings");
    expect(obsLabSrc).toContain("audioSettings={audioSettings}");

    expect(broadcastLayoutSrc).toContain("useBroadcastAudio");
    expect(broadcastLayoutSrc).toContain("buildSoldAudioKey");
    expect(broadcastLayoutSrc).toContain('useDisplayAudioLeader(props.tournamentId, "obs")');
  });
});
