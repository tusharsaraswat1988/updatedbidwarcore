import { useRoute, useSearch } from "wouter";
import { DisplayShell } from "@/components/display";
import { TournamentCodeGate } from "@/components/tournament-code-gate";

/**
 * LED broadcast page. Thin route shell — all rendering, realtime data,
 * and animation logic lives inside DisplayShell and the modular
 * /components/display module (see ./components/display/display-shell.tsx
 * for the render-isolation map).
 *
 * Gated behind TournamentCodeGate to prevent IDOR access via sequential IDs.
 *
 * Optional hardware & P3.8 calibration params:
 *   ?w=1536&h=896&mapping=top-left   (exact native pixel dimensions, 1:1 no scaling)
 *   ?mapping=native                  (fill native viewport 1:1 without 16:9 letterboxing)
 *   ?calibrate=1&testPattern=grid    (P3.8 physical calibration overlay)
 */
export default function DisplayView() {
  const [, params] = useRoute("/tournament/:id/display");
  const tournamentId = parseInt(params?.id || "0");
  const search = useSearch();

  return (
    <TournamentCodeGate tournamentId={tournamentId}>
      <DisplayShell tournamentId={tournamentId} previewSearch={search} />
    </TournamentCodeGate>
  );
}
