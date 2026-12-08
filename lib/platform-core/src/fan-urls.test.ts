import { describe, expect, it } from "vitest";
import {
  FAN_PLATFORM_PATH_BASE,
  PRODUCTION_FAN_PLATFORM_ORIGIN,
  extractFanHost,
  isExternalFanPlatformUrl,
  isFanSubdomainHost,
  isProductionBidwarMainHost,
  resolveFanPlatformUrl,
} from "./fan-urls.ts";

describe("fan-urls", () => {
  it("extracts lowercase hostnames from Host headers, X-Forwarded-Host lists, and URLs", () => {
    expect(extractFanHost("bidwar.in")).toBe("bidwar.in");
    expect(extractFanHost("www.bidwar.in:443")).toBe("www.bidwar.in");
    expect(extractFanHost("fan.bidwar.in, proxy.internal")).toBe("fan.bidwar.in");
    expect(extractFanHost("https://stagingbidwar.up.railway.app/some/path")).toBe("stagingbidwar.up.railway.app");
    expect(extractFanHost("http://localhost:3000/")).toBe("localhost");
    expect(extractFanHost("")).toBe("");
    expect(extractFanHost(null)).toBe("");
  });

  it("identifies fan subdomain hosts and production main hosts", () => {
    expect(isFanSubdomainHost("fan.bidwar.in")).toBe(true);
    expect(isFanSubdomainHost("fan.localhost:3000")).toBe(true);
    expect(isFanSubdomainHost("bidwar.in")).toBe(false);

    expect(isProductionBidwarMainHost("bidwar.in")).toBe(true);
    expect(isProductionBidwarMainHost("www.bidwar.in")).toBe(true);
    expect(isProductionBidwarMainHost("bidwarlive.up.railway.app")).toBe(true);
    expect(isProductionBidwarMainHost("stagingbidwar.up.railway.app")).toBe(false);
    expect(isProductionBidwarMainHost("localhost")).toBe(false);
  });

  it("resolves https://fan.bidwar.in on production BidWar hosts", () => {
    expect(resolveFanPlatformUrl({ hostname: "bidwar.in" })).toBe(PRODUCTION_FAN_PLATFORM_ORIGIN);
    expect(resolveFanPlatformUrl({ hostname: "www.bidwar.in" })).toBe(PRODUCTION_FAN_PLATFORM_ORIGIN);
    expect(resolveFanPlatformUrl({ hostOrOrigin: "bidwarlive.up.railway.app" })).toBe(PRODUCTION_FAN_PLATFORM_ORIGIN);
    expect(resolveFanPlatformUrl({ hostname: "bidwar.in", path: "VYAPARI" })).toBe("https://fan.bidwar.in/VYAPARI");
  });

  it("resolves same-origin /fan/ on localhost, LAN, and staging hosts", () => {
    expect(resolveFanPlatformUrl({ hostname: "localhost" })).toBe(`${FAN_PLATFORM_PATH_BASE}/`);
    expect(resolveFanPlatformUrl({ hostOrOrigin: "127.0.0.1:5173" })).toBe(`${FAN_PLATFORM_PATH_BASE}/`);
    expect(resolveFanPlatformUrl({ hostname: "192.168.1.50" })).toBe(`${FAN_PLATFORM_PATH_BASE}/`);
    expect(resolveFanPlatformUrl({ hostname: "stagingbidwar.up.railway.app" })).toBe(`${FAN_PLATFORM_PATH_BASE}/`);
    expect(resolveFanPlatformUrl({ hostname: "bidwar-staging.onrender.com" })).toBe(`${FAN_PLATFORM_PATH_BASE}/`);
    expect(resolveFanPlatformUrl({ hostname: "localhost", path: "/RC732504" })).toBe("/fan/RC732504");
  });

  it("resolves root-relative / when already on a fan.* subdomain", () => {
    expect(resolveFanPlatformUrl({ hostname: "fan.bidwar.in" })).toBe("/");
    expect(resolveFanPlatformUrl({ hostOrOrigin: "fan.localhost:3000" })).toBe("/");
    expect(resolveFanPlatformUrl({ hostname: "fan.bidwar.in", path: "VYAPARI" })).toBe("/VYAPARI");
  });

  it("honors explicit envUrl override over host detection", () => {
    expect(
      resolveFanPlatformUrl({
        envUrl: "https://fan-staging.bidwar.in/",
        hostname: "stagingbidwar.up.railway.app",
      }),
    ).toBe("https://fan-staging.bidwar.in");
    expect(
      resolveFanPlatformUrl({
        envUrl: "/custom-fan/",
        hostname: "bidwar.in",
      }),
    ).toBe("/custom-fan/");
    expect(
      resolveFanPlatformUrl({
        envUrl: "https://fan-staging.bidwar.in",
        path: "IPL26",
      }),
    ).toBe("https://fan-staging.bidwar.in/IPL26");
  });

  it("defaults to production fan origin when no host context exists (SSR fallback)", () => {
    expect(resolveFanPlatformUrl()).toBe(PRODUCTION_FAN_PLATFORM_ORIGIN);
    expect(isExternalFanPlatformUrl("https://fan.bidwar.in")).toBe(true);
    expect(isExternalFanPlatformUrl("/fan/")).toBe(false);
  });
});
