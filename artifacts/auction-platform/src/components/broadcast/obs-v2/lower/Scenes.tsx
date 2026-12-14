import { useEffect, useMemo, useRef, useState } from "react";
import { usePlayerAuctionHistory } from "@/components/player-auction-history";
import { isObsHistoryEnabled } from "@workspace/platform-core";
import type {
  AuctionSceneModel,
  BreakSceneModel,
  SoldSceneModel,
  SponsorLogo,
  SummaryModel,
  TeamModel,
  TeamPurse,
  Top5Model,
  UnsoldSceneModel,
  WaitingSceneModel,
} from "../contracts";
import { formatObsAmount, formatObsFullAmount, type ObsAuctionUnit } from "../format";
import { Avatar, Crest } from "../primitives";

export interface SubtleOutcomeInfo {
  kind: "SOLD" | "UNSOLD" | "DEFERRED";
  playerName: string;
  photoUrl?: string;
  amount?: number | null;
  teamName?: string;
}

function SubtleLastOutcome({
  outcome,
  auctionUnit = "rupee",
}: {
  outcome: SubtleOutcomeInfo;
  auctionUnit?: ObsAuctionUnit;
}) {
  const accentColor =
    outcome.kind === "SOLD"
      ? "var(--bw-gold)"
      : outcome.kind === "DEFERRED"
        ? "#fb923c"
        : "rgba(203, 213, 225, 0.72)";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "14px",
        minWidth: 0,
        maxWidth: "560px",
        paddingLeft: "28px",
        paddingRight: "20px",
        opacity: 0.88,
      }}
      data-subtle-last-outcome={outcome.kind}
    >
      <div style={{ flexShrink: 0, opacity: 0.9 }}>
        <Avatar name={outcome.playerName} photoUrl={outcome.photoUrl} size={52} />
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
          gap: "2px",
          lineHeight: 1.15,
        }}
      >
        <span
          style={{
            fontSize: "20px",
            fontWeight: 700,
            color: "rgba(248, 250, 252, 0.92)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            letterSpacing: "0.02em",
          }}
          title={outcome.playerName}
        >
          {outcome.playerName}
        </span>
        <span
          style={{
            fontSize: "15px",
            fontWeight: 600,
            color: "rgba(203, 213, 225, 0.8)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            textTransform: "none",
            letterSpacing: "0.01em",
          }}
        >
          {outcome.kind === "SOLD" ? (
            <>
              <span style={{ color: accentColor, fontWeight: 700 }}>Sold</span>
              {outcome.amount != null && outcome.amount > 0
                ? ` at ${formatObsFullAmount(outcome.amount, auctionUnit)}`
                : ""}
              {outcome.teamName ? ` to ${outcome.teamName}` : ""}
            </>
          ) : outcome.kind === "DEFERRED" ? (
            <span style={{ color: accentColor, fontWeight: 700 }}>was deferred</span>
          ) : (
            <span style={{ color: accentColor, fontWeight: 700 }}>was unsold</span>
          )}
        </span>
      </div>
    </div>
  );
}

export function WaitingScene({
  model,
  lastOutcome,
  auctionUnit = "rupee",
}: {
  model: WaitingSceneModel;
  lastOutcome?: SubtleOutcomeInfo | null;
  auctionUnit?: ObsAuctionUnit;
}) {
  if (lastOutcome) {
    return (
      <div className="bw-lt-row bw-lt-solid bw-scene-fade-in">
        <div
          className="bw-seg bw-seg-grow"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "24px" }}
        >
          <SubtleLastOutcome outcome={lastOutcome} auctionUnit={auctionUnit} />
          <div style={{ display: "flex", alignItems: "center", gap: "14px", marginRight: "auto", marginLeft: "auto" }}>
            <span className="bw-pulse-dot" />
            <div className="bw-stack">
              <span className="bw-kicker">STANDBY</span>
              <strong className="bw-headline">{model.headline}</strong>
              {model.subline && <small className="bw-sub">{model.subline}</small>}
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="bw-lt-row bw-lt-solid">
      <div className="bw-seg bw-seg-grow bw-center">
        <span className="bw-pulse-dot" />
        <div className="bw-stack">
          <span className="bw-kicker">STANDBY</span>
          <strong className="bw-headline">{model.headline}</strong>
          {model.subline && <small className="bw-sub">{model.subline}</small>}
        </div>
      </div>
    </div>
  );
}

