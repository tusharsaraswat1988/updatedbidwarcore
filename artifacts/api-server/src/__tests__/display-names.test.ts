import { describe, it, expect } from "vitest";
import {
  formatPlayerDisplayName,
  formatTeamDisplayName,
  resolvePlayerHighlightKind,
} from "../../../fan-platform/src/lib/display-names";

describe("Fan Display-Name Formatters (render-only)", () => {
  it("formats team names in ALL UPPERCASE without crashing on empty/null", () => {
    expect(formatTeamDisplayName("Royal Challengers")).toBe("ROYAL CHALLENGERS");
    expect(formatTeamDisplayName("  sim_kings  ")).toBe("SIM_KINGS");
    expect(formatTeamDisplayName("super   kings")).toBe("SUPER KINGS");
    expect(formatTeamDisplayName("")).toBe("");
    expect(formatTeamDisplayName(null)).toBe("");
    expect(formatTeamDisplayName(undefined)).toBe("");
  });

  it("formats player names in Title Case with initials, apostrophes, and hyphens", () => {
    expect(formatPlayerDisplayName("RAHUL SHARMA")).toBe("Rahul Sharma");
    expect(formatPlayerDisplayName("rahul sharma")).toBe("Rahul Sharma");
    expect(formatPlayerDisplayName("rAhUl   sHaRmA")).toBe("Rahul Sharma");
    expect(formatPlayerDisplayName("A. K. SHARMA")).toBe("A. K. Sharma");
    expect(formatPlayerDisplayName("a.k. sharma")).toBe("A.K. Sharma");
    expect(formatPlayerDisplayName("O'NEIL")).toBe("O'Neil");
    expect(formatPlayerDisplayName("AMANPREET-SINGH")).toBe("Amanpreet-Singh");
    expect(formatPlayerDisplayName("SANJU SAMSON (SIM)")).toBe("Sanju Samson (Sim)");
    expect(formatPlayerDisplayName(null)).toBe("");
  });

  it("detects Star / Icon / Captain only from explicit playerTag", () => {
    expect(resolvePlayerHighlightKind("star_player")).toBe("star");
    expect(resolvePlayerHighlightKind("Star")).toBe("star");
    expect(resolvePlayerHighlightKind("icon")).toBe("icon");
    expect(resolvePlayerHighlightKind("ICON_PLAYER")).toBe("icon");
    expect(resolvePlayerHighlightKind("captain")).toBe("captain");
    expect(resolvePlayerHighlightKind("batsman")).toBeNull();
    expect(resolvePlayerHighlightKind(null)).toBeNull();
  });
});
