import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { AuctionState } from "@workspace/api-client-react";
import { BroadcastDirector } from "../../director/broadcast-director";
import type { DirectorContext } from "../../director/types";
import { DEFAULT_BROADCAST_SETTINGS } from "../../types";
import { adaptAuctionToBroadcastFrame } from "../auction-v2-adapter";
import { BroadcastStage } from "../BroadcastStage";
import { parsePresentationContext, type GlobalBrandingPayload } from "@/lib/presentation-context";
import { deriveAuctionDisplayMode, outcomeEventKey, soldRecordFromOutcome, unsoldRecordFromOutcome } from "@/lib/auction-display-status";

function renderStage(props: Parameters<typeof BroadcastStage>[0]): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(BroadcastStage, props),
    ),
  );
}

const SPONSOR_A: GlobalBrandingPayload = {
  kind: "sponsor",
  sponsorId: "sp_1",
  name: "Apex Test Corp",
  logoUrl: "https://cdn.example.com/apex.png",
  tier: "TITLE",
  heading: "Apex Official Title",
  details: "Default Title Sponsor Spotlight",
  seq: 1,
};

const SPONSOR_B: GlobalBrandingPayload = {
  kind: "sponsor",
  sponsorId: "sp_2",
  name: "Nova Test Labs",
  logoUrl: "https://cdn.example.com/nova.png",
  tier: "CO_SPONSOR",
  heading: "Nova Replacement Spotlight",
  details: "Replacement Details",
  seq: 2,
};

function makeState(overrides: Partial<AuctionState> = {}): AuctionState {
  return {
    tournamentId: 39,
    status: "active",
    revision: 10,
    currentPlayer: null,
    currentBid: null,
    currentBidTeamId: null,
    currentBidTeamName: null,
    currentBidTeamColor: null,
    currentBidTeamLogoUrl: null,
    timerEndsAt: null,
    soldPlayersCount: 0,
    unsoldPlayersCount: 0,
    remainingPlayersCount: 3,
    lastAction: null,
    outcome: null,
    displayOverlay: null,
    teamPurseViewActive: false,
    fortuneWheelActive: false,
    wheelSpinning: false,
    wheelItems: [],
    wheelWinner: null,
    displayCountdown: null,
    teamPurses: [],
    presentationContext: {
      context: "auction",
      selectedTeamId: null,
      revision: 1,
      globalBranding: SPONSOR_A,
      globalBrandingSeq: 1,
    },
    ...overrides,
  } as AuctionState;
}

function makeDirectorCtx(state: AuctionState, nowMs: number): DirectorContext {
  const mode = deriveAuctionDisplayMode(state);
  const sold = soldRecordFromOutcome(mode.outcome);
  const unsold = unsoldRecordFromOutcome(mode.outcome);
  return {
    tournamentId: 39,
    outputTarget: "obs",
    tournamentName: "PHASE3-BATCH2-ACCEPTANCE-TEST",
    tournamentLogoUrl: null,
    auctionStartsAt: null,
    sponsorLogos: [],
    settings: DEFAULT_BROADCAST_SETTINGS,
    isObsMode: true,
    isStaleFeed: false,
    formatAmount: (n) => `₹${n}`,
    resolvePhotoSrc: (u) => u ?? null,
    auctionStatus: state.status ?? "idle",
    currentPlayerId: state.currentPlayer?.id ?? null,
    currentBid: state.currentBid ?? null,
    currentBidTeamId: state.currentBidTeamId ?? null,
    currentBidTeamName: state.currentBidTeamName ?? null,
    currentBidTeamColor: state.currentBidTeamColor ?? null,
    currentBidTeamLogoUrl: state.currentBidTeamLogoUrl ?? null,
    manualBiddingStage: null,
    timerEndsAt: state.timerEndsAt ?? null,
    remainingPlayersCount: state.remainingPlayersCount ?? null,
    currentCategoryName: null,
    playerName: state.currentPlayer?.name ?? null,
    playerPhotoUrl: state.currentPlayer?.photoUrl ?? null,
    playerRole: state.currentPlayer?.role ?? null,
    playerCity: state.currentPlayer?.city ?? null,
    playerBasePrice: state.currentPlayer?.basePrice ?? null,
    playerTag: null,
    displayIsBreak: mode.isBreak,
    breakEndsAt: mode.breakEndsAt,
    breakMessage: mode.breakMessage,
    outcomeType:
      mode.outcome?.type === "sold" || mode.outcome?.type === "unsold" ? mode.outcome.type : null,
    outcomeKey: outcomeEventKey(mode.outcome),
    outcomeIsManual: false,
    soldPlayerName: sold?.playerName ?? null,
    soldPhotoUrl: sold?.photoUrl ?? null,
    soldAmount: sold?.amount ?? null,
    soldTeamName: sold?.teamName ?? null,
    soldTeamColor: sold?.teamColor ?? null,
    soldTeamLogoUrl: sold?.teamLogoUrl ?? null,
    unsoldPlayerName: unsold?.playerName ?? null,
    unsoldPhotoUrl: unsold?.photoUrl ?? null,
    presentationContext: parsePresentationContext(
      (state as { presentationContext?: unknown }).presentationContext,
    ),
    teamPurses: [],
    soldPlayers: [],
    summarySold: 0,
    summaryUnsold: 0,
    summaryRemaining: 3,
    summaryHighestBid: 0,
    summaryHighestBidPlayer: null,
    summaryTopBuyerName: null,
    summaryTopBuyerSpend: 0,
    summaryHighestTeamSpend: 0,
    summaryHighestTeamName: null,
    nowMs,
  };
}

