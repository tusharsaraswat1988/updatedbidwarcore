/** Presentation-only formatting. No business logic. */
function formatLakh(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export type ObsAuctionUnit = "rupee" | "points";

export function formatAmount(n: number): string {
  if (!Number.isFinite(n)) return "₹0";
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${formatLakh(n / 1e5)} L`;
  return `₹${n.toLocaleString("en-IN")}`;
}

/**
 * Unit-aware full-number formatter driven by backend tournament auctionUnit ("rupee" | "points").
 * Displays exact numbers (e.g. "₹3,80,000" or "3,80,000 Pt.") without L/Cr abbreviations.
 */
export function formatObsFullAmount(n: number, unit: ObsAuctionUnit = "rupee"): string {
  if (!Number.isFinite(n)) return unit === "points" ? "0 Pt." : "₹0";
  const formatted = Math.round(n).toLocaleString("en-IN");
  return unit === "points" ? `${formatted} Pt.` : `₹${formatted}`;
}

/**
 * Unit-aware formatter for OBS scenes that respects backend auctionUnit ("rupee" | "points").
 * Uses compact L/Cr for large rupee/point amounts when `compact` is true, or full numbers otherwise.
 */
export function formatObsAmount(
  n: number,
  unit: ObsAuctionUnit = "rupee",
  options?: { compact?: boolean },
): string {
  if (!Number.isFinite(n)) return unit === "points" ? "0 Pt." : "₹0";
  if (options?.compact) {
    if (n >= 1e7) {
      const val = (n / 1e7).toFixed(2);
      return unit === "points" ? `${val} Cr Pt.` : `₹${val} Cr`;
    }
    if (n >= 1e5) {
      const val = formatLakh(n / 1e5);
      return unit === "points" ? `${val} L Pt.` : `₹${val} L`;
    }
  }
  return formatObsFullAmount(n, unit);
}

export function strikeRate(runs: number, balls: number): string {
  return balls ? ((runs / balls) * 100).toFixed(1) : "0.0";
}

/** Economy from "overs" string like "1.3" */
export function economy(runs: number, overs: string): string {
  const [o, b = "0"] = overs.split(".");
  const balls = Number(o) * 6 + Number(b);
  return balls ? ((runs / balls) * 6).toFixed(1) : "0.0";
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 3)
    .toUpperCase();
}
