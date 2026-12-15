import { useRoute, useSearch } from "wouter";
import { RibbonDisplayShell } from "@/components/display/ribbon";

/**
 * Automated Stage Ribbon LED display — ultra-wide (default 13:1) broadcast screen
 * for the front fascia of the auction stage. Opens directly without an auction code gate.
 *
 * Production URL:
 *   /tournament/:id/ribbon-led
 *
 * Hardware pixel configuration (optional, once provided by LED vendor):
 *   ?w=3900&h=300  (or ?ratio=13)
 *
 * Configurable timing overrides (optional, ms):
 *   ?brandingMs=7000&teamMs=6000&introMs=7000&soldMs=6500&unsoldMs=6000&deferredMs=6000
 */
export default function RibbonDisplayView() {
  const [, params] = useRoute("/tournament/:id/ribbon-led");
  const tournamentId = parseInt(params?.id || "0", 10);
  const search = useSearch();

  return <RibbonDisplayShell tournamentId={tournamentId} search={search} />;
}
