import { memo, useEffect, useRef, useState } from "react";
import type { LedView } from "@/lib/led-view/types";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import { cldUrl } from "@/lib/cloudinary";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { FortuneWheelOverlay } from "../fortune-wheel-overlay";
import { PurseBoosterLedOverlay } from "../purse-booster-led-overlay";
import { buildAuctionSpotlightSnapshot } from "../v1/SponsorSpotlight";
import { IplTopRail } from "./IplTopRail";
import { IplSponsorChyron } from "./IplSponsorChyron";
import { IplIdleStage } from "./IplIdleStage";
import { IPL_CHAMFER_CLIP, IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";
import { IplTeamPurseScreen } from "./IplTeamPurseScreen";
import { IplPlayerPoolScreen } from "./IplPlayerPoolScreen";
import { IplTopSoldPlayersScreen } from "./IplTopSoldPlayersScreen";

function fmtSecs(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/**
 * IPL EFFECTS LAYER — Dedicated IPL Style full-stage overlays & transient cards
 * over the deep indigo + Broadcast Texture C stage.
 */
export const IplEffectsLayer = memo(function IplEffectsLayer({ view }: { view: LedView }) {
  const {
    derivedState,
    currentPlayer,
    leadingTeam,
    currentBidLabel,
    basePriceLabel,
    lastOutcome,
    breakInfo,
    pausedSeconds,
    state,
    sponsors,
    banner,
    filteredPlayers,
    playerFilterLabel,
    tournament,
    displayPlayerFilter,
    wheel,
    purseBoosterOverlay,
  } = view;

  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);
  const [newPlayerName, setNewPlayerName] = useState<string | null>(null);
  const prevDerivedRef = useRef(derivedState);

  useEffect(() => {
    const prev = prevDerivedRef.current;
    prevDerivedRef.current = derivedState;
    if (prev === "awaitingNext" && derivedState === "bidding" && currentPlayer?.name) {
      setNewPlayerName(currentPlayer.name);
      const timer = window.setTimeout(() => setNewPlayerName(null), 8000);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [derivedState, currentPlayer?.name]);

  const boosterSlot = purseBoosterOverlay ? (
    <PurseBoosterLedOverlay
      key={`${purseBoosterOverlay.batchId}-${purseBoosterOverlay.replayKey}`}
      overlay={purseBoosterOverlay}
      unit={auctionUnit}
      designSystem="ipl-style"
    />
  ) : null;

  // 1. SOLD — Authoritative lastOutcome first, fallback to currentPlayer/leadingTeam
  if (derivedState === "sold") {
    const teamName = lastOutcome?.teamName ?? leadingTeam?.name ?? "Winning Franchise";
    const teamShort = leadingTeam?.short ?? teamName.slice(0, 3).toUpperCase();
    const teamColor = lastOutcome?.teamColor ?? leadingTeam?.color ?? "#A3E635";
    const teamLogo = lastOutcome?.teamLogoUrl ?? leadingTeam?.logoUrl ?? null;
    const rawPhoto = lastOutcome?.photoUrl ?? currentPlayer?.portrait ?? "";
    const photoUrl = hasUsablePortrait(rawPhoto) ? cldUrl(rawPhoto, "soldCard") : "";
    const playerName = lastOutcome?.playerName ?? currentPlayer?.name ?? "Player Sold";
    const priceLabel =
      lastOutcome?.amount != null && lastOutcome.amount > 0
        ? formatAuctionAmount(lastOutcome.amount, auctionUnit)
        : currentBidLabel;

    const winningTeam =
      state.teams.find(
        (t) => lastOutcome?.teamId != null && String(t.id) === String(lastOutcome.teamId),
      ) ??
      (leadingTeam?.id
        ? state.teams.find((t) => String(t.id) === String(leadingTeam.id))
        : null) ??
      state.teams.find((t) => t.name.toLowerCase() === teamName.toLowerCase()) ??
      leadingTeam;

    const remainingPurseLabel =
      winningTeam?.purse != null ? formatAuctionAmount(winningTeam.purse, auctionUnit) : null;

    return (
      <div className="absolute inset-x-0 top-[6.2cqh] bottom-[max(5.4cqh,46px)] z-30 flex items-center justify-center p-[3cqw] bg-[#060B24]/76 backdrop-blur-sm pointer-events-none">
        <IplHybridFrame className="ipl-outcome-enter w-[84%] max-w-[1520px]">
          <div
            className="relative p-[2.6cqw] overflow-hidden"
            style={{
              background:
                "linear-gradient(135deg, rgba(16,28,86,0.74) 0%, rgba(8,13,44,0.82) 70%)",
            }}
          >
            <IplOrangeWave
              variant="outcome-sweep"
              className="absolute right-0 bottom-0 h-[38%] w-[78%] opacity-80 z-0"
            />
            <div className="relative z-[1] grid grid-cols-[34%_1fr] gap-[2.6cqw] items-center">
              {/* Chamfered Player Portrait Frame (consistent inset & 4-corner clip) */}
              <div
                className="p-[2px] w-full h-[46cqh]"
                style={{
                  clipPath: IPL_CHAMFER_CLIP,
                  background:
                    "linear-gradient(135deg, rgba(226,232,240,0.85) 0%, rgba(56,189,248,0.8) 55%, rgba(148,163,184,0.6) 100%)",
                }}
              >
                <div
                  className="relative h-full w-full flex items-center justify-center overflow-hidden bg-[#060B24]"
                  style={{ clipPath: IPL_CHAMFER_CLIP }}
                >
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt={playerName}
                      className="h-full w-full object-cover object-[center_15%]"
                    />
                  ) : (
                    <span className="led-player text-[5cqh] text-slate-400">
                      {playerName.slice(0, 2)}
                    </span>
                  )}
                  {currentPlayer?.serialNo ? (
                    <div
                      className="absolute top-[1.2cqh] left-[1cqw] px-[0.8cqw] py-[0.35cqh] bg-[#060B24]/92 font-mono text-[1.35cqh] font-extrabold text-[#A3E635]"
                      style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                    >
                      LOT #{String(currentPlayer.serialNo).padStart(3, "0")}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Right Outcome Content */}
              <div className="min-w-0">
                <div
                  className="inline-block px-[1.5cqw] py-[0.5cqh] text-[clamp(1.3rem,2.1cqw,2.6rem)] font-extrabold uppercase tracking-[0.12em] mb-[0.9cqh]"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-on)",
                    clipPath: IPL_CHAMFER_SM_CLIP,
                  }}
                >
                  SOLD
                </div>

                <div className="led-player text-[clamp(2rem,3.8cqw,4.6rem)] font-extrabold uppercase text-[#F8FAFC] leading-[0.96] line-clamp-2">
                  {playerName}
                </div>

                <div
                  className="led-hero font-['Barlow_Condensed'] text-[clamp(2.9rem,6cqw,7.2rem)] font-extrabold leading-[0.9] tabular-nums whitespace-nowrap my-[1.2cqh]"
                  style={{ color: "var(--accent)" }}
                >
                  {priceLabel}
                </div>

                <div
                  className="grid grid-cols-[0.55cqw_auto_1fr_auto] items-center gap-[1cqw] px-[1.1cqw] py-[0.95cqh] bg-[#060B24]/88 border border-slate-300/35"
                  style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                >
                  <div className="h-[4.8cqh] w-full" style={{ backgroundColor: teamColor }} />
                  {teamLogo ? (
                    <img
                      src={cldUrl(teamLogo, "teamLogo")}
                      alt={teamName}
                      className="h-[4.8cqh] w-[4.8cqh] rounded bg-white p-[0.25cqh] object-contain"
                    />
                  ) : (
                    <div
                      className="h-[4.8cqh] w-[4.8cqh] rounded flex items-center justify-center font-extrabold text-[1.8cqh] text-[#07061F]"
                      style={{ backgroundColor: teamColor }}
                    >
                      {teamShort}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="led-team text-[clamp(1.05rem,1.8cqw,2.2rem)] font-extrabold text-[#F8FAFC] truncate">
                      {teamName}
                    </div>
                    <div className="led-caption text-[clamp(0.68rem,0.88cqw,1.02rem)] text-slate-300">
                      Acquired Franchise
                    </div>
                  </div>
                  {remainingPurseLabel ? (
                    <div className="text-right pl-3 border-l border-white/15 shrink-0">
                      <div className="led-caption text-[clamp(0.6rem,0.75cqw,0.88rem)] text-slate-400">
                        Purse Left
                      </div>
                      <div
                        className="font-mono text-[clamp(0.85rem,1.15cqw,1.35rem)] font-extrabold tabular-nums whitespace-nowrap"
                        style={{ color: teamColor }}
                      >
                        {remainingPurseLabel}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </IplHybridFrame>
        {boosterSlot}
      </div>
    );
  }

  // 2. UNSOLD — Never show acquiring franchise or sold amount
  if (derivedState === "unsold") {
    const playerName = lastOutcome?.playerName ?? currentPlayer?.name ?? "Lot Passed";
    const rawPhoto = lastOutcome?.photoUrl ?? currentPlayer?.portrait ?? "";
    const photoUrl = hasUsablePortrait(rawPhoto) ? cldUrl(rawPhoto, "soldCard") : "";
    const metaLine = [view.roleLabel, currentPlayer?.categoryName, currentPlayer?.city]
      .filter(Boolean)
      .join(" • ");

    return (
      <div className="absolute inset-x-0 top-[6.2cqh] bottom-[max(5.4cqh,46px)] z-30 flex items-center justify-center p-[3cqw] bg-[#060B24]/80 backdrop-blur-sm pointer-events-none">
        <IplHybridFrame className="ipl-outcome-enter w-[78%] max-w-[1380px]">
          <div
            className="relative p-[2.6cqw] overflow-hidden"
            style={{
              background:
                "linear-gradient(135deg, rgba(50,14,28,0.74) 0%, rgba(8,13,44,0.82) 72%)",
            }}
          >
            <IplOrangeWave
              variant="outcome-sweep"
              className="absolute right-0 bottom-0 h-[36%] w-[72%] opacity-55 z-0"
            />
            <div className="relative z-[1] grid grid-cols-[34%_1fr] gap-[2.6cqw] items-center">
              {/* Chamfered Player Portrait Frame (consistent inset & 4-corner clip) */}
              <div
                className="p-[2px] w-full h-[44cqh]"
                style={{
                  clipPath: IPL_CHAMFER_CLIP,
                  background:
                    "linear-gradient(135deg, rgba(248,113,113,0.75) 0%, rgba(148,163,184,0.55) 100%)",
                }}
              >
                <div
                  className="relative h-full w-full flex items-center justify-center overflow-hidden bg-[#060B24] grayscale"
                  style={{ clipPath: IPL_CHAMFER_CLIP }}
                >
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt={playerName}
                      className="h-full w-full object-cover object-[center_15%]"
                    />
                  ) : (
                    <span className="led-player text-[5cqh] text-slate-500">
                      {playerName.slice(0, 2)}
                    </span>
                  )}
                  {currentPlayer?.serialNo ? (
                    <div
                      className="absolute top-[1.2cqh] left-[1cqw] px-[0.8cqw] py-[0.35cqh] bg-[#060B24]/92 font-mono text-[1.35cqh] font-extrabold text-[#FCA5A5]"
                      style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                    >
                      LOT #{String(currentPlayer.serialNo).padStart(3, "0")}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Right Outcome Content */}
              <div className="min-w-0">
                <div
                  className="inline-block px-[1.4cqw] py-[0.5cqh] bg-[#EF4444] text-white text-[clamp(1.2rem,2cqw,2.4rem)] font-extrabold uppercase tracking-[0.12em] mb-[1.1cqh]"
                  style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                >
                  UNSOLD · No Sale
                </div>
                <div className="led-player text-[clamp(2rem,3.8cqw,4.6rem)] font-extrabold uppercase text-[#F8FAFC] leading-[0.96] line-clamp-2">
                  {playerName}
                </div>
                {metaLine && (
                  <div className="led-label text-[clamp(0.95rem,1.25cqw,1.45rem)] text-slate-300 mt-[0.9cqh]">
                    {metaLine}
                  </div>
                )}
                <div className="font-mono text-[clamp(1.45rem,2.2cqw,2.7rem)] font-extrabold text-[#FCA5A5] mt-[1.3cqh] tabular-nums whitespace-nowrap">
                  Base Price {basePriceLabel} · Unmet
                </div>
              </div>
            </div>
          </div>
        </IplHybridFrame>
        {boosterSlot}
      </div>
    );
  }

  // 3. DEFERRED / AWAITING NEXT — Never show previous SOLD/UNSOLD transaction details
  if (derivedState === "awaitingNext") {
    const isDeferred = lastOutcome?.type === "deferred";
    const deferredName = isDeferred
      ? (lastOutcome?.playerName ?? currentPlayer?.name ?? "Player")
      : null;
    const playerMeta =
      isDeferred && currentPlayer
        ? [view.roleLabel, currentPlayer.categoryName, currentPlayer.city].filter(Boolean).join(" • ")
        : null;

    return (
      <div className="absolute inset-x-0 top-[6.2cqh] bottom-[max(5.4cqh,46px)] z-30 flex items-center justify-center bg-[#060B24]/78 backdrop-blur-sm pointer-events-none">
        <IplHybridFrame className="w-[62%] max-w-[1160px]">
          <div className="relative px-[3cqw] pt-[3.4cqh] pb-[4.2cqh] text-center overflow-hidden">
            <IplOrangeWave
              variant="outcome-sweep"
              className="absolute right-0 bottom-0 h-[28%] w-[68%] opacity-45 z-0"
            />
            <div className="relative z-[1]">
              <div
                className="inline-block px-[1.3cqw] py-[0.45cqh] font-['Space_Grotesk'] text-[clamp(0.85rem,1.1cqw,1.25rem)] font-extrabold uppercase tracking-[0.12em] mb-[1.4cqh]"
                style={{
                  backgroundColor: isDeferred ? "#F59E0B" : "#38BDF8",
                  color: "#060B24",
                  clipPath: IPL_CHAMFER_SM_CLIP,
                }}
              >
                {isDeferred ? "Player Deferred" : "Next Lot Transition"}
              </div>

              {isDeferred && deferredName ? (
                <>
                  <div className="led-player text-[clamp(2.2rem,4cqw,4.8rem)] font-extrabold text-[#F8FAFC] leading-[0.96] line-clamp-2">
                    {deferredName}
                  </div>
                  {playerMeta && (
                    <div className="led-label text-[clamp(0.9rem,1.2cqw,1.4rem)] text-slate-200 mt-[0.8cqh]">
                      {playerMeta}
                    </div>
                  )}
                  <div
                    className="inline-block mt-[1.3cqh] px-[1.2cqw] py-[0.45cqh] bg-[#060B24]/85 border border-[#A3E635]/45 led-label text-[clamp(0.88rem,1.12cqw,1.3rem)] font-extrabold"
                    style={{ color: "#BEF264", clipPath: IPL_CHAMFER_SM_CLIP }}
                  >
                    Returned to Available Pool · Awaiting Next Player
                  </div>
                </>
              ) : (
                <>
                  <div className="led-player text-[clamp(2.2rem,4cqw,4.8rem)] font-extrabold text-[#F8FAFC] leading-none">
                    Awaiting Next Player
                  </div>
                  <div className="led-label text-[clamp(0.9rem,1.15cqw,1.35rem)] text-slate-300 mt-[1.1cqh]">
                    Preparing Next Lot on Stage
                  </div>
                </>
              )}
            </div>
          </div>
        </IplHybridFrame>
        {boosterSlot}
      </div>
    );
  }

  // 4. PAUSED / BREAK / PRE-AUCTION (no backdrop-blur so Broadcast Texture C stays crisp)
  if (derivedState === "paused" || derivedState === "break" || derivedState === "preAuction") {
    const isBreak = derivedState === "break";
    const isPre = derivedState === "preAuction";
    const isPaused = derivedState === "paused";
    const titleSponsor =
      sponsors?.find((s) => s.tier === "title") ?? sponsors?.find((s) => s.tier === "co_sponsor") ?? null;

    // For Strategic Break: only show footer if breakInfo.message adds non-redundant info (or title sponsor)
    const rawBreakMsg = breakInfo.message?.trim() ?? "";
    const isRedundantBreakMsg =
      !rawBreakMsg ||
      /^(strategic\s+break|official\s+auction\s+break)(\s*[•\-—·]\s*resuming\s+shortly)?$/i.test(
        rawBreakMsg,
      );
    const breakFooterText = !isRedundantBreakMsg
      ? rawBreakMsg
      : titleSponsor
        ? `Presented by ${titleSponsor.name}`
        : null;

    return (
      <div className="absolute inset-0 z-30 grid grid-rows-[6.2cqh_1fr_minmax(46px,5.4cqh)] bg-[#060B24]/25 pointer-events-none">
        <IplTopRail view={view} />
        <div className="flex items-center justify-center p-[3cqw]">
          <IplHybridFrame className="w-[62%] max-w-[1120px]">
            <div className="relative p-[3.8cqh] text-center overflow-hidden">
              <IplOrangeWave
                variant="outcome-sweep"
                className="absolute right-0 bottom-0 h-[38%] w-[70%] opacity-65"
              />
              <div className="relative z-[1]">
                <div
                  className="inline-block px-[1.3cqw] py-[0.45cqh] font-['Space_Grotesk'] text-[clamp(0.85rem,1.1cqw,1.25rem)] font-extrabold uppercase tracking-[0.14em] mb-[1.4cqh]"
                  style={{
                    backgroundColor: isBreak ? "#F97316" : isPre ? "var(--accent)" : "#F59E0B",
                    color: isBreak ? "#ffffff" : "#060B24",
                    clipPath: IPL_CHAMFER_SM_CLIP,
                  }}
                >
                  {isBreak ? "Official Auction Break" : isPre ? "Pre-Auction Countdown" : "Auction Hold"}
                </div>

                <div className="led-player text-[clamp(2.8rem,5cqw,6rem)] font-extrabold text-[#F8FAFC] leading-none">
                  {isBreak ? "Strategic Break" : isPre ? "Auction Starts In" : "Auction Paused"}
                </div>

                <div
                  className="led-timer font-mono text-[clamp(3rem,6cqw,7.2rem)] font-extrabold tabular-nums my-[1.6cqh]"
                  style={{ color: "var(--accent)" }}
                >
                  {isBreak || isPre
                    ? fmtSecs(breakInfo.secondsLeft)
                    : pausedSeconds != null
                      ? fmtSecs(pausedSeconds)
                      : "HOLD"}
                </div>

                {isPaused && currentPlayer ? (
                  <div
                    className="inline-flex items-center gap-[0.8cqw] px-[1.2cqw] py-[0.55cqh] bg-[#060B24]/85 border border-slate-300/35 mb-[1cqh]"
                    style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
                  >
                    <span className="font-mono text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold text-[#A3E635]">
                      LOT #{String(currentPlayer.serialNo).padStart(3, "0")}
                    </span>
                    <span className="led-team text-[clamp(0.9rem,1.15cqw,1.35rem)] font-bold text-[#F8FAFC]">
                      {currentPlayer.name}
                    </span>
                  </div>
                ) : null}

                {isBreak ? (
                  breakFooterText ? (
                    <div className="led-label text-[clamp(0.9rem,1.2cqw,1.4rem)] text-slate-200">
                      {breakFooterText}
                    </div>
                  ) : null
                ) : (
                  <div className="led-label text-[clamp(0.9rem,1.2cqw,1.4rem)] text-slate-300">
                    {isPre
                      ? breakInfo.message || "Get Ready — Bidding Begins Soon"
                      : "Stand By — Live Bidding Will Resume Shortly"}
                  </div>
                )}
              </div>
            </div>
          </IplHybridFrame>
        </div>
        <IplSponsorChyron view={view} />
        {boosterSlot}
      </div>
    );
  }

  // 5. FORTUNE WHEEL
  if (derivedState === "fortuneWheel") {
    return (
      <div className="absolute inset-0 z-30 grid grid-rows-[6.2cqh_1fr_minmax(46px,5.4cqh)] bg-[#0B0A2B]/75">
        <IplTopRail view={view} />
        <div className="relative min-h-0 h-full w-full flex items-center justify-center p-[2cqw]">
          <FortuneWheelOverlay
            items={wheel.items.map((w) => ({ label: w.label, color: w.color ?? "#1E1B6E" }))}
            wheelSpinning={wheel.spinning}
            winner={wheel.winner}
            teams={state.teams}
          />
        </div>
        <IplSponsorChyron view={view} />
        {boosterSlot}
      </div>
    );
  }

  // 6. TEAM PURSE / TEAM-WISE FULL-STAGE (Dedicated Auction Summary Table over Broadcast Texture C)
  if (derivedState === "teamPurse" || derivedState === "teamWise") {
    return (
      <>
        <IplTeamPurseScreen view={view} />
        {boosterSlot}
      </>
    );
  }

  // 8. PLAYER-WISE DIRECTORY
  if (derivedState === "playerWise") {
    return (
      <>
        <IplPlayerPoolScreen view={view} />
        {boosterSlot}
      </>
    );
  }

  // 9. TOP 5 SOLD
  if (derivedState === "topSold") {
    return (
      <>
        <IplTopSoldPlayersScreen view={view} />
        {boosterSlot}
      </>
    );
  }

  // 10. BANNER (full-bleed sponsor media, or IplIdleStage fallback if !banner.url)
  if (derivedState === "banner") {
    if (!banner.url) {
      return (
        <div className="absolute inset-0 z-30 grid grid-rows-[6.2cqh_1fr_minmax(46px,5.4cqh)]">
          <IplTopRail view={view} />
          <IplIdleStage
            tournamentName={tournament.name}
            tournamentLogoUrl={tournament.logoUrl}
            sponsors={sponsors ?? []}
            teams={state.teams}
            snapshot={buildAuctionSpotlightSnapshot(view, tournament.id)}
          />
          <IplSponsorChyron view={view} />
          {boosterSlot}
        </div>
      );
    }

    return (
      <div className="absolute inset-0 z-30 bg-black overflow-hidden grid grid-rows-[6.2cqh_1fr]">
        <IplTopRail view={view} />
        <div className="relative min-h-0 h-full w-full">
          <img
            src={banner.url}
            alt="Tournament Banner"
            className={`h-full w-full ${banner.fit === "contain" ? "object-contain" : "object-cover"}`}
          />
        </div>
        {boosterSlot}
      </div>
    );
  }

  // Transient "Now Bidding" announcement or Purse Booster over Live Stage
  return (
    <>
      {newPlayerName && (
        <div className="pointer-events-none absolute top-[8cqh] left-1/2 -translate-x-1/2 z-40">
          <div
            className="px-[2cqw] py-[0.8cqh] bg-[#1E1B6E]/95 border border-[#A3E635] shadow-2xl text-center"
            style={{
              clipPath: IPL_CHAMFER_SM_CLIP,
              animation: "auction-sold-slam 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both",
            }}
          >
            <span className="led-caption text-[clamp(0.7rem,0.9cqw,1.05rem)] text-[#A3E635] block">
              Now Bidding
            </span>
            <span className="led-player text-[clamp(1.4rem,2.2cqw,2.6rem)] font-extrabold text-[#F8FAFC]">
              {newPlayerName}
            </span>
          </div>
        </div>
      )}
      {boosterSlot}
    </>
  );
});
