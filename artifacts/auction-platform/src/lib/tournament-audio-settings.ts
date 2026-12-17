import type { AudioSettings } from "@/lib/audio-manager";
import { outcomeEventKey, type AuctionDisplayMode } from "@/lib/auction-display-status";
import {
  resolveBroadcastAudioUrls,
  type PlatformAudioDefaults,
} from "@workspace/api-base/platform-audio";

export type TournamentAudioSource = {
  audioEnabled?: boolean | null;
  masterVolume?: number | null;
  countdownSoundEnabled?: boolean | null;
  countdownSoundUrl?: string | null;
  resolvedCountdownSoundUrl?: string | null;
  countdownSoundVolume?: number | null;
  soldSoundEnabled?: boolean | null;
  soldSoundUrl?: string | null;
  resolvedSoldSoundUrl?: string | null;
  soldSoundVolume?: number | null;
  breakEndMusicEnabled?: boolean | null;
  breakEndMusicUrl?: string | null;
  resolvedBreakEndMusicUrl?: string | null;
  breakEndMusicVolume?: number | null;
  platformAudioDefaults?: PlatformAudioDefaults | null;
} | null | undefined;

/**
 * Resolve tournament broadcast audio settings (Auction Settings -> Broadcast & Visuals)
 * with platform default URL fallbacks for Main LED, Side LED, Ribbon LED, and OBS V2.
 */
export function resolveTournamentAudioSettings(
  tournament: TournamentAudioSource,
): AudioSettings | null {
  if (!tournament) return null;

  const platform = tournament.platformAudioDefaults ?? {
    countdownSoundUrl: null,
    soldSoundUrl: null,
    breakEndMusicUrl: null,
  };

  const resolved = resolveBroadcastAudioUrls(
    {
      countdownSoundUrl: tournament.resolvedCountdownSoundUrl ?? tournament.countdownSoundUrl,
      soldSoundUrl: tournament.resolvedSoldSoundUrl ?? tournament.soldSoundUrl,
      breakEndMusicUrl: tournament.resolvedBreakEndMusicUrl ?? tournament.breakEndMusicUrl,
    },
    platform,
  );

  return {
    audioEnabled: tournament.audioEnabled ?? true,
    masterVolume: tournament.masterVolume ?? 80,
    countdownSoundEnabled: tournament.countdownSoundEnabled ?? true,
    countdownSoundUrl: resolved.countdownSoundUrl,
    countdownSoundVolume: tournament.countdownSoundVolume ?? 70,
    soldSoundEnabled: tournament.soldSoundEnabled ?? true,
    soldSoundUrl: resolved.soldSoundUrl,
    soldSoundVolume: tournament.soldSoundVolume ?? 80,
    breakEndMusicEnabled: tournament.breakEndMusicEnabled ?? false,
    breakEndMusicUrl: resolved.breakEndMusicUrl,
    breakEndMusicVolume: tournament.breakEndMusicVolume ?? 80,
  };
}

export function extractDisplayCountdownAudioState(
  state:
    | {
        displayCountdown?: {
          type?: string | null;
          endsAt?: string | null;
          musicMuted?: boolean | null;
        } | null;
      }
    | null
    | undefined,
): {
  displayCountdownType: string | undefined;
  displayCountdownEndsAt: string | null;
  displayCountdownMusicMuted: boolean;
} {
  const dc = state?.displayCountdown ?? null;
  return {
    displayCountdownType: dc?.type ?? undefined,
    displayCountdownEndsAt:
      dc?.type === "break" || dc?.type === "pre-auction" ? (dc?.endsAt ?? null) : null,
    displayCountdownMusicMuted: dc?.musicMuted === true,
  };
}

export function buildSoldAudioKey(
  displayMode: AuctionDisplayMode,
  state: { soldPlayersCount?: number | null } | null | undefined,
  derivedState?: string,
): string {
  const isSold = displayMode.phase === "sold" || derivedState === "sold";
  if (!isSold) return "";
  const actionKey =
    displayMode.outcome?.action ?? outcomeEventKey(displayMode.outcome) ?? "";
  const count = state?.soldPlayersCount ?? 0;
  return actionKey ? `${actionKey}:${count}` : String(count);
}
