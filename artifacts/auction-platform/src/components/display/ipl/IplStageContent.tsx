import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import type { LedView } from "@/lib/led-view/types";
import { listenToRandomReveal } from "@/lib/auction-reveal-broadcast";
import { RandomPlayerReveal, MAX_REVEAL_WINDOW_MS } from "../random-player-reveal";
import { buildAuctionSpotlightSnapshot } from "../v1/SponsorSpotlight";
import { IplStageFrame } from "./IplStageFrame";
import { IplTopRail } from "./IplTopRail";
import { IplPlayerMonolith } from "./IplPlayerMonolith";
import { IplBidCommandPlate } from "./IplBidCommandPlate";
import { IplHammerChronometer } from "./IplHammerChronometer";
import { IplFranchisePurseMatrix } from "./IplFranchisePurseMatrix";
import { IplBidTicker } from "./IplBidTicker";
import { IplSponsorChyron } from "./IplSponsorChyron";
import { IplIdleStage } from "./IplIdleStage";
import { IplEffectsLayer } from "./IplEffectsLayer";

const STAGE_GRID_ROWS = "grid-rows-[6.2cqh_1fr_minmax(46px,5.4cqh)]";

/**
 * IPL STYLE STAGE CONTENT — Completely independent Main Live LED presentation tree.
 * Consumes authoritative LedView snapshot & existing RandomPlayerReveal timing without touching v1/.
 */
export function IplStageContent({
  view,
  tournamentId,
}: {
  view: LedView;
  tournamentId?: number;
}) {
  const [activeReveal, setActiveReveal] = useState<{ playerId: number; startedAt: number } | null>(
    null,
  );
  const completedPlayerRef = useRef<string | null>(null);

  const overlayActive =
    view.derivedState === "teamWise" ||
    view.derivedState === "playerWise" ||
    view.derivedState === "topSold" ||
    view.derivedState === "banner" ||
    view.derivedState === "globalBranding" ||
    view.derivedState === "teamPurse" ||
    view.derivedState === "fortuneWheel" ||
    view.derivedState === "break" ||
    view.derivedState === "preAuction" ||
    view.derivedState === "paused";

  useEffect(() => {
    if (view.randomPlayerReveal && view.currentPlayer) {
      const pId = String(view.randomPlayerReveal.playerId);
      const curId = String(view.currentPlayer.id);
      if (pId === curId && completedPlayerRef.current !== curId) {
        const elapsed = Date.now() - view.randomPlayerReveal.startedAt;
        if (elapsed < MAX_REVEAL_WINDOW_MS) {
          setActiveReveal(view.randomPlayerReveal);
        }
      }
    }
  }, [view.randomPlayerReveal, view.currentPlayer]);

  useEffect(() => {
    if (!tournamentId) return;
    return listenToRandomReveal(tournamentId, (payload) => {
      const pId = String(payload.playerId);
      if (completedPlayerRef.current !== pId) {
        const elapsed = Date.now() - payload.startedAt;
        if (elapsed < MAX_REVEAL_WINDOW_MS) {
          setActiveReveal(payload);
        }
      }
    });
  }, [tournamentId]);

  useEffect(() => {
    if (
      overlayActive ||
      view.state.isBidding ||
      view.derivedState === "sold" ||
      view.derivedState === "unsold" ||
      view.derivedState === "paused"
    ) {
      setActiveReveal(null);
    }
  }, [overlayActive, view.state.isBidding, view.derivedState]);

  useEffect(() => {
    if (!view.currentPlayer) {
      setActiveReveal(null);
      completedPlayerRef.current = null;
    } else if (
      completedPlayerRef.current &&
      completedPlayerRef.current !== String(view.currentPlayer.id)
    ) {
      completedPlayerRef.current = null;
    }
  }, [view.currentPlayer]);

  if (overlayActive) {
    return (
      <IplStageFrame>
        <IplEffectsLayer view={view} />
      </IplStageFrame>
    );
  }

  if (!view.currentPlayer && view.derivedState !== "awaitingNext") {
    return (
      <IplStageFrame>
        <div className={`relative z-[2] grid ${STAGE_GRID_ROWS} h-full w-full font-['Barlow_Condensed']`}>
          <IplTopRail view={view} />
          <div className="relative min-h-0 h-full w-full">
            <IplIdleStage
              tournamentName={view.tournament.name}
              tournamentLogoUrl={view.tournament.logoUrl}
              sponsors={view.sponsors ?? []}
              teams={view.state.teams}
              snapshot={buildAuctionSpotlightSnapshot(view, tournamentId)}
            />
          </div>
          <IplSponsorChyron view={view} />
        </div>
        <IplEffectsLayer view={view} />
      </IplStageFrame>
    );
  }

  return (
    <IplStageFrame isWaiting={view.derivedState === "awaitingNext"}>
      <div className={`relative z-[2] grid ${STAGE_GRID_ROWS} h-full w-full font-['Barlow_Condensed']`}>
        <IplTopRail view={view} />

        {/* Three-Zone Live Composition: Player Monolith (36%) | Command Stage (64%) */}
        <main className="grid grid-cols-[36%_1fr] gap-[1.3cqw] px-[1.8cqw] py-[1.4cqh] min-h-0 h-full overflow-hidden">
          <IplPlayerMonolith view={view} />

          <section className="grid grid-rows-[52%_1fr_auto] gap-[1.1cqh] min-h-0 h-full">
            <div className="grid grid-cols-[65%_1fr] gap-[1.1cqw] min-h-0 h-full">
              <IplBidCommandPlate view={view} />
              <IplHammerChronometer view={view} />
            </div>

            <IplFranchisePurseMatrix view={view} />

            <IplBidTicker view={view} />
          </section>
        </main>

        <IplSponsorChyron view={view} />
      </div>

      <IplEffectsLayer view={view} />

      <AnimatePresence>
        {activeReveal &&
          view.currentPlayer &&
          String(activeReveal.playerId) === String(view.currentPlayer.id) && (
            <RandomPlayerReveal
              key={`ipl-random-reveal-${activeReveal.playerId}`}
              selectedPlayer={view.currentPlayer}
              candidatePool={view.state.players}
              roleLabel={view.roleLabel}
              auctionUnit={view.tournament.auctionUnit}
              tournamentName={view.tournament.name}
              startedAt={activeReveal.startedAt}
              designSystem="ipl-style"
              onComplete={() => {
                if (view.currentPlayer) {
                  completedPlayerRef.current = String(view.currentPlayer.id);
                }
                setActiveReveal(null);
              }}
            />
          )}
      </AnimatePresence>
    </IplStageFrame>
  );
}
