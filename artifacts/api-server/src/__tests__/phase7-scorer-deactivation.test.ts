import express from "express";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const { store, resetStore, makeMockDb } = vi.hoisted(() => {
  type Row = Record<string, any>;
  const store = {
    tournament: {
      id: 10,
      organizerId: 1,
      sport: "cricket",
      auctionEnabled: false,
      scoringEnabled: true,
    },
    officials: [] as Row[],
    accounts: [] as Row[],
    assignments: [] as Row[],
    sessions: [] as Row[],
    locks: [] as Row[],
    matches: [] as Row[],
    audits: [] as Row[],
  };

  function resetStore() {
    store.officials = [
      {
        id: 101,
        tournamentId: 10,
        name: "Scorer One",
        role: "scorer",
        mobile: "+91 9876543210",
        email: null,
        pin: null,
      },
      {
        id: 102,
        tournamentId: 10,
        name: "Scorer Two",
        role: "scorer",
        mobile: "+91 9876500000",
        email: null,
        pin: null,
      },
    ];
    store.accounts = [
      {
        id: 501,
        name: "Scorer One",
        mobile: "9876543210",
        pinHash: "hash1",
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
      },
      {
        id: 502,
        name: "Scorer Two",
        mobile: "9876500000",
        pinHash: "hash2",
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
      },
    ];
    store.assignments = [
      { id: 1, scorerId: 501, tournamentId: 10 },
      { id: 2, scorerId: 502, tournamentId: 10 },
    ];
    const expiresAt = new Date(Date.now() + 3600_000);
    store.sessions = [
      {
        id: "sess-1",
        scorerId: 501,
        deviceName: "Pad 1",
        ipAddress: "127.0.0.1",
        userAgent: "vitest",
        createdAt: new Date(),
        lastSeenAt: new Date(),
        expiresAt,
        revokedAt: null,
      },
      {
        id: "sess-2",
        scorerId: 502,
        deviceName: "Pad 2",
        ipAddress: "127.0.0.1",
        userAgent: "vitest",
        createdAt: new Date(),
        lastSeenAt: new Date(),
        expiresAt,
        revokedAt: null,
      },
    ];
    store.locks = [
      {
        matchId: 77,
        scorerId: 501,
        sessionId: "sess-1",
        leaseId: "lease-1",
        leaseVersion: 1,
        lockedAt: new Date(),
        lastHeartbeatAt: new Date(),
        expiresAt,
      },
      {
        matchId: 78,
        scorerId: 502,
        sessionId: "sess-2",
        leaseId: "lease-2",
        leaseVersion: 1,
        lockedAt: new Date(),
        lastHeartbeatAt: new Date(),
        expiresAt,
      },
    ];
    store.matches = [
      { id: 77, tournamentId: 10, sportSlug: "cricket", status: "live" },
      { id: 78, tournamentId: 10, sportSlug: "cricket", status: "live" },
    ];
    store.audits = [];
  }

  function mapColName(col: string): string {
    const clean = col.replace(/"/g, "").split(".").pop() ?? col;
    return clean.replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
  }

  function evalWhereSql(row: Row, sql: string, params: unknown[]): boolean {
    const src = sql.trim();
    if (!src) return true;
    const tokens = src.match(/\(|\)|"[^"]+"(?:\."[^"]+")?|\$\d+|is not null|is null|in|and|or|=|>|<|!=|,/gi) ?? [];
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpr(): boolean {
      let left = parseAnd();
      while (peek()?.toLowerCase() === "or") {
        consume();
        const right = parseAnd();
        left = left || right;
      }
      return left;
    }
    function parseAnd(): boolean {
      let left = parseAtom();
      while (peek()?.toLowerCase() === "and") {
        consume();
        const right = parseAtom();
        left = left && right;
      }
      return left;
    }
    function parseAtom(): boolean {
      if (peek() === "(") {
        consume();
        const val = parseExpr();
        if (peek() === ")") consume();
        return val;
      }
      const colTok = consume() ?? "";
      const prop = mapColName(colTok);
      const val = row[prop];
      const op = (consume() ?? "").toLowerCase();
      if (op === "is null") return val == null;
      if (op === "is not null") return val != null;
      if (op === "in") {
        const set: unknown[] = [];
        if (peek() === "(") consume();
        while (peek() && peek() !== ")") {
          const t = consume()!;
          if (t === ",") continue;
          if (t.startsWith("$")) set.push(params[Number(t.slice(1)) - 1]);
        }
        if (peek() === ")") consume();
        return set.includes(val);
      }
      const rhsTok = consume() ?? "";
      const rhs = rhsTok.startsWith("$") ? params[Number(rhsTok.slice(1)) - 1] : rhsTok;
      if (op === "=") return val === rhs;
      if (op === "!=") return val !== rhs;
      if (op === ">") return Number(val) > Number(rhs);
      if (op === "<") return Number(val) < Number(rhs);
      return true;
    }
    return parseExpr();
  }

  function makeFilterFn(dialect: { sqlToQuery: (sql: any) => { sql: string; params: unknown[] } }) {
    return (rows: Row[], cond: any): Row[] => {
      if (!cond) return rows;
      const { sql, params } = dialect.sqlToQuery(cond);
      return rows.filter((r) => evalWhereSql(r, sql, params));
    };
  }

  function makeMockDb(tables: Record<string, any>, filterRows: (rows: Row[], cond: any) => Row[]) {
    resetStore();
    const exec = (): any => ({
      transaction: async (fn: (tx: any) => Promise<any>) => fn(exec()),
      execute: vi.fn(async () => ({ rows: [] })),
      select: vi.fn((cols?: Record<string, any>) => ({
        from: vi.fn((table: unknown) => {
          let base: Row[] = [];
          if (table === tables.tournamentsTable) base = [store.tournament];
          else if (table === tables.scoringOfficialsTable) base = store.officials;
          else if (table === tables.scorerAccountsTable) base = store.accounts;
          else if (table === tables.scorerTournamentAssignmentsTable) base = store.assignments;
          else if (table === tables.scorerSessionsTable) base = store.sessions;
          else if (table === tables.scorerMatchLocksTable) base = store.locks;
          else if (table === tables.scoringMatchesTable) base = store.matches;

          let filtered = base;
          const project = (rows: Row[]) => {
            if (!cols) return rows;
            return rows.map((r) => {
              const obj: Row = {};
              for (const [alias, colRef] of Object.entries(cols)) {
                const name = colRef && typeof colRef === "object" && "name" in colRef ? mapColName(colRef.name) : alias;
                obj[alias] = r[name] ?? r[alias];
              }
              return obj;
            });
          };
          const chain: any = {
            innerJoin: vi.fn(() => chain),
            where: vi.fn((cond: any) => {
              filtered = filterRows(base, cond);
              return chain;
            }),
            orderBy: vi.fn(() => Promise.resolve(project(filtered))),
            limit: vi.fn(async (n: number) => project(filtered).slice(0, n)),
            for: vi.fn(async () => project(filtered)),
            then: (resolve: any, reject: any) =>
              Promise.resolve(project(filtered)).then(resolve, reject),
          };
          return chain;
        }),
      })),
      update: vi.fn((table: unknown) => ({
        set: vi.fn((patch: Row) => {
          if (!patch || Object.keys(patch).length === 0) {
            throw new Error("No values to set");
          }
          return {
            where: vi.fn((cond: any) => {
              let targetRows: Row[] = [];
              if (table === tables.scoringOfficialsTable) targetRows = store.officials;
              else if (table === tables.scorerAccountsTable) targetRows = store.accounts;
              else if (table === tables.scorerSessionsTable) targetRows = store.sessions;
              else if (table === tables.scorerMatchLocksTable) targetRows = store.locks;
              const matched = filterRows(targetRows, cond);
              for (const row of matched) Object.assign(row, patch);
              return {
                returning: vi.fn(async () => matched),
                then: (resolve: any, reject: any) => Promise.resolve(matched).then(resolve, reject),
              };
            }),
          };
        }),
      })),
      insert: vi.fn((table: unknown) => ({
        values: vi.fn((vals: Row) => {
          const row = Array.isArray(vals) ? vals : [vals];
          if (table === tables.scorerAuditLogTable) {
            store.audits.push(...row);
          } else if (table === tables.scorerSessionsTable) {
            store.sessions.push(...row);
          } else if (table === tables.scorerMatchLocksTable) {
            store.locks.push(...row);
          } else if (table === tables.scorerTournamentAssignmentsTable) {
            store.assignments.push(...row);
          }
          const resObj: any = {
            onConflictDoNothing: vi.fn(() => resObj),
            returning: vi.fn(async () => row),
            then: (resolve: any, reject: any) => Promise.resolve(row).then(resolve, reject),
          };
          return resObj;
        }),
      })),
      delete: vi.fn((table: unknown) => ({
        where: vi.fn((cond: any) => {
          let removed: Row[] = [];
          if (table === tables.scorerMatchLocksTable) {
            removed = filterRows(store.locks, cond);
            const removedSet = new Set(removed);
            store.locks = store.locks.filter((r) => !removedSet.has(r));
          }
          return {
            returning: vi.fn(async () => removed),
            then: (resolve: any, reject: any) => Promise.resolve(removed).then(resolve, reject),
          };
        }),
      })),
    });
    return exec();
  }

  return { store, resetStore, makeMockDb: (tables: Record<string, any>, dialect: any) => makeMockDb(tables, makeFilterFn(dialect)) };
});

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  return {
    ...actual,
    db: makeMockDb(actual as unknown as Record<string, any>, new PgDialect()),
  };
});

