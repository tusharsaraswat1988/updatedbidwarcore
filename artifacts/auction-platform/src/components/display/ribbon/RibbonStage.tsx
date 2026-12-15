import type { RibbonControllerSnapshot, RibbonHardwareConfig, RibbonSponsorItem, RibbonTeamItem, RibbonThemeDefinition } from "./types";
import { RibbonCanvasViewport } from "./RibbonCanvasViewport";
import { TournamentBrandingState } from "./states/TournamentBrandingState";
import { TeamSponsorShowcaseState } from "./states/TeamSponsorShowcaseState";
import { PlayerIntroState } from "./states/PlayerIntroState";
import { PlayerSoldState } from "./states/PlayerSoldState";
import { PlayerUnsoldState } from "./states/PlayerUnsoldState";
import { PlayerDeferredState } from "./states/PlayerDeferredState";
import "./ribbon.css";

interface RibbonStageProps {
  tournamentName: string;
  tournamentLogoUrl: string | null;
  tournamentVenue?: string | null;
  teams: RibbonTeamItem[];
  sponsors: RibbonSponsorItem[];
  snapshot: RibbonControllerSnapshot;
  theme: RibbonThemeDefinition;
  hardware: RibbonHardwareConfig;
}

/**
 * Pure presentation stage for the automated Stage Ribbon LED.
 * Maps the active engine state to its dedicated 13:1 ultra-wide broadcast composition.
 */
export function RibbonStage({
  tournamentName,
  tournamentLogoUrl,
  tournamentVenue,
  teams,
  sponsors,
  snapshot,
  theme,
  hardware,
}: RibbonStageProps) {
  const { activeState, transitionKey, teamIndex, sponsorIndex, activeEvent } = snapshot;

  const activeTeam = teams[teamIndex] ?? null;
  const activeSponsor = sponsors.length > 0 ? sponsors[sponsorIndex % sponsors.length] : null;

  const renderState = () => {
    switch (activeState) {
      case "PLAYER_SOLD":
        if (activeEvent?.outcome) {
          return <PlayerSoldState key={transitionKey} outcome={activeEvent.outcome} />;
        }
        break;
      case "PLAYER_UNSOLD":
        if (activeEvent?.outcome) {
          return <PlayerUnsoldState key={transitionKey} outcome={activeEvent.outcome} />;
        }
        break;
      case "PLAYER_DEFERRED":
        if (activeEvent?.outcome) {
          return <PlayerDeferredState key={transitionKey} outcome={activeEvent.outcome} />;
        }
        break;
      case "PLAYER_INTRO":
        if (activeEvent?.player) {
          return <PlayerIntroState key={transitionKey} player={activeEvent.player} />;
        }
        break;
      case "TEAM_SPONSOR_SHOWCASE":
        if (activeTeam) {
          return (
            <TeamSponsorShowcaseState
              key={`${transitionKey}:${activeTeam.id}`}
              team={activeTeam}
              sponsor={activeSponsor}
              teamIndex={teamIndex}
              teamCount={teams.length}
            />
          );
        }
        break;
      case "TOURNAMENT_BRANDING":
      default:
        break;
    }

    return (
      <TournamentBrandingState
        key={transitionKey}
        tournamentName={tournamentName}
        logoUrl={tournamentLogoUrl}
        venue={tournamentVenue}
      />
    );
  };

  return (
    <RibbonCanvasViewport hardware={hardware} theme={theme} activeState={activeState}>
      {renderState()}
    </RibbonCanvasViewport>
  );
}
