import { createContext, memo, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { OWNER_APP_BASE } from "@workspace/api-base/owner-urls";

const ASSET_PREFIX = OWNER_APP_BASE.endsWith("/") ? OWNER_APP_BASE : `${OWNER_APP_BASE}/`;
const DEFAULT_TEAM_ACCENT = "#6366f1";

interface TeamThemeContextValue {
  teamColor: string | null;
  setTeamColor: (color: string | null) => void;
}

const TeamThemeContext = createContext<TeamThemeContextValue>({
  teamColor: null,
  setTeamColor: () => {},
});

export function TeamThemeProvider({ children }: { children: ReactNode }) {
  const [teamColor, setTeamColor] = useState<string | null>(null);
  return (
    <TeamThemeContext.Provider value={{ teamColor, setTeamColor }}>
      {children}
    </TeamThemeContext.Provider>
  );
}

export function useTeamTheme() {
  return useContext(TeamThemeContext);
}

/**
 * Global animated stadium broadcast backdrop for all Team Owner Panel screens.
 * Mirrors the Fan Platform's 3-layer GPU architecture (horizon + floodlight cones,
 * seamless 240x240 geometric tile drift, and diagonal light sweep) while subtly
 * adapting its ambient lighting and radial canvas glow to the active team's color.
 */
export const OwnerBroadcastBackdrop = memo(function OwnerBroadcastBackdrop() {
  const { teamColor } = useTeamTheme();
  const activeColor = teamColor && teamColor.trim() ? teamColor.trim() : DEFAULT_TEAM_ACCENT;

  const styleVars = {
    "--owner-bg-pattern-dark": `url("${ASSET_PREFIX}assets/broadcast/bidwar-broadcast-texture-dark.svg")`,
    "--owner-team-color": activeColor,
  } as CSSProperties;

  return (
    <div
      aria-hidden="true"
      className="owner-backdrop-canvas pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      style={styleVars}
    >
      <div className="owner-backdrop-floodlights pointer-events-none absolute inset-0" />
      <div className="owner-backdrop-texture pointer-events-none" />
      <div className="owner-backdrop-sweep pointer-events-none" />
    </div>
  );
});

export default OwnerBroadcastBackdrop;
