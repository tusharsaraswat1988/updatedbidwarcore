import { useRoute, useSearch } from "wouter";
import { RibbonDisplayShell } from "@/components/display/ribbon";

/**
 * Automated Stage Ribbon LED display — ultra-wide (default 10:1 / 20x2) broadcast screen
 * for the front fascia of the auction stage. Opens directly without an auction code gate.
 *
 * Production URL:
 *   /tournament/:id/ribbon-led
 *
 * Hardware size / pixel configuration (optional):
 *   ?size=20x2  (or ?size=26x2, ?ratio=10, ?w=2000&h=200)
 *   When opened inside an ultra-wide LED viewport (>= 6:1) without explicit params,
 *   the canvas automatically adapts to fill 100% edge-to-edge.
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
