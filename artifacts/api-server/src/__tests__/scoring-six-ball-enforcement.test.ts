import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { store, resetStore, makeDbMock } = vi.hoisted(() => {
  type Row = Record<string, any>;
  const store = {
    tournament: {
      id: 42,
      sport: "cricket",
      auctionEnabled: true,
      scoringEnabled: true,
    },
    presets: [] as Row[],
    nextPresetId: 10,
  };

  function resetStore() {
    store.tournament = {
      id: 42,
      sport: "cricket",
      auctionEnabled: true,
      scoringEnabled: true,
    };
    store.presets = [
      {
        id: 1,
        tournamentId: 42,
        name: "Default Box",
        description: null,
        variantId: "cricket.box",
        ruleProfileId: "cricket.box.corporate_standard",
        ruleProfileVersion: "1.0.0",
        ruleOverridesJson: { values: { "cricket.match.balls_per_over": 6 } },
        squadRulesJson: null,
        isDefault: true,
        updatedAt: new Date(),
      },
    ];
    store.nextPresetId = 10;
  }

  function makeDbMock(tournamentsTableRef: unknown) {
    resetStore();
    return {
      select: vi.fn(() => ({
        from: vi.fn((table: unknown) => {
          const rows =
            table === tournamentsTableRef ? [store.tournament] : [...store.presets];
          return {
            where: vi.fn(() => ({
              limit: vi.fn(async () => rows.slice(0, 1)),
              orderBy: vi.fn(async () => rows),
            })),
          };
        }),
      })),
      insert: vi.fn(() => ({
        values: vi.fn((vals: Row) => ({
          returning: vi.fn(async () => {
            const created = { id: store.nextPresetId++, ...vals };
            store.presets.push(created);
            return [created];
          }),
        })),
      })),
      update: vi.fn(() => ({
        set: vi.fn((patch: Row) => ({
          where: vi.fn(() => ({
            returning: vi.fn(async () => {
              const first = store.presets[0];
              if (!first) return [];
              Object.assign(first, patch);
              return [first];
            }),
          })),
        })),
      })),
      execute: vi.fn(async () => ({ rows: [] })),
    };
  }

  return { store, resetStore, makeDbMock };
});

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: makeDbMock(actual.tournamentsTable),
  };
});

vi.mock("../lib/scoring-realtime", () => ({
  publishScoringRealtime: vi.fn(async () => {}),
  subscribeScoringRealtime: vi.fn(() => () => {}),
}));

vi.mock("../lib/scoring-feature", () => ({
  scoringFeatureMiddleware: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../middleware/require-organizer", () => ({
  isTournamentOrganizer: async () => true,
  requireTournamentOrganizer: async () => true,
}));

vi.mock("./sponsor-media", () => ({
  default: express.Router(),
  parseSponsorMediaDirectorCue: () => null,
}));

vi.mock("../lib/scoring-service", () => ({
  ScoringServiceError: class ScoringServiceError extends Error {
    status: number;
    code: string;
    constructor(msg: string, status = 400, code = "SCORING_ERROR") {
      super(msg);
      this.status = status;
      this.code = code;
    }
  },
  createScoringMatch: vi.fn(async (tournamentId: number, input: any) => ({
    match: {
      id: 700,
      tournamentId,
      fixtureId: input.fixtureId ?? null,
      rulePresetId: input.rulePresetId ?? null,
      sportSlug: "cricket",
      homeTeamId: input.homeTeamId,
      awayTeamId: input.awayTeamId,
      roundName: input.roundName ?? null,
      scheduledAt: null,
      venue: input.venue ?? null,
      status: "scheduled",
      winnerTeamId: null,
      resultSummary: null,
      startedAt: null,
      completedAt: null,
      createdAt: new Date(),
      rulesJson: { overs: input.oversLimit ?? 6, ballsPerOver: 6 },
    },
    state: { matchId: 700, ballsPerOver: 6 },
  })),
  updateScoringMatch: vi.fn(async (tournamentId: number, matchId: number, input: any) => ({
    match: {
      id: matchId,
      tournamentId,
      fixtureId: null,
      sportSlug: "cricket",
      homeTeamId: 10,
      awayTeamId: 20,
      roundName: null,
      scheduledAt: null,
      venue: null,
      status: "scheduled",
      winnerTeamId: null,
      resultSummary: null,
      startedAt: null,
      completedAt: null,
      createdAt: new Date(),
      rulesJson: { overs: input.oversLimit ?? 6, ballsPerOver: 6 },
    },
    state: { matchId, ballsPerOver: 6 },
  })),
  listScoringMatches: vi.fn(async () => []),
  getScoringMatch: vi.fn(async () => null),
  appendScoringEvent: vi.fn(),
  undoLastScoringEvent: vi.fn(),
  deleteCricketMatch: vi.fn(),
  resetCricketMatchSetup: vi.fn(),
  getLiveScoringDisplay: vi.fn(),
}));

