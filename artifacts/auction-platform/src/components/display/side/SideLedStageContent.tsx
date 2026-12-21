import type { LedView } from "@/lib/led-view/types";
import { isDeveloperMode } from "@/lib/broadcast-canvas/preview-mode";
import {
  DisplayCanvas,
  SideBroadcastBackground,
  SideSafeAreaOverlay,
  useBroadcastCanvasPreviewOptional,
} from "../broadcast-canvas";
import { DevThemePicker } from "../v1";
import { useStageTheme } from "../v1/StageThemeProvider";
import { SideStageFrame } from "./SideStageFrame";
import { SideSponsorPanel } from "./SideSponsorPanel";
import { SidePlayerProfilePanel } from "./SidePlayerProfilePanel";
import { SideEffectsLayer } from "./SideEffectsLayer";
import { SideBreakBadge, sidePanelShowsStatusBadge } from "./SideBreakBadge";
import { IplSidePlayerStage } from "./ipl/IplSidePlayerStage";
import { IplSideSponsorStage } from "./ipl/IplSideSponsorStage";
import { GlobalBrandingTakeover } from "../GlobalBrandingTakeover";

export type SideLedPanelMode = "sponsors" | "player";

function DeveloperCanvasTools() {
  const ctx = useBroadcastCanvasPreviewOptional();
  if (!ctx || !isDeveloperMode(ctx.preview)) return null;
  return (
    <>
      <SideSafeAreaOverlay />
      <DevThemePicker anchor="stage" />
    </>
  );
}

/** Player profile — broadcast stage mounted on 1080×1920 canvas. */
function SidePlayerLedStage({ view }: { view: LedView }) {
  const { theme } = useStageTheme();
  if (theme.designSystem === "ipl-style") {
    return <IplSidePlayerStage view={view} />;
  }
  return (
    <DisplayCanvas>
      <SideStageFrame variant="viewport">
        <SideBroadcastBackground />
        <div className="relative z-10 flex h-full w-full flex-col">
          <div className="relative min-h-0 flex-1">
            <SidePlayerProfilePanel view={view} />
            <SideEffectsLayer view={view} panel="player" />
          </div>
          {sidePanelShowsStatusBadge(view) ? (
            <div className="shrink-0 border-t border-white/10 px-[60px] py-4">
              <SideBreakBadge view={view} layout="flex" />
            </div>
          ) : null}
        </div>
        <DeveloperCanvasTools />
      </SideStageFrame>
    </DisplayCanvas>
  );
}

/** Sponsors — fixed 1080×1920 broadcast canvas. */
function SideSponsorLedStage({
  view,
  tournamentId,
}: {
  view: LedView;
  tournamentId: number;
}) {
  const { theme } = useStageTheme();
  if (theme.designSystem === "ipl-style") {
    return <IplSideSponsorStage view={view} tournamentId={tournamentId} />;
  }
  return (
    <DisplayCanvas>
      <SideStageFrame variant="canvas">
        <SideBroadcastBackground />
        <SideSponsorPanel view={view} tournamentId={tournamentId} />
        {sidePanelShowsStatusBadge(view) ? <SideBreakBadge view={view} layout="canvas" /> : null}
        <SideEffectsLayer view={view} panel="sponsors" />
        <DeveloperCanvasTools />
      </SideStageFrame>
    </DisplayCanvas>
  );
}

/**
 * Side LED layout — player profile OR sponsors, both on fixed 1080×1920 broadcast canvas.
 */
export function SideLedStageContent({
  view,
  panel,
  tournamentId,
}: {
  view: LedView;
  panel: SideLedPanelMode;
  tournamentId: number;
}) {
  if (view.derivedState === "globalBranding" && view.globalBranding) {
    return (
      <DisplayCanvas>
        <SideStageFrame variant={panel === "player" ? "viewport" : "canvas"}>
          <GlobalBrandingTakeover
            globalBranding={view.globalBranding}
            tournamentName={view.tournament.name}
            tournamentLogoUrl={view.tournament.logoUrl}
            variant="side"
          />
          <DeveloperCanvasTools />
        </SideStageFrame>
      </DisplayCanvas>
    );
  }

  if (panel === "player") {
    return <SidePlayerLedStage view={view} />;
  }

  return <SideSponsorLedStage view={view} tournamentId={tournamentId} />;
}
