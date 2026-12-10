import { describe, expect, it } from "vitest";
import {
  resolveScorerHomeTournamentId,
  resolveSelectedLiveMatch,
} from "../cricket-live-selector";

describe("resolveSelectedLiveMatch", () => {
  it("returns null when no live matches exist", () => {
    expect(resolveSelectedLiveMatch([], null)).toBeNull();
    expect(resolveSelectedLiveMatch([], 33)).toBeNull();
  });

  it("defaults to the first featured live match when selectedMatchId is null", () => {
    const matches = [{ id: 33, name: "A" }, { id: 34, name: "B" }];
    expect(resolveSelectedLiveMatch(matches, null)).toEqual({ id: 33, name: "A" });
  });

  it("selects the chosen live match when multiple live matches exist", () => {
    const matches = [{ id: 33, name: "A" }, { id: 34, name: "B" }];
    expect(resolveSelectedLiveMatch(matches, 34)).toEqual({ id: 34, name: "B" });
  });

  it("falls back to the first live match when the previously selected match is no longer live", () => {
    const matches = [{ id: 34, name: "B" }];
    expect(resolveSelectedLiveMatch(matches, 33)).toEqual({ id: 34, name: "B" });
  });
});

describe("resolveScorerHomeTournamentId", () => {
  it("returns 0 when logged out and no ?tid= query exists even if stale savedTid=10 is present", () => {
    expect(
      resolveScorerHomeTournamentId({
        tidFromQuery: 0,
        session: null,
        tournamentIdInput: "",
        savedTid: 10,
      }),
    ).toBe(0);
  });

  it("prefers valid URL ?tid= query over session and savedTid", () => {
    expect(
      resolveScorerHomeTournamentId({
        tidFromQuery: 26,
        session: { tournamentId: 10, tournaments: [{ id: 26 }] },
        tournamentIdInput: "10",
        savedTid: 10,
      }),
    ).toBe(26);
  });

  it("falls back to assigned tournament when session.tournamentId is stale", () => {
    expect(
      resolveScorerHomeTournamentId({
        tidFromQuery: 0,
        session: { tournamentId: 10, tournaments: [{ id: 26 }] },
        tournamentIdInput: "",
        savedTid: 10,
      }),
    ).toBe(26);
  });

  it("preserves authenticated session.tournamentId when assigned", () => {
    expect(
      resolveScorerHomeTournamentId({
        tidFromQuery: 0,
        session: { tournamentId: 26, tournaments: [{ id: 26 }, { id: 27 }] },
        tournamentIdInput: "",
        savedTid: 0,
      }),
    ).toBe(26);
  });
});
