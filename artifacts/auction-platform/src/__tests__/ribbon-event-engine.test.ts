import { describe, expect, it } from "vitest";
import {
  advanceRibbonIdleRotation,
  applyRibbonEvent,
  clearRibbonActiveEvent,
  completeRibbonEvent,
  createInitialRibbonEngineState,
  getEventDurationMs,
} from "../components/display/ribbon/ribbon-event-engine";
import { DEFAULT_RIBBON_TIMING_CONFIG } from "../components/display/ribbon/types";
import {
  buildAllRibbonSponsors,
  buildRibbonSponsors,
} from "../components/display/ribbon/ribbon-data-adapter";
import { fitSingleLineCqH } from "../components/display/ribbon/ribbon-fit";
import { SponsorPriorityType } from "@/lib/sponsor-logo";

describe("Stage Ribbon LED — event engine", () => {
  it("starts in TOURNAMENT_BRANDING with no active event", () => {
    const s = createInitialRibbonEngineState();
    expect(s.activeState).toBe("TOURNAMENT_BRANDING");
    expect(s.activeEvent).toBeNull();
    expect(s.teamIndex).toBe(0);
  });

  it("rotates deterministically through EVERY registered team without skipping", () => {
    const teamCount = 5;
    let state = createInitialRibbonEngineState();
    const seenTeams = new Set<number>();

    for (let i = 0; i < 16; i++) {
      state = advanceRibbonIdleRotation(state, teamCount, 3);
      if (state.activeState === "TEAM_SPONSOR_SHOWCASE" && state.showcaseKind === "team") {
        seenTeams.add(state.teamIndex);
      }
    }

    expect([...seenTeams].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("immediately preempts PLAYER_INTRO when PLAYER_SOLD arrives", () => {
    const initial = createInitialRibbonEngineState();
    const intro = applyRibbonEvent(initial, {
      eventId: "intro:10:1",
      type: "PLAYER_INTRO",
      sequence: 1,
      timestampMs: 1000,
      player: {
        id: "10",
        name: "Rohan Verma",
        role: "Batsman",
        city: "Delhi",
        photoUrl: null,
        serialNo: 10,
        categoryName: "A",
        basePriceLabel: "₹ 10 L",
      },
    });
    expect(intro.accepted).toBe(true);
    expect(intro.next.activeState).toBe("PLAYER_INTRO");

    const sold = applyRibbonEvent(intro.next, {
      eventId: "outcome:sold:10:500000",
      type: "PLAYER_SOLD",
      sequence: 2,
      timestampMs: 2500,
      outcome: {
        playerId: "10",
        playerName: "Rohan Verma",
        photoUrl: null,
        amountLabel: "₹ 5,00,000",
        teamName: "Royal Strikers",
      },
    });
    expect(sold.accepted).toBe(true);
    expect(sold.next.activeState).toBe("PLAYER_SOLD");
    expect(sold.next.activeEvent?.eventId).toBe("outcome:sold:10:500000");

    // Completing old intro must NOT clobber SOLD
    const afterStaleIntroComplete = completeRibbonEvent(sold.next, "intro:10:1");
    expect(afterStaleIntroComplete.activeState).toBe("PLAYER_SOLD");

    // Completing SOLD returns cleanly to TOURNAMENT_BRANDING
    const afterSoldComplete = completeRibbonEvent(
      sold.next,
      "outcome:sold:10:500000",
    );
    expect(afterSoldComplete.activeState).toBe("TOURNAMENT_BRANDING");
    expect(afterSoldComplete.activeEvent).toBeNull();
  });

  it("rejects duplicate events and stale lower-sequence events", () => {
    const initial = createInitialRibbonEngineState();
    const first = applyRibbonEvent(initial, {
      eventId: "outcome:sold:10:500000",
      type: "PLAYER_SOLD",
      sequence: 10,
      timestampMs: 5000,
    });
    expect(first.accepted).toBe(true);

    // Duplicate eventId
    const dup = applyRibbonEvent(first.next, {
      eventId: "outcome:sold:10:500000",
      type: "PLAYER_SOLD",
      sequence: 11,
      timestampMs: 6000,
    });
    expect(dup.accepted).toBe(false);

    // Stale lower sequence
    const stale = applyRibbonEvent(first.next, {
      eventId: "intro:9:5",
      type: "PLAYER_INTRO",
      sequence: 5,
      timestampMs: 6000,
    });
    expect(stale.accepted).toBe(false);
  });

  it("keeps PLAYER_DEFERRED strictly distinct from PLAYER_UNSOLD", () => {
    const initial = createInitialRibbonEngineState();
    const deferred = applyRibbonEvent(initial, {
      eventId: "outcome:deferred:22",
      type: "PLAYER_DEFERRED",
      sequence: 1,
      timestampMs: 1000,
      outcome: {
        playerId: "22",
        playerName: "Vikram Patel",
        photoUrl: null,
      },
    });
    expect(deferred.accepted).toBe(true);
    expect(deferred.next.activeState).toBe("PLAYER_DEFERRED");
    expect(deferred.next.activeState).not.toBe("PLAYER_UNSOLD");
  });

  it("alternates single-entity team and sponsor showcases so only one appears per frame", () => {
    let state = createInitialRibbonEngineState();
    const seenKinds: string[] = [];
    const seenSponsors = new Set<number>();

    for (let i = 0; i < 14; i++) {
      state = advanceRibbonIdleRotation(state, 3, 3);
      if (state.activeState === "TEAM_SPONSOR_SHOWCASE") {
        seenKinds.push(state.showcaseKind);
        if (state.showcaseKind === "sponsor") {
          seenSponsors.add(state.sponsorIndex);
        }
      }
    }

    expect(seenKinds).toContain("team");
    expect(seenKinds).toContain("sponsor");
    expect([...seenSponsors].sort()).toEqual([0, 1, 2]);
  });

  it("handles full rehearsal: Intro -> UNSOLD -> Intro -> DEFERRED -> re-auction -> SOLD", () => {
    let s = createInitialRibbonEngineState();

    // 1. Next player -> PLAYER_INTRO
    s = applyRibbonEvent(s, {
      eventId: "intro:101:10",
      type: "PLAYER_INTRO",
      sequence: 10,
      timestampMs: 1000,
    }).next;
    expect(s.activeState).toBe("PLAYER_INTRO");

    // 2. Player Intro -> UNSOLD (interrupts intro immediately)
    s = applyRibbonEvent(s, {
      eventId: "outcome:unsold:101:0:0:v11",
      type: "PLAYER_UNSOLD",
      sequence: 11,
      timestampMs: 2000,
    }).next;
    expect(s.activeState).toBe("PLAYER_UNSOLD");
    s = completeRibbonEvent(s, "outcome:unsold:101:0:0:v11");
    expect(s.activeState).toBe("TOURNAMENT_BRANDING");

    // 3. Next player -> PLAYER_INTRO -> DEFERRED
    s = applyRibbonEvent(s, {
      eventId: "intro:102:12",
      type: "PLAYER_INTRO",
      sequence: 12,
      timestampMs: 3000,
    }).next;
    s = applyRibbonEvent(s, {
      eventId: "outcome:deferred:102:0:0:v13",
      type: "PLAYER_DEFERRED",
      sequence: 13,
      timestampMs: 4000,
    }).next;
    expect(s.activeState).toBe("PLAYER_DEFERRED");

    // 4. Deferred player returns to queue and is DEFERRED again (versioned eventId accepted)
    const reDeferred = applyRibbonEvent(s, {
      eventId: "outcome:deferred:102:0:0:v15",
      type: "PLAYER_DEFERRED",
      sequence: 15,
      timestampMs: 6000,
    });
    expect(reDeferred.accepted).toBe(true);
    s = reDeferred.next;

    // 5. Rapid consecutive outcome: DEFERRED preempted immediately by SOLD for player 102
    const finalSold = applyRibbonEvent(s, {
      eventId: "outcome:sold:102:750000:5:v16",
      type: "PLAYER_SOLD",
      sequence: 16,
      timestampMs: 6500,
    });
    expect(finalSold.accepted).toBe(true);
    expect(finalSold.next.activeState).toBe("PLAYER_SOLD");
    expect(completeRibbonEvent(finalSold.next, "outcome:sold:102:750000:5:v16").activeState).toBe(
      "TOURNAMENT_BRANDING",
    );
  });
});

describe("Stage Ribbon LED — sponsor hierarchy adapter", () => {
  it("orders TITLE -> CO_SPONSOR -> other partners and preserves labels", () => {
    const json = JSON.stringify([
      { name: "Local Print", url: "https://example.com/c.png", type: "Printing Partner" },
      { name: "Prime Bank", url: "https://example.com/b.png", isCoSponsor: true, type: "Co-Sponsor" },
      { name: "Apex Energy", url: "https://example.com/a.png", isTitleSponsor: true, type: "Title Sponsor" },
    ]);

    const result = buildRibbonSponsors(json);
    expect(result.map((s) => s.tier)).toEqual([
      SponsorPriorityType.TITLE,
      SponsorPriorityType.CO_SPONSOR,
      SponsorPriorityType.NORMAL,
    ]);
    expect(result[0].name).toBe("Apex Energy");
    expect(result[0].categoryLabel).toBe("TITLE SPONSOR");
    expect(result[2].categoryLabel).toBe("PRINTING PARTNER");
  });

  it("merges team-level sponsors as separate single-sponsor entries", () => {
    const all = buildAllRibbonSponsors(
      JSON.stringify([{ name: "CCCPL", url: "https://example.com/cccpl.png", type: "Wicket Sponsors" }]),
      [
        {
          id: "1",
          name: "SP Titans",
          short: "SPT",
          color: "#38BDF8",
          logoUrl: null,
          sponsorName: "Titans Co",
          sponsorLogoUrl: null,
        },
      ],
    );
    expect(all).toHaveLength(2);
    expect(all[1].name).toBe("Titans Co");
    expect(all[1].categoryLabel).toBe("SPT TEAM SPONSOR");
  });

  it("scales down long strings in fitSingleLineCqH without truncating on 26:2", () => {
    const shortSize = Number.parseFloat(
      fitSingleLineCqH("CCCPL", 50, { maxCqH: 60, minCqH: 10 }),
    );
    const longSize = Number.parseFloat(
      fitSingleLineCqH("GOLDEN BALL SPONSOR — DARPAN HOME SOLUTION PRIVATE LIMITED", 50, {
        maxCqH: 60,
        minCqH: 10,
      }),
    );
    expect(shortSize).toBe(60);
    expect(longSize).toBeLessThan(20);
    expect(longSize).toBeGreaterThanOrEqual(10);
  });

  it("enforces 2s NEW PLAYER announcement + minimum 10s reveal duration", () => {
    expect(DEFAULT_RIBBON_TIMING_CONFIG.playerIntroAnnouncementMs).toBe(2000);
    expect(DEFAULT_RIBBON_TIMING_CONFIG.playerIntroDurationMs).toBeGreaterThanOrEqual(10000);
    expect(getEventDurationMs("PLAYER_INTRO", DEFAULT_RIBBON_TIMING_CONFIG)).toBe(12000);
    expect(
      getEventDurationMs("PLAYER_INTRO", {
        ...DEFAULT_RIBBON_TIMING_CONFIG,
        playerIntroDurationMs: 4000,
      }),
    ).toBe(12000);
  });

  it("replaces an active PLAYER_INTRO cleanly when a newer PLAYER_INTRO arrives", () => {
    const initial = createInitialRibbonEngineState();
    const first = applyRibbonEvent(initial, {
      eventId: "intro:10:1",
      type: "PLAYER_INTRO",
      sequence: 1,
      timestampMs: 1000,
    });
    expect(first.accepted).toBe(true);

    const second = applyRibbonEvent(first.next, {
      eventId: "intro:11:2",
      type: "PLAYER_INTRO",
      sequence: 2,
      timestampMs: 2500,
    });
    expect(second.accepted).toBe(true);
    expect(second.next.activeEvent?.eventId).toBe("intro:11:2");

    // Stale timer completion for first intro must NOT clear second intro
    const afterStale = completeRibbonEvent(second.next, "intro:10:1");
    expect(afterStale.activeState).toBe("PLAYER_INTRO");
    expect(afterStale.activeEvent?.eventId).toBe("intro:11:2");
  });

  it("clears active PLAYER_SOLD immediately when operator triggers a manual Ribbon mode", () => {
    const initial = createInitialRibbonEngineState();
    const sold = applyRibbonEvent(initial, {
      eventId: "outcome:sold:51:50000:2:v9",
      type: "PLAYER_SOLD",
      sequence: 9,
      timestampMs: 5000,
    });
    expect(sold.next.activeState).toBe("PLAYER_SOLD");
    expect(sold.next.activeEvent).not.toBeNull();

    const preempted = clearRibbonActiveEvent(sold.next);
    expect(preempted.activeEvent).toBeNull();
    expect(preempted.activeState).toBe("TOURNAMENT_BRANDING");
    expect(preempted.transitionSeq).toBe(sold.next.transitionSeq + 1);

    // No-op when no active event is playing
    expect(clearRibbonActiveEvent(preempted)).toBe(preempted);
  });
});