vi.mock("../middleware/require-organizer", () => ({
  requireTournamentOrganizer: vi.fn(async () => true),
  isTournamentOrganizer: vi.fn(() => true),
}));

vi.mock("../lib/jwt", () => ({
  signScorerJwt: vi.fn((claims: { scorerId: number; sessionId: string }) =>
    JSON.stringify(claims),
  ),
  verifyScorerJwt: vi.fn((token: string) => {
    try {
      const parsed = JSON.parse(token);
      if (parsed && typeof parsed.scorerId === "number" && typeof parsed.sessionId === "string") {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }),
}));

vi.mock("../lib/scorer-audit", () => ({
  writeScorerAudit: vi.fn(async (entry: unknown) => {
    store.audits.push(entry as Record<string, unknown>);
  }),
}));

vi.mock("../lib/scorer-pin-crypto", () => ({
  hashScorerPin: vi.fn(async (pin: string) => `hashed:${pin}`),
  verifyScorerPin: vi.fn(async (pin: string, hash: string) => hash === `hashed:${pin}` || hash === "hash1"),
}));

async function request(app: express.Express, method: "GET" | "POST" | "PATCH", path: string, headers: Record<string, string> = {}, body?: unknown) {
  const server = app.listen(0);
  const port = (server.address() as AddressInfo).port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json() };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("Phase 7 P1-1 — Scorer deactivation & session/lock revocation", () => {
  beforeEach(() => {
    process.env.SCORING = "true";
    resetStore();
  });

  it("persists deactivation on PATCH /officials/:officialId without empty SET error, revokes sessions, and releases locks", async () => {
    const { default: foundationRouter } = await import("../routes/scoring-foundation");
    const { default: scorerRouter } = await import("../routes/scorer");
    const { resolveScorerAuthFromToken, ScorerAuthError } = await import("../lib/scorer-auth");

    const app = express();
    app.use(express.json());
    app.use("/tournaments/:tournamentId/scoring/foundation", foundationRouter);
    app.use("/scorer", scorerRouter);

    const token1 = JSON.stringify({ scorerId: 501, sessionId: "sess-1" });
    const token2 = JSON.stringify({ scorerId: 502, sessionId: "sess-2" });

    // Token 1 works prior to deactivation
    const beforeMe = await request(app, "GET", "/scorer/me", { authorization: `Bearer ${token1}` });
    expect(beforeMe.status).toBe(200);
    expect(beforeMe.json.canScore).toBe(true);

    // Deactivate Scorer One via official PATCH endpoint (only isActive supplied -> no empty DB update)
    const patchRes = await request(
      app,
      "PATCH",
      "/tournaments/10/scoring/foundation/officials/101",
      {},
      { isActive: false },
    );
    expect(patchRes.status).toBe(200);
    expect(patchRes.json.isActive).toBe(false);

    // Account persisted as inactive while tournament assignment stays intact
    expect(store.accounts.find((a) => a.id === 501)?.isActive).toBe(false);
    expect(store.assignments.some((a) => a.scorerId === 501 && a.tournamentId === 10)).toBe(true);

    // Active session revoked & match lock deleted
    expect(store.sessions.find((s) => s.id === "sess-1")?.revokedAt).toBeInstanceOf(Date);
    expect(store.locks.some((l) => l.scorerId === 501)).toBe(false);

    // Existing token is immediately rejected
    await expect(resolveScorerAuthFromToken(token1)).rejects.toThrowError(ScorerAuthError);
    const rejectedLock = await request(
      app,
      "POST",
      "/scorer/matches/77/lock",
      { authorization: `Bearer ${token1}` },
      { tournamentId: 10 },
    );
    expect(rejectedLock.status).toBe(401);
    expect(rejectedLock.json.code).toBe("SESSION_REVOKED");

    const rejectedHeartbeat = await request(
      app,
      "POST",
      "/scorer/matches/77/heartbeat",
      { authorization: `Bearer ${token1}` },
    );
    expect(rejectedHeartbeat.status).toBe(401);

    // Other tournament scorer (502 / sess-2 / lock 78) remains completely unaffected
    expect(store.accounts.find((a) => a.id === 502)?.isActive).toBe(true);
    expect(store.sessions.find((s) => s.id === "sess-2")?.revokedAt).toBeNull();
    expect(store.locks.some((l) => l.scorerId === 502 && l.matchId === 78)).toBe(true);
    const otherMe = await request(app, "GET", "/scorer/me", { authorization: `Bearer ${token2}` });
    expect(otherMe.status).toBe(200);
    expect(otherMe.json.canScore).toBe(true);
  }, 15000);

  it("supports reactivation and restores scoring capability", async () => {
    const { updateScoringOfficial } = await import("../lib/scoring-foundation-service");
    const { loginScorer, assertScorerCanScore } = await import("../lib/scorer-auth");

    // Deactivate first
    const deactivated = await updateScoringOfficial(10, 101, { isActive: false });
    expect(deactivated).toMatchObject({ id: 101, isActive: false });
    expect(store.accounts.find((a) => a.id === 501)?.isActive).toBe(false);

    // Re-logging in while deactivated gives canScore=false and blocks scoring
    const inactiveLogin = await loginScorer({ mobile: "9876543210", pin: "1234", tournamentId: 10 });
    expect(inactiveLogin.canScore).toBe(false);
    expect(() =>
      assertScorerCanScore({
        scorerId: 501,
        sessionId: "sess-new",
        canScore: inactiveLogin.canScore,
        profile: inactiveLogin.scorer,
      }),
    ).toThrow(/view-only/i);

    // Reactivate via official update
    const reactivated = await updateScoringOfficial(10, 101, { isActive: true });
    expect(reactivated).toMatchObject({ id: 101, isActive: true });
    expect(store.accounts.find((a) => a.id === 501)?.isActive).toBe(true);

    // Subsequent login & scoring check succeeds
    const activeLogin = await loginScorer({ mobile: "9876543210", pin: "1234", tournamentId: 10 });
    expect(activeLogin.canScore).toBe(true);
  });
});