import {
  createCricketRulePreset,
  updateCricketRulePreset,
} from "../lib/cricket-rule-presets-service";
import scoringRouter from "../routes/scoring";

async function dispatchJson(
  method: "POST" | "PATCH",
  path: string,
  body: Record<string, unknown>,
) {
  const app = express();
  app.use(express.json());
  app.use(scoringRouter);
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("Six-ball enforcement in api-server (P0-5 / P2-1)", () => {
  beforeEach(() => {
    resetStore();
  });

  describe("cricket-rule-presets-service", () => {
    it("rejects non-6 balls_per_over when creating or updating a rule preset", async () => {
      for (const bad of [4, 5, 7, 8]) {
        await expect(
          createCricketRulePreset(42, {
            name: `Invalid ${bad}b`,
            ruleOverridesJson: { values: { "cricket.match.balls_per_over": bad } },
          }),
        ).rejects.toThrow(/Balls per over must be 6/i);

        await expect(
          updateCricketRulePreset(42, 1, {
            ruleOverridesJson: { values: { "cricket.match.balls_per_over": bad } },
          }),
        ).rejects.toThrow(/Balls per over must be 6/i);
      }

      // Also rejects legacy flat ballsPerOver key if passed inside ruleOverridesJson
      await expect(
        createCricketRulePreset(42, {
          name: "Legacy Flat 8b",
          ruleOverridesJson: { ballsPerOver: 8 },
        }),
      ).rejects.toThrow(/Balls per over must be 6/i);
    });

    it("accepts 6 balls_per_over on rule preset create and update", async () => {
      const created = await createCricketRulePreset(42, {
        name: "Standard 6b",
        ruleOverridesJson: { values: { "cricket.match.balls_per_over": 6 } },
      });
      expect(created.name).toBe("Standard 6b");

      const updated = await updateCricketRulePreset(42, 1, {
        ruleOverridesJson: { values: { "cricket.match.balls_per_over": 6 } },
      });
      expect(updated.id).toBe(1);
    });
  });

  describe("HTTP routes /tournaments/:tournamentId/scoring/*", () => {
    it("rejects non-6 ballsPerOver and ruleOverridesJson on POST & PATCH rule-presets with 400", async () => {
      const badCreateSchema = await dispatchJson(
        "POST",
        "/tournaments/42/scoring/rule-presets",
        { name: "Bad 5b", ballsPerOver: 5 },
      );
      expect(badCreateSchema.status).toBe(400);

      const badCreateOverride = await dispatchJson(
        "POST",
        "/tournaments/42/scoring/rule-presets",
        {
          name: "Bad 8b",
          ruleOverridesJson: { values: { "cricket.match.balls_per_over": 8 } },
        },
      );
      expect(badCreateOverride.status).toBe(400);

      const badPatchOverride = await dispatchJson(
        "PATCH",
        "/tournaments/42/scoring/rule-presets/1",
        {
          ruleOverridesJson: { values: { "cricket.match.balls_per_over": 4 } },
        },
      );
      expect(badPatchOverride.status).toBe(400);

      const okCreate = await dispatchJson(
        "POST",
        "/tournaments/42/scoring/rule-presets",
        {
          name: "Valid 6b",
          ballsPerOver: 6,
          ruleOverridesJson: { values: { "cricket.match.balls_per_over": 6 } },
        },
      );
      expect(okCreate.status).toBe(201);
    });

    it("rejects non-6 ballsPerOver on POST & PATCH /matches with 400 and accepts 6", async () => {
      const badCreate = await dispatchJson(
        "POST",
        "/tournaments/42/scoring/matches",
        { homeTeamId: 10, awayTeamId: 20, oversLimit: 6, ballsPerOver: 8 },
      );
      expect(badCreate.status).toBe(400);

      const badPatch = await dispatchJson(
        "PATCH",
        "/tournaments/42/scoring/matches/700",
        { oversLimit: 6, ballsPerOver: 5 },
      );
      expect(badPatch.status).toBe(400);

      const okCreate = await dispatchJson(
        "POST",
        "/tournaments/42/scoring/matches",
        { homeTeamId: 10, awayTeamId: 20, oversLimit: 6, ballsPerOver: 6 },
      );
      expect(okCreate.status).toBe(201);

      const okPatch = await dispatchJson(
        "PATCH",
        "/tournaments/42/scoring/matches/700",
        { oversLimit: 6, ballsPerOver: 6 },
      );
      expect(okPatch.status).toBe(200);
    });
  });
});
