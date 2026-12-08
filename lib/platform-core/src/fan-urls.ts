/** Canonical same-origin path prefix for the Fan Platform (dev gateway, Vite proxy, staging/single-origin server). */
export const FAN_PLATFORM_PATH_BASE = "/fan";

/** Canonical production origin for the dedicated Fan Platform subdomain. */
export const PRODUCTION_FAN_PLATFORM_ORIGIN = "https://fan.bidwar.in";

/** Production BidWar main hosts whose Fan Platform lives on the dedicated `fan.bidwar.in` subdomain. */
const PRODUCTION_MAIN_HOSTS = new Set([
  "bidwar.in",
  "www.bidwar.in",
  "bidwarlive.up.railway.app",
]);

export interface FanPlatformUrlOptions {
  /** Explicit override URL (e.g. from `VITE_FAN_PLATFORM_URL` or `FAN_PLATFORM_URL`). */
  envUrl?: string | null;
  /** Current hostname without port (e.g. `window.location.hostname`). */
  hostname?: string | null;
  /** Raw `Host` / `X-Forwarded-Host` header or full origin URL. */
  hostOrOrigin?: string | null;
  /** Optional tournament slug or path inside the Fan Platform (e.g. `VYAPARI`). */
  path?: string | null;
}

/** Extract a normalized lowercase hostname (without port) from a Host header, X-Forwarded-Host list, or URL. */
export function extractFanHost(hostOrOrigin: string | null | undefined): string {
  const raw = hostOrOrigin?.trim();
  if (!raw) return "";

  const first = raw.split(",")[0]?.trim() ?? "";
  if (!first) return "";

  if (first.includes("://")) {
    try {
      return new URL(first).hostname.toLowerCase();
    } catch {
      return "";
    }
  }

  // Handle IPv6 bracket notation like "[::1]:3000"
  if (first.startsWith("[")) {
    const closeIdx = first.indexOf("]");
    return closeIdx > 0 ? first.slice(0, closeIdx + 1).toLowerCase() : first.toLowerCase();
  }

  // Strip path (if any) and port
  const withoutPath = first.split("/")[0] ?? "";
  return (withoutPath.split(":")[0] ?? "").toLowerCase().trim();
}

/** True when `hostname` is a dedicated Fan Platform host (`fan.bidwar.in` or `fan.*`). */
export function isFanSubdomainHost(hostname: string | null | undefined): boolean {
  const h = extractFanHost(hostname);
  return h === "fan.bidwar.in" || h.startsWith("fan.");
}

/** True when `hostname` is a production BidWar primary host paired with `https://fan.bidwar.in`. */
export function isProductionBidwarMainHost(hostname: string | null | undefined): boolean {
  const h = extractFanHost(hostname);
  return PRODUCTION_MAIN_HOSTS.has(h);
}

/** True when a resolved Fan Platform URL points to an external origin (http/https). */
export function isExternalFanPlatformUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function appendSubPath(base: string, subPath: string | null | undefined, isPathMount: boolean): string {
  const cleanSub = subPath?.trim().replace(/^\/+/, "") ?? "";
  const trimmedBase = base.replace(/\/+$/, "");

  if (cleanSub) {
    return trimmedBase ? `${trimmedBase}/${cleanSub}` : `/${cleanSub}`;
  }

  if (isPathMount) {
    return trimmedBase ? `${trimmedBase}/` : "/";
  }

  return trimmedBase || "/";
}

function normalizeEnvOverride(raw: string | null | undefined, subPath: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const base = `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(/\/+$/, "");
      return appendSubPath(base, subPath, false);
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith("/")) {
    return appendSubPath(trimmed, subPath, true);
  }

  return null;
}

/**
 * Resolve the Live Fan Pages URL dynamically based on configuration and runtime host:
 *
 * 1. Explicit override (`envUrl`, e.g. `VITE_FAN_PLATFORM_URL` / `FAN_PLATFORM_URL`) wins.
 * 2. On `fan.bidwar.in` or `fan.*` hosts -> root-relative `/` (already on Fan Platform).
 * 3. On production BidWar hosts (`bidwar.in`, `www.bidwar.in`, `bidwarlive.up.railway.app`)
 *    -> `https://fan.bidwar.in`.
 * 4. On local dev (`localhost`, `127.0.0.1`, LAN IPs) and staging/preview hosts
 *    (`*.up.railway.app`, `*.onrender.com`, custom staging domains)
 *    -> same-origin `/fan/`.
 * 5. On SSR without a host context -> defaults to `https://fan.bidwar.in`.
 */
export function resolveFanPlatformUrl(options: FanPlatformUrlOptions = {}): string {
  const override = normalizeEnvOverride(options.envUrl, options.path);
  if (override) return override;

  const browserLocation =
    typeof globalThis !== "undefined"
      ? (globalThis as typeof globalThis & { location?: { hostname?: string } }).location
      : undefined;

  const hostname =
    extractFanHost(options.hostname) ||
    extractFanHost(options.hostOrOrigin) ||
    extractFanHost(browserLocation?.hostname);

  if (!hostname) {
    return appendSubPath(PRODUCTION_FAN_PLATFORM_ORIGIN, options.path, false);
  }

  if (isFanSubdomainHost(hostname)) {
    return appendSubPath("", options.path, true);
  }

  if (isProductionBidwarMainHost(hostname)) {
    return appendSubPath(PRODUCTION_FAN_PLATFORM_ORIGIN, options.path, false);
  }

  return appendSubPath(FAN_PLATFORM_PATH_BASE, options.path, true);
}
