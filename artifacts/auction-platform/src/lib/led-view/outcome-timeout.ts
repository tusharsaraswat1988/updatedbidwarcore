export const LED_OUTCOME_DISPLAY_DURATION_MS = 5000;

export function resolveLedOutcomeKey(params: {
  hasCurrentPlayer: boolean;
  outcome?: { type?: string | null; playerId?: number | null; playerName?: string | null } | null;
}): string | null {
  if (params.hasCurrentPlayer) return null;
  const type = params.outcome?.type;
  if (type !== "sold" && type !== "unsold" && type !== "deferred") {
    return null;
  }
  const idPart = params.outcome?.playerId ?? params.outcome?.playerName ?? "";
  return `${type}:${idPart}`;
}
