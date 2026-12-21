import type { RibbonControllerSnapshot, RibbonHardwareConfig, RibbonSponsorItem, RibbonTeamItem, RibbonThemeDefinition } from "./types";
import { getSponsorVisualTier } from "./ribbon-data-adapter";
import { RibbonCanvasViewport } from "./RibbonCanvasViewport";
import { RibbonCalibrationPattern } from "./RibbonCalibrationPattern";
import { TournamentBrandingState } from "./states/TournamentBrandingState";
import { TIER_STYLES, TeamSponsorShowcaseState } from "./states/TeamSponsorShowcaseState";
import { PlayerIntroState } from "./states/PlayerIntroState";
import { PlayerSoldState } from "./states/PlayerSoldState";
import { PlayerUnsoldState } from "./states/PlayerUnsoldState";
import { PlayerDeferredState } from "./states/PlayerDeferredState";
import { BidwarBrandingState, type BidwarBrandingPhase } from "./states/BidwarBrandingState";
import { GlobalBrandingRibbonState } from "./states/GlobalBrandingRibbonState";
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
  bidwarPhase?: BidwarBrandingPhase | null;
  calibrationPattern?: string | null;
}

/**
 * Pure presentation stage for the automated Stage Ribbon LED.
 * Maps the active engine state to its dedicated ultra-wide broadcast composition.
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
  bidwarPhase = null,
  calibrationPattern = null,
}: RibbonStageProps) {
  const { activeState, showcaseKind, introStage, transitionKey, teamIndex, sponsorIndex, activeEvent } = snapshot;

  const activeTeam = teams.length > 0 ? teams[teamIndex % teams.length] ?? null : null;
  const activeSponsor = sponsors.length > 0 ? sponsors[sponsorIndex % sponsors.length] ?? null : null;

  const effectiveShowcaseKind =
    showcaseKind === "sponsor-marquee" && sponsors.length > 0
      ? "sponsor-marquee"
      : showcaseKind === "sponsor" && activeSponsor
        ? "sponsor"
        : activeTeam
          ? "team"
          : "sponsor";

  const showcaseAccent =
    activeState === "TEAM_SPONSOR_SHOWCASE"
      ? effectiveShowcaseKind === "sponsor-marquee"
        ? "#38BDF8"
        : effectiveShowcaseKind === "sponsor" && activeSponsor
          ? TIER_STYLES[getSponsorVisualTier(activeSponsor.tier)].accent
          : activeTeam?.color || "#38BDF8"
      : null;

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
          return (
            <PlayerIntroState
              key={transitionKey}
              player={activeEvent.player}
              stage={introStage}
            />
          );
        }
        break;
      case "TEAM_SPONSOR_SHOWCASE":
        if (effectiveShowcaseKind === "sponsor-marquee" && sponsors.length > 0) {
          return (
            <TeamSponsorShowcaseState
              key="sponsor-marquee"
              showcaseKind="sponsor-marquee"
              team={null}
              sponsor={null}
              sponsors={sponsors}
            />
          );
        }
        if (effectiveShowcaseKind === "sponsor" && activeSponsor) {
          return (
            <TeamSponsorShowcaseState
              key={`${transitionKey}:sponsor:${activeSponsor.id}`}
              showcaseKind="sponsor"
              team={null}
              sponsor={activeSponsor}
            />
          );
        }
        if (activeTeam) {
          return (
            <TeamSponsorShowcaseState
              key={`${transitionKey}:team:${activeTeam.id}`}
              showcaseKind="team"
              team={activeTeam}
              sponsor={null}
            />
          );
        }
        break;
      case "BIDWAR_BRANDING":
        return <BidwarBrandingState key={transitionKey} forcedPhase={bidwarPhase} />;
      case "GLOBAL_BRANDING":
        if (snapshot.globalBranding) {
          return (
            <GlobalBrandingRibbonState
              key={transitionKey}
              globalBranding={snapshot.globalBranding}
              tournamentName={tournamentName}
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
    <RibbonCanvasViewport
      hardware={hardware}
      theme={theme}
      activeState={activeState}
      showcaseAccent={showcaseAccent}
      calibrationOverlay={
        calibrationPattern ? (
          <RibbonCalibrationPattern initialPattern={calibrationPattern} hardware={hardware} />
        ) : undefined
      }
    >
      {renderState()}
    </RibbonCanvasViewport>
  );
}