function renderDirectorAndStage(director: BroadcastDirector, state: AuctionState, nowMs: number) {
  const tick = director.tick(makeDirectorCtx(state, nowMs));
  const lovableFrame = adaptAuctionToBroadcastFrame({
    directorFrame: tick.frame,
    tournamentName: "PHASE3-BATCH2-ACCEPTANCE-TEST",
    tournamentLogoUrl: null,
    sponsorLogos: [],
    state,
    teamPurses: [],
    formatAmount: (n) => `₹${n}`,
    isStaleFeed: false,
    feedState: "live",
  });
  const pc = parsePresentationContext((state as { presentationContext?: unknown }).presentationContext);
  const outcomeActive = tick.frame.sceneId === "SOLD" || tick.frame.sceneId === "UNSOLD";
  const html = renderStage({
    frame: lovableFrame,
    outcomeActive,
    globalBranding: pc.globalBranding ?? null,
  });
  return { tick, lovableFrame, outcomeActive, html };
}

describe("Phase 3 Batch 2 — Defect A: OBS V2 Global Branding resumption after UNSOLD/SOLD", () => {
  it("1. Global Branding -> UNSOLD -> outcome expiry -> Global Branding resumes even while between-lots outcome remains on state", () => {
    const director = new BroadcastDirector();
    const initial = makeState({ status: "active" });
    const t0 = renderDirectorAndStage(director, initial, 1000);
    expect(t0.html).toContain('data-obs-takeover="global-branding"');
    expect(t0.html).toContain("Apex Official Title");

    const unsoldState = makeState({
      status: "paused",
      revision: 11,
      lastAction: "UNSOLD: Test Player Three",
      outcome: {
        type: "unsold",
        playerId: 207,
        playerName: "Test Player Three",
        photoUrl: null,
        teamName: null,
        teamColor: null,
        teamLogoUrl: null,
        amount: null,
        isManual: false,
      },
    });

    const duringUnsold = renderDirectorAndStage(director, unsoldState, 2000);
    expect(duringUnsold.tick.frame.sceneId).toBe("UNSOLD");
    expect(duringUnsold.outcomeActive).toBe(true);
    expect(duringUnsold.html).not.toContain('data-obs-takeover="global-branding"');

    // Expire ephemeral hold (betweenLotsOrWaiting still maps lovableFrame.scene to "UNSOLD")
    director.completeEphemeralHold(makeDirectorCtx(unsoldState, 9000));
    const afterExpiry = renderDirectorAndStage(director, unsoldState, 9000);
    expect(afterExpiry.tick.frame.sceneId).toBe("WAITING");
    expect(afterExpiry.lovableFrame.scene).toBe("UNSOLD");
    expect(afterExpiry.outcomeActive).toBe(false);
    expect(afterExpiry.html).toContain('data-obs-takeover="global-branding"');
    expect(afterExpiry.html).toContain("Apex Official Title");
  });

  it("2. Global Branding -> SOLD -> outcome expiry -> Global Branding resumes", () => {
    const director = new BroadcastDirector();
    renderDirectorAndStage(director, makeState({ status: "active" }), 1000);

    const soldState = makeState({
      status: "paused",
      revision: 12,
      lastAction: "SOLD: Test Player Four to Alpha Strikers for ₹1,00,000",
      outcome: {
        type: "sold",
        playerId: 208,
        playerName: "Test Player Four",
        photoUrl: null,
        teamName: "Alpha Strikers",
        teamColor: "#2563EB",
        teamLogoUrl: null,
        amount: 100000,
        isManual: false,
      },
    });

    const duringSold = renderDirectorAndStage(director, soldState, 2000);
    expect(duringSold.tick.frame.sceneId).toBe("SOLD");
    expect(duringSold.outcomeActive).toBe(true);
    expect(duringSold.html).not.toContain('data-obs-takeover="global-branding"');

    director.completeEphemeralHold(makeDirectorCtx(soldState, 11000));
    const afterExpiry = renderDirectorAndStage(director, soldState, 11000);
    expect(afterExpiry.tick.frame.sceneId).toBe("WAITING");
    expect(afterExpiry.outcomeActive).toBe(false);
    expect(afterExpiry.html).toContain('data-obs-takeover="global-branding"');
    expect(afterExpiry.html).toContain("Apex Official Title");
  });

  it("3. Global Branding is replaced during an active outcome; replacement appears after expiry", () => {
    const director = new BroadcastDirector();
    renderDirectorAndStage(director, makeState(), 1000);

    const unsoldWithA = makeState({
      status: "paused",
      lastAction: "UNSOLD: Player A",
      outcome: { type: "unsold", playerId: 1, playerName: "Player A" } as AuctionState["outcome"],
    });
    const duringOutcome = renderDirectorAndStage(director, unsoldWithA, 2000);
    expect(duringOutcome.html).not.toContain('data-obs-takeover="global-branding"');

    // Operator replaces Global Branding while UNSOLD is active
    const unsoldWithB = makeState({
      ...unsoldWithA,
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 2,
        globalBranding: SPONSOR_B,
        globalBrandingSeq: 2,
      },
    });
    const stillDuringOutcome = renderDirectorAndStage(director, unsoldWithB, 3000);
    expect(stillDuringOutcome.outcomeActive).toBe(true);
    expect(stillDuringOutcome.html).not.toContain('data-obs-takeover="global-branding"');

    director.completeEphemeralHold(makeDirectorCtx(unsoldWithB, 9500));
    const afterExpiry = renderDirectorAndStage(director, unsoldWithB, 9500);
    expect(afterExpiry.outcomeActive).toBe(false);
    expect(afterExpiry.html).toContain('data-obs-takeover="global-branding"');
    expect(afterExpiry.html).toContain("Nova Replacement Spotlight");
    expect(afterExpiry.html).not.toContain("Apex Official Title");
  });

  it("4. Global Branding is explicitly cleared during an active outcome; nothing is restored after expiry", () => {
    const director = new BroadcastDirector();
    renderDirectorAndStage(director, makeState(), 1000);

    const unsoldWithA = makeState({
      status: "paused",
      lastAction: "UNSOLD: Player A",
      outcome: { type: "unsold", playerId: 1, playerName: "Player A" } as AuctionState["outcome"],
    });
    renderDirectorAndStage(director, unsoldWithA, 2000);

    const unsoldCleared = makeState({
      ...unsoldWithA,
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 3,
        globalBranding: null,
        globalBrandingSeq: 3,
      },
    });
    director.completeEphemeralHold(makeDirectorCtx(unsoldCleared, 9500));
    const afterExpiry = renderDirectorAndStage(director, unsoldCleared, 9500);
    expect(afterExpiry.outcomeActive).toBe(false);
    expect(afterExpiry.html).not.toContain('data-obs-takeover="global-branding"');
  });

  it("5. A newer presentation revision is not overwritten by an older outcome callback", () => {
    const director = new BroadcastDirector();
    renderDirectorAndStage(director, makeState(), 1000);

    const unsoldWithB = makeState({
      status: "paused",
      lastAction: "UNSOLD: Player B",
      outcome: { type: "unsold", playerId: 2, playerName: "Player B" } as AuctionState["outcome"],
      presentationContext: {
        context: "auction",
        selectedTeamId: null,
        revision: 5,
        globalBranding: SPONSOR_B,
        globalBrandingSeq: 5,
      },
    });
    renderDirectorAndStage(director, unsoldWithB, 2000);

    // Complete hold using latest state (never mutates or regresses presentationContext)
    director.completeEphemeralHold(makeDirectorCtx(unsoldWithB, 9500));
    const afterExpiry = renderDirectorAndStage(director, unsoldWithB, 9500);
    expect(afterExpiry.html).toContain("Nova Replacement Spotlight");
  });

  it("6. Rapid consecutive outcomes do not leave OBS stuck in an outcome state", () => {
    const director = new BroadcastDirector();
    renderDirectorAndStage(director, makeState(), 1000);

    const outcome1 = makeState({
      status: "paused",
      lastAction: "UNSOLD: Player 1",
      outcome: { type: "unsold", playerId: 1, playerName: "Player 1" } as AuctionState["outcome"],
    });
    const r1 = renderDirectorAndStage(director, outcome1, 2000);
    expect(r1.tick.frame.sceneId).toBe("UNSOLD");
    expect(r1.outcomeActive).toBe(true);

    // Rapid second outcome before first expires
    const outcome2 = makeState({
      status: "paused",
      lastAction: "UNSOLD: Player 2",
      outcome: { type: "unsold", playerId: 2, playerName: "Player 2" } as AuctionState["outcome"],
    });
    renderDirectorAndStage(director, outcome2, 3000);

    // First hold completes -> director picks up second outcome -> second hold completes
    director.completeEphemeralHold(makeDirectorCtx(outcome2, 9000));
    const r2 = renderDirectorAndStage(director, outcome2, 9000);
    expect(r2.tick.frame.sceneId).toBe("UNSOLD");

    director.completeEphemeralHold(makeDirectorCtx(outcome2, 16000));
    const settled = renderDirectorAndStage(director, outcome2, 16000);
    expect(settled.tick.frame.sceneId).toBe("WAITING");
    expect(settled.outcomeActive).toBe(false);
    expect(settled.html).toContain('data-obs-takeover="global-branding"');
  });
});
