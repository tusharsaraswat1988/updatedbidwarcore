import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

describe("Public registration mobile identity report button deduplication", () => {
  const registerPagePath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../pages/player-register.tsx",
  );
  const src = readFileSync(registerPagePath, "utf8").replace(/\r\n/g, "\n");

  it("renders the fallback report button only when PlayerIdentityVerificationPanel is not active", () => {
    expect(src).toContain("{!lookupLoading && form.mobileNumber.length >= 10 ? (");
    expect(src).toContain("<PlayerIdentityVerificationPanel");
    expect(src).toContain("{!lookupLoading && (form.mobileNumber.length < 10 || !identityState) ? (");
    expect(src).toContain("Report mobile / identity issue to Admin");
  });
});