function getHeadlinePlayerFontSize(name: string): string {
  const len = (name || "").trim().length;
  if (len <= 14) return "44px";
  if (len <= 18) return "36px";
  if (len <= 22) return "30px";
  if (len <= 26) return "25px";
  return "21px";
}

/** Natural letterforms. Shrinks only when the words would run past the given share of the bar. */
function prizeLineSize(text: string, maxPx: number, widthRatio: number): number {
  const len = Math.max(text.trim().length, 1);
  const fit = (1920 * widthRatio) / (len * 0.55);
  return Math.round(Math.min(maxPx, fit));
}

export function PrizePlate({ line1, line2 }: { line1: string; line2: string }) {
  return (
    <div className="bw-lt-row bw-lt-solid bw-prize-plate" data-prize-plate="">
      <div className="bw-prize-copy">
        <div className="bw-prize-title-row">
          <span className="bw-prize-rule" aria-hidden />
          <strong className="bw-prize-line1" style={{ fontSize: `${prizeLineSize(line1, 104, 0.56)}px` }}>
            {line1}
          </strong>
          <span className="bw-prize-rule" aria-hidden />
        </div>
        <span className="bw-prize-line2" style={{ fontSize: `${prizeLineSize(line2, 34, 0.7)}px` }} title={line2}>
          {line2}
        </span>
      </div>
    </div>
  );
}

function formatObsHistoryAmount(amount: number, unit: ObsAuctionUnit = "rupee"): string {
  const sym = unit === "points" ? "" : "₹";
  const suf = unit === "points" ? " PT." : "";
  if (amount >= 10000000) {
    return `${sym}${(amount / 10000000).toFixed(2)} CR${suf}`;
  }
  if (amount >= 100000) {
    const l = amount / 100000;
    return `${sym}${Number.isInteger(l) ? l : l.toFixed(2).replace(/\.?0+$/, "")} LAKH${suf}`;
  }
  return `${sym}${amount.toLocaleString("en-IN")}${suf}`;
}

