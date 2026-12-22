import { QueryClient } from "@tanstack/react-query";
import { getGetAuctionStateQueryKey } from "@workspace/api-client-react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  applyAuctionSseMessage,
  guardHttpAuctionStateSnapshot,
  resetAuctionEventVersion,
  resetCachedVersionsForTests,
} from "@/lib/sync-auction-sse";
import { parsePresentationContext } from "@/lib/presentation-context";

const TID = 39;

const SPONSOR_BRANDING = {
  kind: "sponsor" as const,
  sponsorId: "sp_1",
  name: "Apex Test Corp",
  logoUrl: "https://cdn.example.com/apex.png",
  tier: "TITLE",
  heading: "Apex Official Title",
  details: "Default Title Sponsor Spotlight",
  seq: 1,
};

const BIDWAR_BRANDING = {
  kind: "bidwar" as const,
  heading: "BIDWAR LIVE",
  info: "Auction Championship",
  seq: 2,
};

function makeQc() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function getPc(qc: QueryClient) {
  const state = qc.getQueryData<{ presentationContext?: unknown }>(getGetAuctionStateQueryKey(TID));
  return parsePresentationContext(state?.presentationContext);
}

describe("Phase 3 Batch 2 — Defect B: OBS V2 initial hydration & live Global Branding SSE sync", () => {
  beforeEach(() => {
    resetCachedVersionsForTests();
  });

  it("1. OBS opens in standby, then receives its first live Global Sponsor trigger", () => {
    const qc = makeQc();
    // Initial SSE snapshot on open (standby, no globalBranding)
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 10,
      state: {
        revision: 5,
        status: "idle",
        presentationContext: { context: "auction", selectedTeamId: null, revision: 0 },
      },
    });
    expect(getPc(qc).globalBranding).toBeUndefined();

    // First live Global Sponsor push
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 11,
      state: {
        revision: 5,
        status: "idle",
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 1,
          globalBranding: SPONSOR_BRANDING,
          globalBrandingSeq: 1,
        },
      },
    });
    expect(getPc(qc).globalBranding).toEqual(SPONSOR_BRANDING);
  });

  it("2. OBS opens in standby, then receives its first live BidWar trigger", () => {
    const qc = makeQc();
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 10,
      state: {
        revision: 5,
        status: "idle",
        presentationContext: { context: "auction", selectedTeamId: null, revision: 0 },
      },
    });

    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 11,
      state: {
        revision: 5,
        status: "idle",
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 1,
          globalBranding: BIDWAR_BRANDING,
          globalBrandingSeq: 2,
        },
      },
    });
    expect(getPc(qc).globalBranding).toEqual(BIDWAR_BRANDING);
  });

  it("3. A live event arriving before initial HTTP snapshot completion is not lost", () => {
    const qc = makeQc();
    // Live SSE event arrives before initial HTTP GET /auction completes
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 12,
      state: {
        revision: 5,
        status: "idle",
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 2,
          globalBranding: SPONSOR_BRANDING,
          globalBrandingSeq: 1,
        },
      },
    });
    expect(getPc(qc).globalBranding).toEqual(SPONSOR_BRANDING);

    // Late initial HTTP GET /auction settles with older presentationContext (revision: 0)
    const staleHttpState = {
      revision: 5,
      status: "idle",
      presentationContext: { context: "auction", selectedTeamId: null, revision: 0 },
    };
    qc.setQueryData(getGetAuctionStateQueryKey(TID), staleHttpState);
    guardHttpAuctionStateSnapshot(qc, TID, staleHttpState);

    expect(getPc(qc).revision).toBe(2);
    expect(getPc(qc).globalBranding).toEqual(SPONSOR_BRANDING);
  });

  it("4. A stale initial snapshot cannot overwrite a newer SSE event", () => {
    const qc = makeQc();
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 20,
      state: {
        revision: 8,
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 4,
          globalBranding: BIDWAR_BRANDING,
          globalBrandingSeq: 2,
        },
      },
    });

    // Older SSE snapshot with lower presentation revision
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 21,
      state: {
        revision: 8,
        presentationContext: { context: "auction", selectedTeamId: null, revision: 1, globalBranding: null },
      },
    });

    expect(getPc(qc).revision).toBe(4);
    expect(getPc(qc).globalBranding).toEqual(BIDWAR_BRANDING);
  });

  it("5. Replace and clear work without reload", () => {
    const qc = makeQc();
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 1,
      state: {
        revision: 5,
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 1,
          globalBranding: SPONSOR_BRANDING,
          globalBrandingSeq: 1,
        },
      },
    });
    expect(getPc(qc).globalBranding?.kind).toBe("sponsor");

    // Replace with BidWar
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 2,
      state: {
        revision: 5,
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 2,
          globalBranding: BIDWAR_BRANDING,
          globalBrandingSeq: 2,
        },
      },
    });
    expect(getPc(qc).globalBranding?.kind).toBe("bidwar");

    // Clear
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 3,
      state: {
        revision: 5,
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 3,
          globalBranding: null,
          globalBrandingSeq: 3,
        },
      },
    });
    expect(getPc(qc).globalBranding).toBeUndefined();
  });

  it("6. Disconnect/reconnect reconstructs the current persistent branding", () => {
    const qc = makeQc();
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 15,
      state: {
        revision: 6,
        presentationContext: { context: "auction", selectedTeamId: null, revision: 1 },
      },
    });

    // Simulate SSE disconnect + reconnect
    resetAuctionEventVersion(TID);
    applyAuctionSseMessage(qc, TID, {
      type: "auction_state",
      version: 18,
      state: {
        revision: 6,
        presentationContext: {
          context: "auction",
          selectedTeamId: null,
          revision: 2,
          globalBranding: SPONSOR_BRANDING,
          globalBrandingSeq: 2,
        },
      },
    });

    expect(getPc(qc).revision).toBe(2);
    expect(getPc(qc).globalBranding).toEqual(SPONSOR_BRANDING);
  });
});
