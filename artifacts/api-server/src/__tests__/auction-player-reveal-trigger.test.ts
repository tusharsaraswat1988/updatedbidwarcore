import { describe, expect, it } from "vitest";

describe("next player reveal trigger", () => {
  it("records the committed player for every selection mode", async () => {
    const { readFile } = await import("node:fs/promises");
    const source = await readFile(new URL("../routes/auction.ts", import.meta.url), "utf8");
    const handlerStart = source.indexOf(
      'router.post("/tournaments/:tournamentId/auction/next-player"',
    );
    const handlerEnd = source.indexOf(
      'router.post("/tournaments/:tournamentId/auction/bid"',
    );

    expect(handlerStart).toBeGreaterThan(-1);
    expect(handlerEnd).toBeGreaterThan(handlerStart);
    const handler = source.slice(handlerStart, handlerEnd);
    const commitSideEffectsStart = handler.indexOf("if (nextPlayerCommitted.length > 0)");
    const responseStart = handler.indexOf("res.json(await broadcastState", commitSideEffectsStart);
    const committedSideEffects = handler.slice(commitSideEffectsStart, responseStart);

    expect(committedSideEffects).toContain(
      "recordRandomPlayerReveal(tid, selectedPlayer.id)",
    );
    expect(committedSideEffects).not.toContain("isRandomDraw");
    expect(committedSideEffects).not.toContain("clearRandomPlayerReveal");
  });
});