export function ObsPlayerHistoryChip({
  tournamentId,
  playerId,
  features,
  auctionUnit = "rupee",
}: {
  tournamentId?: number;
  playerId?: number | string | null;
  features?: unknown;
  auctionUnit?: ObsAuctionUnit;
}) {
  const numericPlayerId = typeof playerId === "string" ? parseInt(playerId, 10) : playerId;
  const isEnabled = Boolean(
    tournamentId &&
    numericPlayerId &&
    !isNaN(numericPlayerId) &&
    numericPlayerId > 0 &&
    isObsHistoryEnabled(features as any)
  );

  const { data: history } = usePlayerAuctionHistory({
    tournamentId: tournamentId ?? 0,
    playerId: numericPlayerId,
    enabled: isEnabled,
  });

  if (!isEnabled || !history?.bestSoldRecord) {
    return null;
  }

  const { bestSoldRecord, lastSoldRecord, hasTop5Badge, isBestTop5 } = history;
  const isTop5 = hasTop5Badge || isBestTop5 || bestSoldRecord.isTop5 || lastSoldRecord?.isTop5;
  const isSameEvent = Boolean(
    bestSoldRecord &&
    lastSoldRecord &&
    (
      (history.records && history.records.length <= 1) ||
      (history.totalSoldAppearances && history.totalSoldAppearances <= 1) ||
      String(bestSoldRecord.tournamentId) === String(lastSoldRecord.tournamentId) ||
      (bestSoldRecord.soldPrice === lastSoldRecord.soldPrice && bestSoldRecord.tournamentName === lastSoldRecord.tournamentName)
    )
  );

  return (
    <div
      data-obs-player-history-chip
      style={{
        marginTop: "4px",
        paddingTop: "3px",
        borderTop: "1px solid var(--bw-line, rgba(212, 175, 55, 0.25))",
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        minWidth: 0,
        maxWidth: "100%",
        lineHeight: 1.15,
      }}
    >
      {isSameEvent ? (
        <>
          <div
            style={{
              fontSize: "11px",
              fontWeight: 800,
              color: "var(--bw-gold, #f59e0b)",
              textTransform: "uppercase",
              letterSpacing: "0.03em",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={`PAST HIGHEST & LAST AUCTION: ${formatObsHistoryAmount(bestSoldRecord.soldPrice, auctionUnit)}${isTop5 ? " · PAST TOURNAMENT TOP 5" : ""}`}
          >
            PAST HIGHEST &amp; LAST AUCTION: {formatObsHistoryAmount(bestSoldRecord.soldPrice, auctionUnit)}
            {isTop5 ? " · PAST TOURNAMENT TOP 5" : ""}
          </div>
          <div
            style={{
              fontSize: "10px",
              fontWeight: 700,
              color: "var(--bw-ink-dim, rgba(255, 255, 255, 0.85))",
              textTransform: "uppercase",
              letterSpacing: "0.02em",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={`${lastSoldRecord?.buyingTeamName ? `BOUGHT BY ${lastSoldRecord.buyingTeamName}` : ""}${bestSoldRecord.tournamentName ? ` (${bestSoldRecord.tournamentName})` : ""}`}
          >
            {lastSoldRecord?.buyingTeamName ? `BOUGHT BY ${lastSoldRecord.buyingTeamName}` : ""}
            {bestSoldRecord.tournamentName ? ` (${bestSoldRecord.tournamentName})` : ""}
          </div>
        </>
      ) : (
        <>
          <div
            style={{
              fontSize: "11px",
              fontWeight: 800,
              color: "var(--bw-gold, #f59e0b)",
              textTransform: "uppercase",
              letterSpacing: "0.03em",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={`HIGHEST PRICE IN PAST AUCTIONS: ${formatObsHistoryAmount(bestSoldRecord.soldPrice, auctionUnit)}${isTop5 ? " · PAST TOURNAMENT TOP 5" : ""}`}
          >
            HIGHEST PRICE IN PAST AUCTIONS: {formatObsHistoryAmount(bestSoldRecord.soldPrice, auctionUnit)}
            {isTop5 ? " · PAST TOURNAMENT TOP 5" : ""}
          </div>
          {lastSoldRecord ? (
            <div
              style={{
                fontSize: "10px",
                fontWeight: 700,
                color: "var(--bw-ink-dim, rgba(255, 255, 255, 0.85))",
                textTransform: "uppercase",
                letterSpacing: "0.02em",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
              title={`PRICE IN MOST RECENT AUCTION: ${formatObsHistoryAmount(lastSoldRecord.soldPrice, auctionUnit)}${lastSoldRecord.buyingTeamName ? ` · BOUGHT BY ${lastSoldRecord.buyingTeamName}` : ""}`}
            >
              PRICE IN MOST RECENT AUCTION: {formatObsHistoryAmount(lastSoldRecord.soldPrice, auctionUnit)}
              {lastSoldRecord.buyingTeamName ? ` · BOUGHT BY ${lastSoldRecord.buyingTeamName}` : ""}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

export function AuctionScene({
  model,
  teams = [],
  auctionUnit = "rupee",
  tournamentId,
  features,
}: {
  model: AuctionSceneModel;
  teams?: TeamPurse[];
  auctionUnit?: ObsAuctionUnit;
  tournamentId?: number;
  features?: unknown;
}) {
  const { player } = model;
  const roleText = (player.role || player.category || "PLAYER").trim();

  // Track manual / live bid step per player: FIRST BID -> NEXT BID (never SECOND/THIRD/FOURTH)
  const bidTrackerRef = useRef<{
    playerId: string;
    lastBid: number;
    stepCount: number;
  }>({ playerId: "", lastBid: 0, stepCount: 0 });

  if (bidTrackerRef.current.playerId !== player.id) {
    bidTrackerRef.current = {
      playerId: player.id,
      lastBid: model.currentBid,
      stepCount: model.currentBid > 0 ? 1 : 0,
    };
  } else if (model.currentBid !== bidTrackerRef.current.lastBid) {
    if (model.currentBid > 0) {
      bidTrackerRef.current.stepCount = bidTrackerRef.current.stepCount === 0 ? 1 : bidTrackerRef.current.stepCount + 1;
    }
    bidTrackerRef.current.lastBid = model.currentBid;
  }

  const effectiveStep = Math.max(bidTrackerRef.current.stepCount, model.bidCount);
  const bidLabel =
    model.currentBid <= 0
      ? "OPENING BID"
      : effectiveStep <= 1
        ? "FIRST BID"
        : "NEXT BID";

  return (
    <div className="bw-lt-row bw-lt-solid">
      <div className="bw-seg bw-seg-player" style={{ width: "610px", maxWidth: "650px" }}>
        <div style={{ flexShrink: 0 }}>
          <Avatar name={player.name} photoUrl={player.photoUrl} />
        </div>
        <div className="bw-stack" style={{ minWidth: 0, flex: 1, justifyContent: "center", gap: "6px" }}>
          <strong
            className="bw-headline"
            style={{
              fontSize: getHeadlinePlayerFontSize(player.name),
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              lineHeight: 1.05,
            }}
            title={player.name}
          >
            {player.name}
          </strong>
          <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", lineHeight: 1.15 }}>
            <span
              style={{
                fontSize: "21px",
                fontWeight: 800,
                color: "var(--bw-cyan)",
                textTransform: "uppercase",
                letterSpacing: "0.06em",
              }}
            >
              {roleText}
            </span>
            <span
              style={{
                fontSize: "19px",
                fontWeight: 700,
                color: "var(--bw-ink-dim, rgba(255, 255, 255, 0.85))",
                textTransform: "uppercase",
                letterSpacing: "0.03em",
              }}
            >
              BASE: {formatObsFullAmount(player.basePrice || 0, auctionUnit)}
            </span>
          </div>
          <ObsPlayerHistoryChip
            tournamentId={tournamentId}
            playerId={player.id}
            features={features}
            auctionUnit={auctionUnit}
          />
        </div>
      </div>
      <div className="bw-seg bw-stat bw-stat-hero bw-seg-bid bw-bid-stage">
        <span key={`glow-${player.id}-${model.currentBid}`} className="bw-bid-glow-burst" aria-hidden />
        <span className="bw-kicker bw-gold bw-bid-label">{bidLabel}</span>
        <strong key={`${player.id}-${model.currentBid}`} className="bw-bid bw-bid-pop">
          {formatObsFullAmount(model.currentBid, auctionUnit)}
        </strong>
        {!model.manualBiddingStage && model.bidCount > 0 && (
          <small className="bw-sub">{model.bidCount} {model.bidCount === 1 ? "bid" : "bids"}</small>
        )}
      </div>
      <div className="bw-seg bw-seg-lead">
        {model.leadingTeam ? (
          <div key={model.leadingTeam.teamId} className="bw-lead-inner">
            <Crest text={model.leadingTeam.short} logoUrl={model.leadingTeam.logoUrl} size={62} />
            <div className="bw-stack" style={{ gap: "2px", minWidth: 0 }}>
              <span className="bw-kicker bw-cyan">LEADING</span>
              <strong style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: "280px" }}>
                {model.leadingTeam.name}
              </strong>
              <small className="bw-sub">
                Purse {formatObsFullAmount(model.leadingTeam.purseRemaining, auctionUnit)}
                {model.leadingTeam.maxAllowedBid != null
                  ? ` · Max ${formatObsFullAmount(model.leadingTeam.maxAllowedBid, auctionUnit)}`
                  : ""}
                {model.timerSeconds !== undefined ? ` · ${model.timerSeconds}s` : ""}
              </small>
            </div>
          </div>
        ) : teams.length > 0 ? (
          <TeamPurseLoop
            teams={teams}
            auctionUnit={auctionUnit}
            showMaxBid
            statusLabel={model.manualBiddingStage === "closed" ? "CLOSED" : undefined}
          />
        ) : (
          <div className="bw-stack">
            <span className="bw-kicker">{model.manualBiddingStage === "closed" ? "CLOSED" : "LEADING"}</span>
            <strong className="bw-sub">Awaiting opening bid</strong>
            {model.timerSeconds !== undefined && <small className="bw-sub">{model.timerSeconds}s</small>}
          </div>
        )}
      </div>
    </div>
  );
}

const SOLD_DISPLAY_HOLD_MS = 7000;

export function SoldScene({
  model,
  teams = [],
  auctionUnit = "rupee",
  skipSoldBanner = false,
}: {
  model: SoldSceneModel;
  teams?: TeamPurse[];
  auctionUnit?: ObsAuctionUnit;
  /** When true (e.g. IPL style where IplEventGraphic owns SOLD), show WAITING directly so SOLD never plays twice. */
  skipSoldBanner?: boolean;
}) {
  const roster = teams.length ? teams : [model.team];
  const saleKey = `${model.player.id}-${model.soldPrice}-${model.team.teamId}`;
  const [showWaiting, setShowWaiting] = useState(skipSoldBanner);

  useEffect(() => {
    if (skipSoldBanner) {
      setShowWaiting(true);
      return;
    }
    setShowWaiting(false);
    const timer = window.setTimeout(() => {
      setShowWaiting(true);
    }, SOLD_DISPLAY_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [saleKey, skipSoldBanner]);

  return (
    <div className="bw-lt-row bw-lt-solid">
      {showWaiting ? (
        <div
          key="waiting-after-sold"
          className="bw-seg bw-seg-grow bw-scene-fade-in"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
            alignItems: "center",
            gap: "18px",
            paddingLeft: "0",
            paddingRight: "28px",
          }}
        >
          <SubtleLastOutcome
            outcome={{
              kind: "SOLD",
              playerName: model.player.name,
              photoUrl: model.player.photoUrl,
              amount: model.soldPrice,
              teamName: model.team.name,
            }}
            auctionUnit={auctionUnit}
          />
          <div style={{ display: "flex", alignItems: "center", gap: "14px", whiteSpace: "nowrap" }}>
            <span className="bw-pulse-dot" />
            <div className="bw-stack" style={{ gap: "2px" }}>
              <span className="bw-kicker bw-cyan">UP NEXT</span>
              <strong className="bw-headline" style={{ fontSize: "38px", letterSpacing: "0.04em" }}>
                WAITING FOR THE NEXT PLAYER
              </strong>
            </div>
          </div>
          <div />
        </div>
      ) : (
        <>
          <div className="bw-seg bw-seg-player">
            <Avatar name={model.player.name} photoUrl={model.player.photoUrl} />
            <div className="bw-stack" style={{ minWidth: 0, flex: 1 }}>
              <span className="bw-kicker bw-cyan" style={{ fontSize: "19px" }}>{model.player.role}</span>
              <strong
                className="bw-headline"
                style={{
                  fontSize: getHeadlinePlayerFontSize(model.player.name),
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                }}
                title={model.player.name}
              >
                {model.player.name}
              </strong>
              {model.player.detail ? <small className="bw-sub">{model.player.detail}</small> : null}
            </div>
          </div>
          <div className="bw-seg bw-seg-grow bw-sold-block">
            <div className="bw-sold-line">
              <span key={`badge-${saleKey}`} className="bw-sold-kicker bw-sold-badge-animate">SOLD</span>
              <strong key={`amt-${saleKey}`} className="bw-sold-amount bw-sold-amount-pop">
                {formatObsFullAmount(model.soldPrice, auctionUnit)}
              </strong>
            </div>
            <span className="bw-sold-team">{model.team.name}</span>
          </div>
        </>
      )}
      <div className="bw-seg bw-seg-lead">
        <TeamPurseLoop teams={roster} auctionUnit={auctionUnit} showMaxBid />
      </div>
    </div>
  );
}

function TeamPurseLoop({
  teams,
  auctionUnit = "rupee",
  showMaxBid = false,
  statusLabel,
}: {
  teams: TeamPurse[];
  auctionUnit?: ObsAuctionUnit;
  showMaxBid?: boolean;
  statusLabel?: string;
}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [teams.length]);

  useEffect(() => {
    if (teams.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((value) => (value + 1) % teams.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [teams.length]);

  const team = teams[index % teams.length];
  if (!team) return null;
  const squadSize = team.slotsRemaining;
  const squad = squadSize > 0 ? `${team.playersBought}/${squadSize}` : String(team.playersBought);

  return (
    <div key={team.teamId} className="bw-team-loop">
      <Crest text={team.short} logoUrl={team.logoUrl} size={62} />
      <div className="bw-stack" style={{ gap: "2px", minWidth: 0 }}>
        {statusLabel && (
          <span className="bw-kicker bw-gold" style={{ fontSize: "13px", letterSpacing: "0.14em" }}>
            {statusLabel}
          </span>
        )}
        <strong style={{ maxWidth: "280px" }}>{team.name}</strong>
        <small className="bw-sub">
          Squad {squad} · Purse {formatObsAmount(team.purseRemaining, auctionUnit, { compact: true })}
        </small>
        {showMaxBid && (
          <small className="bw-sub bw-gold" style={{ fontWeight: 700 }}>
            Max Bid {formatObsFullAmount(team.maxAllowedBid ?? team.purseRemaining, auctionUnit)}
          </small>
        )}
      </div>
    </div>
  );
}

export function UnsoldScene({
  model,
  teams = [],
  auctionUnit = "rupee",
  skipUnsoldBanner = false,
}: {
  model: UnsoldSceneModel;
  teams?: TeamPurse[];
  auctionUnit?: ObsAuctionUnit;
  /** When true (e.g. IPL style where IplEventGraphic owns UNSOLD), show WAITING directly so UNSOLD never plays twice. */
  skipUnsoldBanner?: boolean;
}) {
  const outcomeKey = `${model.player.id}-${model.player.name}`;
  const [showWaiting, setShowWaiting] = useState(skipUnsoldBanner);

  useEffect(() => {
    if (skipUnsoldBanner) {
      setShowWaiting(true);
      return;
    }
    setShowWaiting(false);
    const timer = window.setTimeout(() => {
      setShowWaiting(true);
    }, SOLD_DISPLAY_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [outcomeKey, skipUnsoldBanner]);

  if (showWaiting) {
    return (
      <div key="waiting-after-unsold" className="bw-lt-row bw-lt-solid bw-scene-fade-in">
        <div
          className="bw-seg bw-seg-grow"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
            alignItems: "center",
            gap: "18px",
            paddingLeft: "0",
            paddingRight: "28px",
          }}
        >
          <SubtleLastOutcome
            outcome={{
              kind: "UNSOLD",
              playerName: model.player.name,
              photoUrl: model.player.photoUrl,
            }}
            auctionUnit={auctionUnit}
          />
          <div style={{ display: "flex", alignItems: "center", gap: "14px", whiteSpace: "nowrap" }}>
            <span className="bw-pulse-dot" />
            <div className="bw-stack" style={{ gap: "2px" }}>
              <span className="bw-kicker bw-cyan">UP NEXT</span>
              <strong className="bw-headline" style={{ fontSize: "38px", letterSpacing: "0.04em" }}>
                WAITING FOR THE NEXT PLAYER
              </strong>
            </div>
          </div>
          <div />
        </div>
        {teams.length > 0 && (
          <div className="bw-seg bw-seg-lead">
            <TeamPurseLoop teams={teams} auctionUnit={auctionUnit} showMaxBid />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bw-lt-row bw-lt-solid" data-muted>
      <div className="bw-seg bw-seg-player">
        <Avatar name={model.player.name} photoUrl={model.player.photoUrl} />
        <div className="bw-stack" style={{ minWidth: 0, flex: 1 }}>
          <span className="bw-kicker">{model.player.role}</span>
          <strong
            className="bw-headline"
            style={{
              fontSize: getHeadlinePlayerFontSize(model.player.name),
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
            title={model.player.name}
          >
            {model.player.name}
          </strong>
        </div>
      </div>
      <div className="bw-seg bw-seg-grow bw-center">
        <span className="bw-stamp" data-tone="muted">UNSOLD</span>
      </div>
      <div className="bw-seg bw-stat bw-seg-purse">
        <span className="bw-kicker">BASE</span>
        <strong>{formatObsFullAmount(model.player.basePrice, auctionUnit)}</strong>
      </div>
    </div>
  );
}

export function BreakScene({ model, sponsor }: { model: BreakSceneModel; sponsor?: SponsorLogo | undefined }) {
  return (
    <div className="bw-lt-row bw-lt-solid">
      <div className="bw-seg bw-seg-grow bw-center">
        <div className="bw-stack bw-center-text">
          <span className="bw-kicker bw-gold">{model.subline ?? "BREAK"}</span>
          <strong className="bw-headline bw-xl">{model.headline}</strong>
        </div>
      </div>
      {sponsor && (
        <div className="bw-seg bw-seg-result">
          <div className="bw-result-inner">
            <span className="bw-result-kicker">BROUGHT TO YOU BY</span>
            <strong>{sponsor.name}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

export function SummaryScene({
  model,
  auctionUnit = "rupee",
}: {
  model: SummaryModel;
  auctionUnit?: ObsAuctionUnit;
}) {
  const stats = [
    { k: "PLAYERS SOLD", v: String(model.totalSold) },
    { k: "UNSOLD", v: String(model.totalUnsold) },
    { k: "TOTAL SPENT", v: formatObsAmount(model.totalSpent, auctionUnit, { compact: true }) },
  ];
  return (
    <div className="bw-lt-row bw-lt-solid">
      <div className="bw-seg bw-seg-title">
        <span className="bw-kicker bw-gold">AUCTION</span>
        <strong className="bw-headline">SUMMARY</strong>
      </div>
      {stats.map((s, i) => (
        <div key={s.k} className="bw-seg bw-stat bw-stagger" style={{ animationDelay: `${i * 90}ms` }}>
          <span className="bw-kicker">{s.k}</span>
          <strong>{s.v}</strong>
        </div>
      ))}
      {model.highest && (
        <div className="bw-seg bw-seg-result bw-stagger" style={{ animationDelay: "300ms" }}>
          <div className="bw-result-inner">
            <span className="bw-result-kicker">HIGHEST BID</span>
            <strong>{model.highest.playerName}</strong>
            <small>
              {formatObsFullAmount(model.highest.price, auctionUnit)} · {model.highest.teamShort}
            </small>
          </div>
        </div>
      )}
    </div>
  );
}

function top5Subtitle(entry: Top5Model["entries"][number], count: number): string {
  const team = (entry.teamName || entry.teamShort || "").trim();
  const role = entry.role.trim();
  const namedRole = role && role.toLowerCase() !== "player" ? role : "";
  if (count <= 3 && namedRole && team) return `${namedRole} · ${team}`;
  return team || namedRole;
}

export function Top5Scene({
  model,
  auctionUnit = "rupee",
}: {
  model: Top5Model;
  auctionUnit?: ObsAuctionUnit;
}) {
  const entries = model.entries.slice(0, 5);
  return (
    <div className="bw-lt-row bw-lt-solid bw-top5-row">
      <div className="bw-top5-brand">
        <span className="bw-kicker bw-gold">TOP 5</span>
        <strong>
          HIGHEST
          <br />
          SOLD
        </strong>
      </div>
      {entries.length === 0 ? (
        <div className="bw-top5-empty">
          <span className="bw-kicker">NO SALES YET</span>
        </div>
      ) : (
        <div className="bw-top5-rail" data-count={entries.length}>
          {entries.map((e, i) => (
            <article
              key={e.rank}
              className="bw-top5-card bw-stagger"
              data-rank={e.rank}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span className="bw-top5-medal">{e.rank}</span>
              <div className="bw-top5-media">
                <div className="bw-top5-avatar-wrap">
                  <Avatar name={e.playerName} photoUrl={e.photoUrl} size={62} />
                </div>
                <div className="bw-top5-crest-wrap">
                  <Crest
                    text={e.teamShort || (e.teamName ? e.teamName.slice(0, 3).toUpperCase() : "TM")}
                    logoUrl={e.teamLogoUrl}
                    size={28}
                  />
                </div>
              </div>
              <div className="bw-top5-copy">
                <strong title={e.playerName}>{e.playerName}</strong>
                <small>{top5Subtitle(e, entries.length)}</small>
                <span className="bw-top5-price">{formatObsFullAmount(e.price, auctionUnit)}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

const TEAM_ROTATE_INTERVAL_MS = 4000;

function getTeamNameFontSize(name: string): string {
  const len = (name || "").trim().length;
  if (len <= 14) return "40px";
  if (len <= 18) return "34px";
  if (len <= 22) return "29px";
  if (len <= 26) return "25px";
  return "22px";
}

export function TeamScene({
  model,
  teams = [],
  auctionUnit = "rupee",
}: {
  model: TeamModel;
  teams?: TeamPurse[];
  auctionUnit?: ObsAuctionUnit;
}) {
  const rotationList = useMemo(() => {
    if (model.allTeams && model.allTeams.length > 0) {
      return model.allTeams;
    }
    if (teams.length > 1) {
      return teams.map((t) => ({
        team: t,
        squad: t.teamId === model.team.teamId ? model.squad : [],
      }));
    }
    return [{ team: model.team, squad: model.squad }];
  }, [model.allTeams, model.team, model.squad, teams]);

  const initialIndex = useMemo(() => {
    const idx = rotationList.findIndex((entry) => entry.team.teamId === model.team.teamId);
    return idx >= 0 ? idx : 0;
  }, [rotationList, model.team.teamId]);

  const [activeIndex, setActiveIndex] = useState(initialIndex);

  useEffect(() => {
    setActiveIndex(initialIndex);
  }, [initialIndex, rotationList.length]);

  useEffect(() => {
    if (model.cycleTeams === false || rotationList.length < 2) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % rotationList.length);
    }, TEAM_ROTATE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [model.cycleTeams, rotationList.length]);

  const current = rotationList[activeIndex % rotationList.length] ?? { team: model.team, squad: model.squad };
  const { team, squad } = current;

  const purseText = formatObsAmount(team.purseRemaining, auctionUnit, { compact: true });
  const purseFontSize = purseText.length >= 10 ? "32px" : purseText.length >= 8 ? "36px" : "42px";

  return (
    <div key={team.teamId} className="bw-lt-row bw-lt-solid bw-team-row bw-scene-fade-in" data-scene="team">
      <div className="bw-seg bw-seg-player bw-team-hero" style={{ overflow: "hidden", paddingRight: "36px" }}>
        <div className="bw-team-crest">
          <Crest text={team.short} logoUrl={team.logoUrl} size={104} />
        </div>
        <div className="bw-stack" style={{ minWidth: 0, flex: 1, gap: "4px" }}>
          <span className="bw-kicker bw-cyan">
            SQUAD{rotationList.length > 1 ? ` · ${(activeIndex % rotationList.length) + 1}/${rotationList.length}` : ""}
          </span>
          <strong
            className="bw-headline bw-team-name"
            style={{
              fontSize: getTeamNameFontSize(team.name),
              whiteSpace: "normal",
              lineHeight: 1.05,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
            title={team.name}
          >
            {team.name}
          </strong>
          <small className="bw-sub">
            {team.playersBought} bought · {team.slotsRemaining} slots left
          </small>
        </div>
      </div>
      <div className="bw-seg bw-seg-grow bw-squad-row" style={{ paddingLeft: "36px" }}>
        {squad.slice(0, 6).map((p, i) => (
          <span key={`${p.name}-${i}`} className="bw-squad-chip bw-stagger" style={{ animationDelay: `${i * 40}ms` }}>
            <b>{p.name}</b>
            <small>
              {p.role} · {formatObsFullAmount(p.price, auctionUnit)}
            </small>
          </span>
        ))}
      </div>
      <div className="bw-seg bw-stat bw-seg-purse" style={{ width: "300px", paddingLeft: "34px", paddingRight: "28px" }}>
        <span className="bw-kicker bw-gold">PURSE LEFT</span>
        <strong style={{ fontSize: purseFontSize, whiteSpace: "nowrap" }}>{purseText}</strong>
      </div>
    </div>
  );
}
