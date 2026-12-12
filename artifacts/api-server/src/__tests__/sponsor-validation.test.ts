import { describe, expect, it } from "vitest";
import { parseValidatedSponsorLogos } from "../lib/sponsor-validation";
import {
  getSponsorWebsiteHostname,
  sanitizeSponsorWebsiteUrl,
} from "@workspace/branding/sponsor-priority";

describe("parseValidatedSponsorLogos", () => {
  it("rejects invalid sponsor priority combinations", () => {
    const result = parseValidatedSponsorLogos(
      JSON.stringify([
        { url: "https://a", isTitleSponsor: true },
        { url: "https://b", isTitleSponsor: true },
      ]),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("Only one Title Sponsor is allowed.");
    }
  });

  it("accepts valid sponsor JSON", () => {
    const result = parseValidatedSponsorLogos(
      JSON.stringify([{ url: "https://a", isCoSponsor: true }]),
    );
    expect(result).toMatchObject({ ok: true });
  });

  it("preserves and normalizes optional websiteUrl on valid entries", () => {
    const result = parseValidatedSponsorLogos(
      JSON.stringify([
        { url: "https://img/logo.png", name: "Acme", websiteUrl: "www.acme.com" },
        { url: "https://img/fb.png", name: "FB Sponsor", websiteUrl: "https://facebook.com/brand" },
        { url: "https://img/no-url.png", name: "Plain Sponsor", websiteUrl: "   " },
      ]),
    );
    expect(result.ok).toBe(true);
    if (result.ok && result.value) {
      const parsed = JSON.parse(result.value);
      expect(parsed[0].websiteUrl).toBe("https://www.acme.com/");
      expect(parsed[1].websiteUrl).toBe("https://facebook.com/brand");
      expect(parsed[2].websiteUrl).toBeUndefined();
    }
  });

  it("strips unsafe or invalid websiteUrl schemes", () => {
    const result = parseValidatedSponsorLogos(
      JSON.stringify([
        { url: "https://img/a.png", websiteUrl: "javascript:alert(1)" },
        { url: "https://img/b.png", websiteUrl: "data:text/html,<script>" },
        { url: "https://img/c.png", websiteUrl: "not-a-domain" },
      ]),
    );
    expect(result.ok).toBe(true);
    if (result.ok && result.value) {
      const parsed = JSON.parse(result.value);
      expect(parsed[0].websiteUrl).toBeUndefined();
      expect(parsed[1].websiteUrl).toBeUndefined();
      expect(parsed[2].websiteUrl).toBeUndefined();
    }
  });
});

describe("sponsor website URL helpers", () => {
  it("sanitizes http(s) URLs and extracts clean hostnames", () => {
    expect(sanitizeSponsorWebsiteUrl("http://example.com/path")).toBe("http://example.com/path");
    expect(sanitizeSponsorWebsiteUrl("instagram.com/mybrand")).toBe("https://instagram.com/mybrand");
    expect(sanitizeSponsorWebsiteUrl("javascript:void(0)")).toBeUndefined();
    expect(getSponsorWebsiteHostname("https://www.facebook.com/bidwar")).toBe("facebook.com");
    expect(getSponsorWebsiteHostname("")).toBeNull();
  });
});
