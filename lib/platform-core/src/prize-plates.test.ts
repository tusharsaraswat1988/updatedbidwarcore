import { describe, expect, it } from "vitest";
import {
  PRIZE_PLATE_PRESETS_MAX,
  parsePrizePlatePresets,
  validatePrizePlatePresetsInput,
} from "./prize-plates";

describe("prize plate presets", () => {
  it("parses valid presets and skips incomplete rows", () => {
    const parsed = parsePrizePlatePresets([
      { id: "p1", label: "MOM", line1: "  MAN OF THE MATCH  ", line2: "  Sponsored by Acme  " },
      { id: "p2", line1: "  ", line2: "Missing line 1" },
      { id: "p3", line1: "BEST BOWLER", line2: "Golden Trophy" },
    ]);
    expect(parsed).toEqual([
      { id: "p1", label: "MOM", line1: "MAN OF THE MATCH", line2: "Sponsored by Acme" },
      { id: "p3", line1: "BEST BOWLER", line2: "Golden Trophy" },
    ]);
  });

  it("deduplicates preset ids", () => {
    const parsed = parsePrizePlatePresets([
      { id: "dup", line1: "Award 1", line2: "Sponsor 1" },
      { id: "dup", line1: "Award 2", line2: "Sponsor 2" },
    ]);
    expect(parsed[0]?.id).toBe("dup");
    expect(parsed[1]?.id).not.toBe("dup");
  });

  it("validates strict API inputs", () => {
    expect(validatePrizePlatePresetsInput(null)).toEqual({ ok: true, value: [] });
    expect(validatePrizePlatePresetsInput("bad").ok).toBe(false);
    expect(validatePrizePlatePresetsInput([{ line1: "", line2: "Details" }]).ok).toBe(false);

    const tooMany = Array.from({ length: PRIZE_PLATE_PRESETS_MAX + 1 }, (_, i) => ({
      line1: `Award ${i}`,
      line2: "Sponsor",
    }));
    expect(validatePrizePlatePresetsInput(tooMany).ok).toBe(false);
  });
});
