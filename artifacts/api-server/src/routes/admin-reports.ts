import { Router, type Request, type Response, type NextFunction } from "express";
import { db } from "@workspace/db";
import { heavyLimiter, exportLimiter } from "../lib/rate-limiters";
import {
  tournamentsTable, teamsTable, categoriesTable, playersTable, purseBoostersTable,
} from "@workspace/db";
import { brandingService } from "../lib/branding-service.js";
import { parseSponsorLogos, getSponsorsByPriority, SponsorPriorityType } from "@workspace/branding/sponsor-priority";
import { drawPdfPageWatermark } from "../lib/pdf-branding.js";
import { and, eq, inArray, ilike, desc } from "drizzle-orm";
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { z } from "zod";
import {
  JERSEY_SIZE_VALUES,
  jerseySizeLabel,
  normalizeJerseySize,
  LOWER_SIZE_VALUES,
  lowerSizeLabel,
  normalizeLowerSize,
  resolveRetainedSpend,
  computeEffectiveCapacity,
  playerTagLabel,
  formatPlayerGender,
  resolveRegistrationFieldVisibilityFromTournament,
  parseRegistrationCustomQuestions,
  bidValueSourceLabel,
} from "@workspace/api-base";

import { requireTournamentOrganizer } from "../middleware/require-organizer";

const filtersSchema = z.object({
  categoryIds: z.array(z.number().int()).optional(),
  teamIds: z.array(z.number().int()).optional(),
  statuses: z.array(z.enum(["available", "sold", "unsold", "retained", "withdrawn"])).optional(),
  roles: z.array(z.string()).optional(),
  city: z.string().optional(),
  cities: z.array(z.string()).optional(),
  jerseySizes: z.array(z.string()).optional(),
  lowerSizes: z.array(z.string()).optional(),
  genders: z.array(z.string()).optional(),
  playerTags: z.array(z.string()).optional(),
  paymentStatuses: z.array(z.enum(["pending", "approved", "rejected", "unsubmitted"])).optional(),
  nonPlayingFilter: z.enum(["all", "playing_only", "non_playing_only"]).optional(),
  includeLowerSize: z.boolean().optional(),
  jerseyGroupBy: z.enum(["jerseySize", "lowerSize", "team", "flat"]).optional(),
  search: z.string().optional(),
  minPrice: z.number().optional(),
  maxPrice: z.number().optional(),
}).passthrough();

const previewBodySchema = z.object({
  type: z.string().min(1),
  filters: filtersSchema.optional(),
});

const exportBodySchema = z.object({
  type: z.string().min(1),
  format: z.enum(["pdf", "xlsx", "csv"]),
  filters: filtersSchema.optional(),
});

const router = Router();

// ─── Auth middleware ──────────────────────────────────────────────────────────

function requireMasterAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.jwtUser?.isAdmin && req.jwtUser?.adminLevel === "master") { next(); return; }
  res.status(403).json({ error: "Master admin access required" });
}

function requireReportAuth(req: Request, res: Response, next: NextFunction): void {
  if (
    req.jwtUser?.isAdmin ||
    req.jwtUser?.organizerAccountId ||
    (req.jwtUser?.organizer && Object.keys(req.jwtUser.organizer).length > 0)
  ) {
    next();
    return;
  }
  res.status(403).json({ error: "Organizer or Admin access required" });
}

async function verifyReportAccess(req: Request, res: Response, tournamentId: number): Promise<boolean> {
  if (req.jwtUser?.isAdmin && req.jwtUser?.adminLevel === "master") {
    return true;
  }
  return requireTournamentOrganizer(req, res, tournamentId);
}

// ─── Types ────────────────────────────────────────────────────────────────────

type Filters = {
  categoryIds?: number[];
  teamIds?: number[];
  statuses?: string[];        // available | sold | unsold | retained | withdrawn
  roles?: string[];
  city?: string;
  cities?: string[];
  jerseySizes?: string[];
  lowerSizes?: string[];
  genders?: string[];
  playerTags?: string[];
  paymentStatuses?: ("pending" | "approved" | "rejected" | "unsubmitted")[];
  nonPlayingFilter?: "all" | "playing_only" | "non_playing_only";
  includeLowerSize?: boolean;
  jerseyGroupBy?: "jerseySize" | "lowerSize" | "team" | "flat";
  search?: string;
  minPrice?: number;
  maxPrice?: number;
};

type Column = {
  key: string;
  label: string;
  width?: number;             // PDF + Excel relative width
  format?: (v: unknown, row: Record<string, unknown>) => string;
};

type ReportSection = {
  heading?: string;
  teamMeta?: {
    id: number;
    name: string;
    shortCode: string;
    color: string | null;
    logoUrl: string | null;
  };
  columns: Column[];
  rows: Record<string, unknown>[];
};

type ReportSponsor = {
  name?: string;
  url: string;
};

type ReportData = {
  reportTitle: string;
  tournamentName: string;
  tournamentSport: string;
  tournamentLogoUrl?: string | null;
  tournamentSeason?: string | null;
  tournamentCity?: string | null;
  sponsors?: {
    titleSponsor: ReportSponsor | null;
    coSponsors: ReportSponsor[];
  };
  auctionUnit?: "rupee" | "points";
  generatedAt: string;
  filtersApplied: string[];
  summary?: { label: string; value: string }[];
  sections: ReportSection[];
};

export type UsageCategory =
  | "registration"
  | "logistics"
  | "directory"
  | "franchise"
  | "auction_audit"
  | "posters";

type ReportType = {
  id: string;
  title: string;
  description: string;
  category: "pre" | "live" | "post" | "directory";
  usageCategory: UsageCategory;
  modules: ("auction" | "scoring" | "all")[];
};

// ─── Report catalogue ─────────────────────────────────────────────────────────

const REPORT_TYPES: ReportType[] = [
  { id: "top_5_showcase", title: "Top 5 Sold Players (Poster Showcase)", description: "Visual poster of top 5 highest sold players with photo, team logo and bid price.", category: "live", usageCategory: "posters", modules: ["auction"] },
  { id: "team_showcase", title: "Team-Wise Sold Players Showcase", description: "Visual squad cards with player photos, team logos and prices for community sharing.", category: "post", usageCategory: "posters", modules: ["auction"] },
  { id: "master_catalogue", title: "Master Player Catalogue", description: "Full player registry with role, cricket intelligence, base price, tag, and status.", category: "pre", usageCategory: "registration", modules: ["all"] },
  { id: "category_wise", title: "Category-Wise Player Roster", description: "Players grouped by auction/tournament category with base price and status.", category: "pre", usageCategory: "registration", modules: ["all"] },
  { id: "city_wise", title: "City-Wise Player Distribution", description: "Registered players grouped by city for travel, logistics, and outreach.", category: "pre", usageCategory: "registration", modules: ["all"] },
  { id: "registration_reconciliation", title: "Registration, Fee & Custom Form Audit", description: "Registration fee verification, UTR/payment proof, bid choice, WA consent, and custom answers.", category: "pre", usageCategory: "registration", modules: ["all"] },
  { id: "availability_matrix", title: "Match Dates Availability Matrix", description: "Player match-day availability mapped against configured tournament dates.", category: "pre", usageCategory: "registration", modules: ["all"] },
  { id: "jersey_sizing", title: "Jersey & Kit Sizing Report", description: "Players grouped by jersey/lower size with team allocation, jersey numbers, and vendor count summary.", category: "pre", usageCategory: "logistics", modules: ["all"] },
  { id: "contact_directory", title: "Player Contact Directory", description: "Player names, mobile numbers, WhatsApp consent, email, role, city, and team.", category: "directory", usageCategory: "directory", modules: ["all"] },
  { id: "non_playing_directory", title: "Team Owners & Non-Playing Staff", description: "Team owners, coaches, mentors, and non-playing members excluded from squad size caps.", category: "directory", usageCategory: "directory", modules: ["all"] },
  { id: "sold_players", title: "Sold Player Report", description: "All sold players with team, hammer price, tag, and category.", category: "live", usageCategory: "auction_audit", modules: ["auction"] },
  { id: "unsold_players", title: "Unsold Player Report", description: "Players that did not get sold (re-auction candidates).", category: "live", usageCategory: "auction_audit", modules: ["auction"] },
  { id: "top_sold", title: "Top Sold Players", description: "Top 25 most expensive sold players.", category: "live", usageCategory: "auction_audit", modules: ["auction"] },
  { id: "team_squad", title: "Team Squad Rosters", description: "Detailed roster for each team with player status, tag, category, and acquisition price.", category: "post", usageCategory: "auction_audit", modules: ["all"] },
  { id: "team_purse", title: "Team Purse Breakdown", description: "Original purse, active boosters, spent, remaining, and squad count for each team.", category: "post", usageCategory: "auction_audit", modules: ["auction"] },
  { id: "financial_summary", title: "Financial & Spend Analysis", description: "Comprehensive tournament purse, top spend, retained vs auction expenditure breakdown.", category: "post", usageCategory: "auction_audit", modules: ["auction"] },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtAmount(n: number | null | undefined, unit: "rupee" | "points" = "points"): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  const s = Math.abs(Math.round(n)).toString();
  let result: string;
  if (s.length <= 3) result = s;
  else {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3);
    result = rest.replace(/(\d)(?=(\d\d)+$)/g, "$1,") + "," + last3;
  }
  const prefix = n < 0 ? "-" : "";
  return unit === "rupee" ? `₹${prefix}${result}` : `${prefix}${result} Pt.`;
}

function fmtShortAmount(n: number | null | undefined, unit: "rupee" | "points" = "points"): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  if (n >= 10000000) {
    const val = (n / 10000000).toFixed(2);
    return unit === "rupee" ? `₹${val} Cr` : `${val} Cr Pt.`;
  }
  if (n >= 100000) {
    const val = (n / 100000).toFixed(2);
    return unit === "rupee" ? `₹${val} L` : `${val} L Pt.`;
  }
  if (n >= 1000) {
    const val = (n / 1000).toFixed(1);
    return unit === "rupee" ? `₹${val} K` : `${val} K Pt.`;
  }
  return unit === "rupee" ? `₹${n}` : `${n} Pt.`;
}

function fmtText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "-";
  return String(v);
}

function formatJerseySize(v: unknown): string {
  const text = fmtText(v);
  if (text === "-") return text;
  return jerseySizeLabel(text);
}

function formatLowerSize(v: unknown): string {
  const text = fmtText(v);
  if (text === "-") return text;
  const label = lowerSizeLabel(text);
  return label || text;
}

function resolveAcquisitionPrice(p: {
  status: string;
  soldPrice: number | null;
  retainedPrice: number | null;
  basePrice: number;
}): number | null {
  if (p.status === "retained") return resolveRetainedSpend(p);
  if (p.status === "sold") return p.soldPrice ?? 0;
  return p.soldPrice ?? p.retainedPrice ?? null;
}

function formatCricketProfile(p: typeof playersTable.$inferSelect): string {
  const parts: string[] = [];
  if (p.canBat) {
    const sub = [p.battingHand, p.battingSpecialization].filter(Boolean).join(" · ");
    parts.push(sub ? `Bat (${sub})` : "Bat");
  } else if (p.battingStyle) {
    parts.push(p.battingStyle);
  }
  if (p.canBowl) {
    const sub = [p.bowlingArm, p.bowlingSpecialization].filter(Boolean).join(" · ");
    parts.push(sub ? `Bowl (${sub})` : "Bowl");
  } else if (p.bowlingStyle) {
    parts.push(p.bowlingStyle);
  }
  if (p.canKeep) parts.push("WK");
  return parts.length > 0 ? parts.join(" | ") : "-";
}

function buildFiltersDescription(
  f: Filters,
  ctx: { categories: Map<number, string>; teams: Map<number, string> },
  unit: "rupee" | "points" = "points",
): string[] {
  const out: string[] = [];
  if (f.categoryIds?.length) out.push(`Categories: ${f.categoryIds.map(id => ctx.categories.get(id) ?? `#${id}`).join(", ")}`);
  if (f.teamIds?.length) out.push(`Teams: ${f.teamIds.map(id => ctx.teams.get(id) ?? `#${id}`).join(", ")}`);
  if (f.statuses?.length) out.push(`Status: ${f.statuses.join(", ")}`);
  if (f.roles?.length) out.push(`Role: ${f.roles.join(", ")}`);
  if (f.genders?.length) out.push(`Gender: ${f.genders.map(g => formatPlayerGender(g) ?? g).join(", ")}`);
  if (f.playerTags?.length) out.push(`Tag: ${f.playerTags.map(t => playerTagLabel(t) ?? t).join(", ")}`);
  if (f.paymentStatuses?.length) out.push(`Payment: ${f.paymentStatuses.join(", ")}`);
  if (f.nonPlayingFilter && f.nonPlayingFilter !== "all") {
    out.push(f.nonPlayingFilter === "non_playing_only" ? "Members: Non-Playing Only" : "Members: Playing Squad Only");
  }
  if (f.city) out.push(`City: ${f.city}`);
  if (f.cities?.length) out.push(`Cities: ${f.cities.join(", ")}`);
  if (f.jerseySizes?.length) out.push(`Jersey sizes: ${f.jerseySizes.map(jerseySizeLabel).join(", ")}`);
  if (f.lowerSizes?.length) out.push(`Lower sizes: ${f.lowerSizes.map(lowerSizeLabel).join(", ")}`);
  if (f.search) out.push(`Name contains: ${f.search}`);
  if (f.minPrice !== undefined) out.push(`Min price: ${fmtAmount(f.minPrice, unit)}`);
  if (f.maxPrice !== undefined) out.push(`Max price: ${fmtAmount(f.maxPrice, unit)}`);
  return out;
}

async function loadContext(tournamentId: number) {
  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tournamentId));
  if (!tournament) return null;
  const [teams, categories, activeBoosters] = await Promise.all([
    db.select().from(teamsTable).where(eq(teamsTable.tournamentId, tournamentId)),
    db.select().from(categoriesTable).where(eq(categoriesTable.tournamentId, tournamentId)),
    db
      .select({ teamId: purseBoostersTable.teamId, amount: purseBoostersTable.amount })
      .from(purseBoostersTable)
      .where(and(eq(purseBoostersTable.tournamentId, tournamentId), eq(purseBoostersTable.status, "active"))),
  ]);
  const boosterMap = new Map<number, number>();
  for (const b of activeBoosters) {
    boosterMap.set(b.teamId, (boosterMap.get(b.teamId) ?? 0) + (b.amount ?? 0));
  }
  const teamMap = new Map(teams.map(t => [t.id, t.name]));
  const teamShortCodeMap = new Map(teams.map(t => [t.id, t.shortCode]));
  const teamColorMap = new Map(teams.map(t => [t.id, t.color ?? "#3B82F6"]));
  const teamLogoMap = new Map(teams.map(t => [t.id, t.logoUrl ?? null]));
  const categoryMap = new Map(categories.map(c => [c.id, c.name]));
  return { tournament, teams, categories, boosterMap, teamMap, teamShortCodeMap, teamColorMap, teamLogoMap, categoryMap };
}

async function loadFilteredPlayers(
  tournamentId: number,
  f: Filters,
  options?: { excludeWithdrawnByDefault?: boolean },
) {
  const conditions = [eq(playersTable.tournamentId, tournamentId)];
  if (f.categoryIds?.length) conditions.push(inArray(playersTable.categoryId, f.categoryIds));
  if (f.teamIds?.length) conditions.push(inArray(playersTable.teamId, f.teamIds));
  if (f.statuses?.length) conditions.push(inArray(playersTable.status, f.statuses));
  if (f.roles?.length) conditions.push(inArray(playersTable.role, f.roles));
  if (f.city) conditions.push(ilike(playersTable.city, `%${f.city}%`));
  if (f.cities?.length) conditions.push(inArray(playersTable.city, f.cities));
  if (f.search) conditions.push(ilike(playersTable.name, `%${f.search}%`));

  const rows = await db.select().from(playersTable).where(and(...conditions)).orderBy(playersTable.serialNo);

  const wantedJerseySet = f.jerseySizes?.length
    ? new Set(f.jerseySizes.map(s => normalizeJerseySize(s) ?? s.trim()))
    : null;
  const wantedLowerSet = f.lowerSizes?.length
    ? new Set(f.lowerSizes.map(s => normalizeLowerSize(s) ?? s.trim()))
    : null;
  const wantedGenderSet = f.genders?.length ? new Set(f.genders.map(g => g.toLowerCase().trim())) : null;
  const wantedTagSet = f.playerTags?.length ? new Set(f.playerTags) : null;
  const wantedPaymentSet = f.paymentStatuses?.length ? new Set(f.paymentStatuses) : null;

  return rows.filter((p) => {
    if (options?.excludeWithdrawnByDefault && !f.statuses?.length && p.status === "withdrawn") {
      return false;
    }
    if (wantedJerseySet) {
      const norm = p.jerseySize ? (normalizeJerseySize(p.jerseySize) ?? p.jerseySize.trim()) : null;
      if (!norm || !wantedJerseySet.has(norm)) return false;
    }
    if (wantedLowerSet) {
      const norm = p.lowerSize ? (normalizeLowerSize(p.lowerSize) ?? p.lowerSize.trim()) : null;
      if (!norm || !wantedLowerSet.has(norm)) return false;
    }
    if (wantedGenderSet) {
      const g = p.gender?.toLowerCase().trim() ?? "";
      if (!g || !wantedGenderSet.has(g)) return false;
    }
    if (wantedTagSet) {
      if (!p.playerTag || !wantedTagSet.has(p.playerTag)) return false;
    }
    if (wantedPaymentSet) {
      const st = p.registrationPaymentStatus ?? (p.utrNumber || p.paymentScreenshotUrl ? "pending" : "unsubmitted");
      if (!wantedPaymentSet.has(st as "pending" | "approved" | "rejected" | "unsubmitted")) return false;
    }
    if (f.nonPlayingFilter === "playing_only" && p.isNonPlayingMember) return false;
    if (f.nonPlayingFilter === "non_playing_only" && !p.isNonPlayingMember) return false;

    if (f.minPrice !== undefined || f.maxPrice !== undefined) {
      const amt = resolveAcquisitionPrice(p);
      if (amt === null) return false;
      if (f.minPrice !== undefined && amt < f.minPrice) return false;
      if (f.maxPrice !== undefined && amt > f.maxPrice) return false;
    }
    return true;
  });
}

// ─── Column definitions ─────────────────────────────────────────────────────

function getMasterCatalogueColumns(unit: "rupee" | "points", sport?: string): Column[] {
  const priceUnitSuffix = unit === "points" ? " (Pt.)" : " (₹)";
  const cols: Column[] = [
    { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
    { key: "name", label: "Name", width: 1.5 },
    { key: "role", label: "Role", width: 1, format: v => fmtText(v).replace(/_/g, " ") },
  ];
  if (sport?.toLowerCase() === "cricket") {
    cols.push({ key: "cricketProfile", label: "Cricket Profile", width: 1.6, format: v => fmtText(v) });
  }
  cols.push(
    { key: "city", label: "City", width: 1, format: v => fmtText(v) },
    { key: "categoryName", label: "Category", width: 1, format: v => fmtText(v) },
    { key: "basePrice", label: `Base Price${priceUnitSuffix}`, width: 1.05, format: v => fmtShortAmount(v as number, unit) },
    { key: "status", label: "Status", width: 0.85, format: v => fmtText(v).toUpperCase() },
    { key: "teamName", label: "Team", width: 1.15, format: v => fmtText(v) },
    { key: "playerTagLabel", label: "Tag", width: 0.85, format: v => fmtText(v) },
    { key: "acquisitionPrice", label: `Final Price${priceUnitSuffix}`, width: 1.05, format: v => fmtShortAmount(v as number, unit) },
  );
  return cols;
}

function getSoldPlayerColumns(unit: "rupee" | "points", options?: { hideStatus?: boolean }): Column[] {
  const priceUnitSuffix = unit === "points" ? " (Pt.)" : " (₹)";
  const cols: Column[] = [
    { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
    { key: "name", label: "Name", width: 1.6 },
    { key: "role", label: "Role", width: 1, format: v => fmtText(v).replace(/_/g, " ") },
    { key: "city", label: "City", width: 1.1, format: v => fmtText(v) },
    { key: "categoryName", label: "Category", width: 1, format: v => fmtText(v) },
    { key: "basePrice", label: `Base Price${priceUnitSuffix}`, width: 1.1, format: v => fmtShortAmount(v as number, unit) },
  ];

  if (!options?.hideStatus) {
    cols.push({ key: "status", label: "Status", width: 0.8, format: v => fmtText(v).toUpperCase() });
  }

  cols.push(
    { key: "teamName", label: "Team", width: 1.25, format: v => fmtText(v) },
    { key: "playerTagLabel", label: "Tag", width: 0.85, format: v => fmtText(v) },
    { key: "acquisitionPrice", label: `Sold / Final${priceUnitSuffix}`, width: 1.15, format: v => fmtShortAmount(v as number, unit) },
  );

  return cols;
}

function getContactColumns(): Column[] {
  return [
    { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
    { key: "name", label: "Name", width: 1.5 },
    { key: "mobileNumber", label: "Mobile", width: 1.2, format: v => fmtText(v) },
    { key: "whatsappConsentLabel", label: "WA Opt-In", width: 0.85, format: v => fmtText(v) },
    { key: "email", label: "Email", width: 1.5, format: v => fmtText(v) },
    { key: "role", label: "Role", width: 0.95, format: v => fmtText(v).replace(/_/g, " ") },
    { key: "city", label: "City", width: 1, format: v => fmtText(v) },
    { key: "teamName", label: "Team", width: 1.1, format: v => fmtText(v) },
    { key: "status", label: "Status", width: 0.8, format: v => fmtText(v).toUpperCase() },
  ];
}

function getJerseyColumns(includeLowerSize: boolean): Column[] {
  const cols: Column[] = [
    { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
    { key: "name", label: "Name", width: 1.5 },
    { key: "teamName", label: "Team", width: 1.2, format: v => fmtText(v) },
    { key: "jerseyNumber", label: "Jersey No.", width: 0.75, format: v => fmtText(v) },
    { key: "jerseySize", label: "Jersey Size", width: 1.15, format: v => formatJerseySize(v) },
  ];
  if (includeLowerSize) {
    cols.push({ key: "lowerSize", label: "Lower Size", width: 0.85, format: v => formatLowerSize(v) });
  }
  cols.push(
    { key: "role", label: "Role", width: 0.95, format: v => fmtText(v).replace(/_/g, " ") },
    { key: "city", label: "City", width: 1, format: v => fmtText(v) },
    { key: "mobileNumber", label: "Mobile", width: 1.15, format: v => fmtText(v) },
  );
  return cols;
}

function getTeamPurseColumns(unit: "rupee" | "points", includeBooster: boolean): Column[] {
  const priceUnitSuffix = unit === "points" ? " (Pt.)" : " (₹)";
  const cols: Column[] = [
    { key: "name", label: "Team", width: 1.9 },
    { key: "shortCode", label: "Code", width: 0.6 },
    { key: "playerCount", label: "Players", width: 0.65 },
    { key: "purse", label: `Base Purse${priceUnitSuffix}`, width: 1.05, format: v => fmtShortAmount(v as number, unit) },
  ];
  if (includeBooster) {
    cols.push(
      { key: "boosterAmount", label: `Booster${priceUnitSuffix}`, width: 0.95, format: v => fmtShortAmount(v as number, unit) },
      { key: "effectivePurse", label: `Total Cap${priceUnitSuffix}`, width: 1.05, format: v => fmtShortAmount(v as number, unit) },
    );
  }
  cols.push(
    { key: "purseUsed", label: `Spent${priceUnitSuffix}`, width: 1.05, format: v => fmtShortAmount(v as number, unit) },
    { key: "purseRemaining", label: `Remaining${priceUnitSuffix}`, width: 1.05, format: v => fmtShortAmount(v as number, unit) },
    { key: "utilization", label: "Used %", width: 0.7, format: v => `${(v as number).toFixed(1)}%` },
  );
  return cols;
}

// ─── Report builder ──────────────────────────────────────────────────────────

export { REPORT_TYPES, buildReport };

async function buildReport(typeId: string, tournamentId: number, filters: Filters): Promise<ReportData | null> {
  const ctx = await loadContext(tournamentId);
  if (!ctx) return null;
  const t = ctx.tournament;
  const unit: "rupee" | "points" = (t.auctionUnit === "rupee" ? "rupee" : "points");
  const generatedAt = new Date().toISOString();
  const filtersApplied = buildFiltersDescription(filters, { categories: ctx.categoryMap, teams: ctx.teamMap }, unit);
  const regVisibility = resolveRegistrationFieldVisibilityFromTournament(t);
  const customQuestions = parseRegistrationCustomQuestions(t.registrationFieldsJson?.customQuestions);

  const enrich = (p: typeof playersTable.$inferSelect) => ({
    ...p,
    teamName: p.teamId ? ctx.teamMap.get(p.teamId) ?? null : null,
    teamShortCode: p.teamId ? ctx.teamShortCodeMap.get(p.teamId) ?? null : null,
    teamColor: p.teamId ? ctx.teamColorMap.get(p.teamId) ?? null : null,
    teamLogoUrl: p.teamId ? ctx.teamLogoMap.get(p.teamId) ?? null : null,
    categoryName: p.categoryId ? ctx.categoryMap.get(p.categoryId) ?? null : null,
    acquisitionPrice: resolveAcquisitionPrice(p),
    playerTagLabel: playerTagLabel(p.playerTag),
    genderLabel: formatPlayerGender(p.gender) ?? null,
    cricketProfile: formatCricketProfile(p),
    whatsappConsentLabel: p.whatsappConsent ? "Opted In" : "No",
    bidValueSourceLabel: bidValueSourceLabel(p.bidValueSource as "system" | "player" | null | undefined),
    paymentStatusLabel: p.registrationPaymentStatus
      ? p.registrationPaymentStatus.toUpperCase()
      : t.enableRegistrationPayment
        ? "UNSUBMITTED"
        : "-",
  });

  const meta = REPORT_TYPES.find(r => r.id === typeId);
  const reportTitle = meta?.title ?? typeId;

  const prioritizedSponsors = getSponsorsByPriority(parseSponsorLogos(t.sponsorLogos));
  const titleSponsorEntry = prioritizedSponsors.find(
    s => s.priorityType === SponsorPriorityType.TITLE || s.isTitleSponsor === true,
  );
  const coSponsorEntries = prioritizedSponsors
    .filter(s => s.priorityType === SponsorPriorityType.CO_SPONSOR || s.isCoSponsor === true)
    .slice(0, 3);

  const baseHeader = {
    reportTitle,
    tournamentName: t.name,
    tournamentSport: t.sport,
    tournamentLogoUrl: t.logoUrl ?? null,
    tournamentSeason: t.season ?? null,
    tournamentCity: t.city ?? null,
    sponsors: {
      titleSponsor: titleSponsorEntry ? { name: titleSponsorEntry.name || undefined, url: titleSponsorEntry.url } : null,
      coSponsors: coSponsorEntries.map(s => ({ name: s.name || undefined, url: s.url })),
    },
    auctionUnit: unit,
    generatedAt,
    filtersApplied,
  };

  if (typeId === "top_5_showcase") {
    const f: Filters = { ...filters, statuses: ["sold"] };
    const top5 = (await loadFilteredPlayers(tournamentId, f))
      .filter(p => !p.isNonPlayingMember)
      .map(enrich)
      .sort((a, b) => (b.acquisitionPrice ?? 0) - (a.acquisitionPrice ?? 0))
      .slice(0, 5);
    const totalSpend = top5.reduce((s, p) => s + (p.acquisitionPrice ?? 0), 0);
    return {
      ...baseHeader,
      summary: [
        { label: "Top Players", value: String(top5.length) },
        { label: "Combined Spend", value: fmtShortAmount(totalSpend, unit) },
        { label: "#1 Highest Sold", value: fmtShortAmount(top5[0]?.acquisitionPrice ?? 0, unit) },
      ],
      sections: [{
        heading: "Top 5 Highest Sold Players",
        columns: getSoldPlayerColumns(unit, { hideStatus: true }),
        rows: top5 as unknown as Record<string, unknown>[],
      }],
    };
  }

  if (typeId === "team_showcase") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true }))
      .filter(p => !p.isNonPlayingMember)
      .map(enrich);
    const sections: ReportSection[] = [];
    const teams = filters.teamIds?.length ? ctx.teams.filter(t => filters.teamIds!.includes(t.id)) : ctx.teams;
    for (const team of teams) {
      const rows = players.filter(p => p.teamId === team.id && (p.status === "sold" || p.status === "retained"))
        .sort((a, b) => (b.acquisitionPrice ?? 0) - (a.acquisitionPrice ?? 0));
      if (!rows.length) continue;
      const totalSpent = rows.reduce((s, p) => s + (p.acquisitionPrice ?? 0), 0);
      sections.push({
        heading: `${team.name} (${rows.length} players · Spent: ${fmtShortAmount(totalSpent, unit)})`,
        teamMeta: {
          id: team.id,
          name: team.name,
          shortCode: team.shortCode,
          color: team.color ?? null,
          logoUrl: team.logoUrl ?? null,
        },
        columns: getSoldPlayerColumns(unit),
        rows: rows as unknown as Record<string, unknown>[],
      });
    }
    return {
      ...baseHeader,
      summary: [
        { label: "Teams", value: String(sections.length) },
        { label: "Total Squad Players", value: String(sections.reduce((s, sec) => s + sec.rows.length, 0)) },
      ],
      sections,
    };
  }

  if (typeId === "master_catalogue") {
    const players = (await loadFilteredPlayers(tournamentId, filters)).map(enrich);
    const soldCount = players.filter(p => p.status === "sold").length;
    const retainedCount = players.filter(p => p.status === "retained").length;
    const unsoldCount = players.filter(p => p.status === "unsold").length;
    const availableCount = players.filter(p => p.status === "available").length;
    const withdrawnCount = players.filter(p => p.status === "withdrawn").length;
    return {
      ...baseHeader,
      summary: [
        { label: "Total Players", value: String(players.length) },
        { label: "Sold", value: String(soldCount) },
        { label: "Retained", value: String(retainedCount) },
        { label: "Unsold", value: String(unsoldCount) },
        { label: "Available", value: String(availableCount) },
        ...(withdrawnCount > 0 ? [{ label: "Withdrawn", value: String(withdrawnCount) }] : []),
      ],
      sections: [{ columns: getMasterCatalogueColumns(unit, t.sport), rows: players as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "category_wise") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true })).map(enrich);
    const sections: ReportSection[] = [];
    for (const cat of ctx.categories) {
      const rows = players.filter(p => p.categoryId === cat.id);
      if (rows.length) sections.push({ heading: `${cat.name} (${rows.length})`, columns: getMasterCatalogueColumns(unit, t.sport), rows: rows as unknown as Record<string, unknown>[] });
    }
    const uncategorised = players.filter(p => !p.categoryId);
    if (uncategorised.length) sections.push({ heading: `Uncategorised (${uncategorised.length})`, columns: getMasterCatalogueColumns(unit, t.sport), rows: uncategorised as unknown as Record<string, unknown>[] });
    return { ...baseHeader, summary: [{ label: "Categories", value: String(sections.length) }, { label: "Players", value: String(players.length) }], sections };
  }

  if (typeId === "city_wise") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true })).map(enrich);
    const groups = new Map<string, typeof players>();
    for (const p of players) {
      const key = p.city?.trim() || "Unknown";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
    const sections = [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([city, rows]) => ({ heading: `${city} (${rows.length})`, columns: getMasterCatalogueColumns(unit, t.sport), rows: rows as unknown as Record<string, unknown>[] }));
    return { ...baseHeader, summary: [{ label: "Cities", value: String(groups.size) }, { label: "Players", value: String(players.length) }], sections };
  }

  if (typeId === "registration_reconciliation") {
    const players = (await loadFilteredPlayers(tournamentId, filters)).map((p) => {
      const base = enrich(p);
      const rawAnswers = (p.customAnswersJson ?? {}) as Record<string, unknown>;
      const customExtras: Record<string, unknown> = {};
      for (const q of customQuestions) {
        const val = rawAnswers[q.id];
        customExtras[`custom_${q.id}`] = Array.isArray(val) ? val.join(", ") : val ?? "";
      }
      return { ...base, ...customExtras };
    });

    const cols: Column[] = [
      { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
      { key: "name", label: "Name", width: 1.5 },
      { key: "mobileNumber", label: "Mobile", width: 1.15, format: v => fmtText(v) },
      { key: "status", label: "Status", width: 0.85, format: v => fmtText(v).toUpperCase() },
      { key: "paymentStatusLabel", label: "Fee Status", width: 0.95, format: v => fmtText(v) },
      { key: "utrNumber", label: "UTR / Ref", width: 1.1, format: v => fmtText(v) },
      { key: "bidValueSourceLabel", label: "Bid Source", width: 0.9, format: v => fmtText(v) },
      { key: "basePrice", label: `Base Price${unit === "points" ? " (Pt.)" : " (₹)"}`, width: 1, format: v => fmtShortAmount(v as number, unit) },
      { key: "whatsappConsentLabel", label: "WA Opt-In", width: 0.85, format: v => fmtText(v) },
      { key: "globalPlayerId", label: "Global ID", width: 1.1, format: v => fmtText(v) },
    ];
    for (const q of customQuestions) {
      cols.push({ key: `custom_${q.id}`, label: q.label, width: 1.1, format: v => fmtText(v) });
    }

    const approved = players.filter(p => p.registrationPaymentStatus === "approved").length;
    const pending = players.filter(p => p.registrationPaymentStatus === "pending").length;
    const optedIn = players.filter(p => p.whatsappConsent).length;
    return {
      ...baseHeader,
      summary: [
        { label: "Registrations", value: String(players.length) },
        { label: "Fee Approved", value: String(approved) },
        { label: "Fee Pending", value: String(pending) },
        { label: "WA Opted-In", value: String(optedIn) },
      ],
      sections: [{ columns: cols, rows: players as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "availability_matrix") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true })).map(enrich);
    const configuredDates = (t.matchDates ?? "")
      .split(",")
      .map(d => d.trim())
      .filter(Boolean);
    const withAvailability = players.filter(p => p.availabilityDates && p.availabilityDates.trim().length > 0).length;
    const cols: Column[] = [
      { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
      { key: "name", label: "Name", width: 1.5 },
      { key: "teamName", label: "Team", width: 1.2, format: v => fmtText(v) },
      { key: "role", label: "Role", width: 1, format: v => fmtText(v).replace(/_/g, " ") },
      { key: "status", label: "Status", width: 0.85, format: v => fmtText(v).toUpperCase() },
      { key: "availabilityDates", label: "Available Match Dates", width: 2.2, format: v => fmtText(v) },
      { key: "mobileNumber", label: "Mobile", width: 1.15, format: v => fmtText(v) },
    ];
    return {
      ...baseHeader,
      summary: [
        { label: "Tournament Dates", value: String(configuredDates.length) },
        { label: "Active Players", value: String(players.length) },
        { label: "With Dates Set", value: String(withAvailability) },
      ],
      sections: [{
        heading: configuredDates.length > 0 ? `Configured Dates: ${configuredDates.join(", ")}` : "Player Availability Schedule",
        columns: cols,
        rows: players as unknown as Record<string, unknown>[],
      }],
    };
  }

  if (typeId === "jersey_sizing") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true })).map(enrich);
    const anyHasLower = players.some(p => Boolean(p.lowerSize && p.lowerSize.trim()));
    const includeLowerSize =
      filters.includeLowerSize !== undefined
        ? filters.includeLowerSize
        : regVisibility.lowerSize || anyHasLower;
    const groupBy = filters.jerseyGroupBy ?? "jerseySize";
    const cols = getJerseyColumns(includeLowerSize);

    const sections: ReportSection[] = [];
    let jerseyAssignedCount = 0;
    let lowerAssignedCount = 0;
    const jerseyCountMap = new Map<string, number>();
    const lowerCountMap = new Map<string, number>();

    for (const p of players) {
      const normJ = p.jerseySize?.trim() ? (normalizeJerseySize(p.jerseySize) ?? "Other") : "Unspecified";
      if (p.jerseySize?.trim()) jerseyAssignedCount += 1;
      jerseyCountMap.set(normJ, (jerseyCountMap.get(normJ) ?? 0) + 1);

      const normL = p.lowerSize?.trim() ? (normalizeLowerSize(p.lowerSize) ?? "Other") : "Unspecified";
      if (p.lowerSize?.trim()) lowerAssignedCount += 1;
      lowerCountMap.set(normL, (lowerCountMap.get(normL) ?? 0) + 1);
    }

    if (groupBy === "flat") {
      sections.push({
        heading: `All Players Kit Sheet (${players.length})`,
        columns: cols,
        rows: players as unknown as Record<string, unknown>[],
      });
    } else if (groupBy === "team") {
      const byTeam = new Map<string, typeof players>();
      for (const p of players) {
        const key = p.teamName ?? "Unassigned";
        if (!byTeam.has(key)) byTeam.set(key, []);
        byTeam.get(key)!.push(p);
      }
      for (const [teamLabel, rows] of [...byTeam.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        sections.push({
          heading: `${teamLabel} (${rows.length} players)`,
          columns: cols,
          rows: rows as unknown as Record<string, unknown>[],
        });
      }
    } else if (groupBy === "lowerSize") {
      const lowerOrder = [...LOWER_SIZE_VALUES, "Other", "Unspecified"];
      const groups = new Map<string, typeof players>();
      for (const p of players) {
        const key = p.lowerSize?.trim() ? (normalizeLowerSize(p.lowerSize) ?? "Other") : "Unspecified";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(p);
      }
      for (const size of lowerOrder) {
        const rows = groups.get(size);
        if (!rows?.length) continue;
        const label = size === "Unspecified" ? "Unspecified" : size === "Other" ? "Other / Legacy" : `Lower ${lowerSizeLabel(size)}`;
        sections.push({
          heading: `${label} (${rows.length} players)`,
          columns: cols,
          rows: rows as unknown as Record<string, unknown>[],
        });
      }
    } else {
      const sizeOrder = [...JERSEY_SIZE_VALUES, "Other", "Unspecified"];
      const groups = new Map<string, typeof players>();
      for (const p of players) {
        const key = p.jerseySize?.trim() ? (normalizeJerseySize(p.jerseySize) ?? "Other") : "Unspecified";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(p);
      }
      for (const size of sizeOrder) {
        const rows = groups.get(size);
        if (!rows?.length) continue;
        const label = size === "Unspecified" ? "Unspecified" : size === "Other" ? "Other / Legacy" : jerseySizeLabel(size);
        sections.push({
          heading: `${label} (${rows.length} players)`,
          columns: cols,
          rows: rows as unknown as Record<string, unknown>[],
        });
      }
    }

    // Vendor count summary section
    const countRows: Record<string, unknown>[] = [];
    for (const size of [...JERSEY_SIZE_VALUES, "Other", "Unspecified"]) {
      const count = jerseyCountMap.get(size) ?? 0;
      if (count > 0) {
        countRows.push({
          kitType: "Jersey",
          sizeLabel: size === "Unspecified" ? "Unspecified" : size === "Other" ? "Other / Legacy" : jerseySizeLabel(size),
          count,
        });
      }
    }
    if (includeLowerSize) {
      for (const size of [...LOWER_SIZE_VALUES, "Other", "Unspecified"]) {
        const count = lowerCountMap.get(size) ?? 0;
        if (count > 0) {
          countRows.push({
            kitType: "Lower",
            sizeLabel: size === "Unspecified" ? "Unspecified" : size === "Other" ? "Other / Legacy" : lowerSizeLabel(size),
            count,
          });
        }
      }
    }
    if (countRows.length > 0) {
      sections.push({
        heading: "Vendor Order Size Summary",
        columns: [
          { key: "kitType", label: "Kit Item", width: 1 },
          { key: "sizeLabel", label: "Size", width: 1.6 },
          { key: "count", label: "Quantity", width: 0.8 },
        ],
        rows: countRows,
      });
    }

    const summary = [
      { label: "Groups", value: String(Math.max(0, sections.length - (countRows.length > 0 ? 1 : 0))) },
      { label: "Total Players", value: String(players.length) },
      { label: "With Jersey Size", value: String(jerseyAssignedCount) },
    ];
    if (includeLowerSize) {
      summary.push({ label: "With Lower Size", value: String(lowerAssignedCount) });
    }

    return {
      ...baseHeader,
      summary,
      sections,
    };
  }

  if (typeId === "contact_directory") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true })).map(enrich);
    const withMobile = players.filter(p => p.mobileNumber && p.mobileNumber.trim());
    const withEmail = players.filter(p => p.email && p.email.trim());
    const withWaConsent = players.filter(p => p.whatsappConsent);
    return {
      ...baseHeader,
      summary: [
        { label: "Total Players", value: String(players.length) },
        { label: "With Mobile", value: String(withMobile.length) },
        { label: "WA Opted-In", value: String(withWaConsent.length) },
        { label: "With Email", value: String(withEmail.length) },
      ],
      sections: [{ columns: getContactColumns(), rows: players as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "non_playing_directory") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true }))
      .filter(p => p.isNonPlayingMember || p.playerTag === "owner" || p.playerTag === "co_owner")
      .map(enrich);
    const cols: Column[] = [
      { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
      { key: "name", label: "Name", width: 1.5 },
      { key: "teamName", label: "Team", width: 1.3, format: v => fmtText(v) },
      { key: "playerTagLabel", label: "Tag", width: 1, format: v => fmtText(v) },
      { key: "role", label: "Role", width: 1, format: v => fmtText(v).replace(/_/g, " ") },
      { key: "mobileNumber", label: "Mobile", width: 1.2, format: v => fmtText(v) },
      { key: "email", label: "Email", width: 1.4, format: v => fmtText(v) },
    ];
    return {
      ...baseHeader,
      summary: [{ label: "Non-Playing / Owners", value: String(players.length) }],
      sections: [{ columns: cols, rows: players as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "sold_players") {
    const f: Filters = { ...filters, statuses: ["sold"] };
    const players = (await loadFilteredPlayers(tournamentId, f))
      .filter(p => !p.isNonPlayingMember)
      .map(enrich)
      .sort((a, b) => (b.acquisitionPrice ?? 0) - (a.acquisitionPrice ?? 0));
    const retainedOnly = (await loadFilteredPlayers(tournamentId, { ...filters, statuses: ["retained"] }))
      .filter(p => !p.isNonPlayingMember)
      .map(enrich);
    const totalSoldSpend = players.reduce((s, p) => s + (p.acquisitionPrice ?? 0), 0);
    const totalRetainedSpend = retainedOnly.reduce((s, p) => s + (p.acquisitionPrice ?? 0), 0);
    const totalSquadSpend = totalSoldSpend + totalRetainedSpend;
    const avg = players.length ? totalSoldSpend / players.length : 0;
    return {
      ...baseHeader,
      summary: [
        { label: "Sold in Auction", value: String(players.length) },
        { label: "Auction Spend", value: fmtShortAmount(totalSoldSpend, unit) },
        { label: "Retained Spend", value: fmtShortAmount(totalRetainedSpend, unit) },
        { label: "Total Squad Spend", value: fmtShortAmount(totalSquadSpend, unit) },
        { label: "Average Bid", value: fmtShortAmount(avg, unit) },
        { label: "Highest Bid", value: fmtShortAmount(players[0]?.acquisitionPrice ?? 0, unit) },
      ],
      sections: [{ columns: getSoldPlayerColumns(unit, { hideStatus: true }), rows: players as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "unsold_players") {
    const f: Filters = { ...filters, statuses: ["unsold"] };
    const players = (await loadFilteredPlayers(tournamentId, f)).map(enrich);
    return {
      ...baseHeader,
      summary: [{ label: "Unsold Players", value: String(players.length) }],
      sections: [{ columns: getMasterCatalogueColumns(unit, t.sport), rows: players as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "top_sold") {
    const f: Filters = { ...filters, statuses: ["sold"] };
    const all = (await loadFilteredPlayers(tournamentId, f))
      .filter(p => !p.isNonPlayingMember)
      .map(enrich)
      .sort((a, b) => (b.acquisitionPrice ?? 0) - (a.acquisitionPrice ?? 0))
      .slice(0, 25);
    const totalSpend = all.reduce((s, p) => s + (p.acquisitionPrice ?? 0), 0);
    const avg = all.length ? totalSpend / all.length : 0;
    return {
      ...baseHeader,
      summary: [
        { label: "Showing", value: `Top ${all.length}` },
        { label: `Top ${all.length} Spend`, value: fmtShortAmount(totalSpend, unit) },
        { label: "Average Top Bid", value: fmtShortAmount(avg, unit) },
        { label: "Highest Bid", value: fmtShortAmount(all[0]?.acquisitionPrice ?? 0, unit) },
      ],
      sections: [{ columns: getSoldPlayerColumns(unit, { hideStatus: true }), rows: all as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "team_squad") {
    const players = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true })).map(enrich);
    const sections: ReportSection[] = [];
    const teams = filters.teamIds?.length ? ctx.teams.filter(t => filters.teamIds!.includes(t.id)) : ctx.teams;
    const isAuctionActive = t.auctionEnabled !== false;

    for (const team of teams) {
      const teamPlayers = players.filter((p) => {
        if (p.teamId !== team.id) return false;
        if (!isAuctionActive) return true;
        return p.status === "sold" || p.status === "retained";
      });
      const playingRows = teamPlayers.filter(p => !p.isNonPlayingMember);
      const nonPlayingRows = teamPlayers.filter(p => p.isNonPlayingMember);
      if (!playingRows.length && !nonPlayingRows.length) continue;

      const booster = ctx.boosterMap.get(team.id) ?? 0;
      const effectivePurse = computeEffectiveCapacity(team.purse, booster);
      const totalSpent = playingRows.reduce((s, p) => s + (p.acquisitionPrice ?? 0), 0);
      const heading = isAuctionActive
        ? `${team.name} (${playingRows.length} players${nonPlayingRows.length ? ` + ${nonPlayingRows.length} staff` : ""} · Spent: ${fmtShortAmount(totalSpent, unit)} · Purse: ${fmtShortAmount(effectivePurse, unit)})`
        : `${team.name} (${playingRows.length} players${nonPlayingRows.length ? ` + ${nonPlayingRows.length} staff` : ""})`;

      sections.push({
        heading,
        columns: isAuctionActive
          ? getSoldPlayerColumns(unit)
          : [
              { key: "serialNo", label: "Serial #", width: 0.6, format: v => fmtText(v) },
              { key: "name", label: "Name", width: 1.6 },
              { key: "role", label: "Role", width: 1, format: v => fmtText(v).replace(/_/g, " ") },
              { key: "playerTagLabel", label: "Tag", width: 0.9, format: v => fmtText(v) },
              { key: "city", label: "City", width: 1.1, format: v => fmtText(v) },
              { key: "mobileNumber", label: "Mobile", width: 1.2, format: v => fmtText(v) },
            ],
        rows: [...playingRows, ...nonPlayingRows] as unknown as Record<string, unknown>[],
      });
    }
    return {
      ...baseHeader,
      summary: [
        { label: "Teams", value: String(sections.length) },
        { label: "Total Players", value: String(sections.reduce((s, sec) => s + sec.rows.length, 0)) },
      ],
      sections,
    };
  }

  if (typeId === "team_purse") {
    const filteredPlayers = await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true });
    const counts = new Map<number, number>();
    const spentByTeam = new Map<number, number>();
    for (const p of filteredPlayers) {
      if (p.teamId && !p.isNonPlayingMember && (p.status === "sold" || p.status === "retained")) {
        counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1);
        const amt = resolveAcquisitionPrice(p) ?? 0;
        spentByTeam.set(p.teamId, (spentByTeam.get(p.teamId) ?? 0) + amt);
      }
    }
    const teamScope = filters.teamIds?.length ? ctx.teams.filter(t => filters.teamIds!.includes(t.id)) : ctx.teams;
    const anyBooster = teamScope.some(team => (ctx.boosterMap.get(team.id) ?? 0) > 0);
    const filtersNarrowSpend = !!(
      filters.categoryIds?.length ||
      filters.statuses?.length ||
      filters.roles?.length ||
      filters.cities?.length ||
      filters.genders?.length ||
      filters.playerTags?.length ||
      filters.search ||
      filters.minPrice != null ||
      filters.maxPrice != null
    );
    const rows = teamScope.map(team => {
      const boosterAmount = ctx.boosterMap.get(team.id) ?? 0;
      const effectivePurse = computeEffectiveCapacity(team.purse, boosterAmount);
      const used = filtersNarrowSpend ? (spentByTeam.get(team.id) ?? 0) : team.purseUsed;
      return {
        name: team.name,
        shortCode: team.shortCode,
        playerCount: counts.get(team.id) ?? 0,
        purse: team.purse,
        boosterAmount,
        effectivePurse,
        purseUsed: used,
        purseRemaining: effectivePurse - used,
        utilization: effectivePurse > 0 ? (used / effectivePurse) * 100 : 0,
      };
    }).sort((a, b) => b.purseUsed - a.purseUsed);
    const totalSpent = rows.reduce((s, r) => s + r.purseUsed, 0);
    const totalPurse = rows.reduce((s, r) => s + r.effectivePurse, 0);
    return {
      ...baseHeader,
      summary: [
        { label: "Teams", value: String(rows.length) },
        { label: "Total Capacity", value: fmtShortAmount(totalPurse, unit) },
        { label: "Total Spent", value: fmtShortAmount(totalSpent, unit) },
        { label: "Remaining", value: fmtShortAmount(totalPurse - totalSpent, unit) },
      ],
      sections: [{ columns: getTeamPurseColumns(unit, anyBooster), rows: rows as unknown as Record<string, unknown>[] }],
    };
  }

  if (typeId === "financial_summary") {
    const allPlayers = (await loadFilteredPlayers(tournamentId, filters, { excludeWithdrawnByDefault: true }))
      .filter(p => !p.isNonPlayingMember);
    const sold = allPlayers.filter(p => p.status === "sold");
    const unsold = allPlayers.filter(p => p.status === "unsold");
    const retained = allPlayers.filter(p => p.status === "retained");
    const totalSoldSpend = sold.reduce((s, p) => s + (p.soldPrice ?? 0), 0);
    const totalRetainedSpend = retained.reduce((s, p) => s + resolveRetainedSpend(p), 0);
    const totalSpend = totalSoldSpend + totalRetainedSpend;
    const avg = sold.length ? totalSoldSpend / sold.length : 0;
    const sortedSold = [...sold].sort((a, b) => (b.soldPrice ?? 0) - (a.soldPrice ?? 0));
    const top = sortedSold.slice(0, 10);
    const cheap = [...sold].sort((a, b) => (a.soldPrice ?? 0) - (b.soldPrice ?? 0)).slice(0, 5);
    return {
      ...baseHeader,
      summary: [
        { label: "Total Players", value: String(allPlayers.length) },
        { label: "Sold in Auction", value: String(sold.length) },
        { label: "Retained", value: String(retained.length) },
        { label: "Unsold", value: String(unsold.length) },
        { label: "Auction Spend", value: fmtShortAmount(totalSoldSpend, unit) },
        { label: "Retained Spend", value: fmtShortAmount(totalRetainedSpend, unit) },
        { label: "Total Spend", value: fmtShortAmount(totalSpend, unit) },
        { label: "Average Bid", value: fmtShortAmount(avg, unit) },
        { label: "Highest Bid", value: fmtShortAmount(sortedSold[0]?.soldPrice ?? 0, unit) },
      ],
      sections: [
        { heading: "Top 10 Spends", columns: getSoldPlayerColumns(unit, { hideStatus: true }), rows: top.map(enrich) as unknown as Record<string, unknown>[] },
        { heading: "Lowest 5 Spends", columns: getSoldPlayerColumns(unit, { hideStatus: true }), rows: cheap.map(enrich) as unknown as Record<string, unknown>[] },
      ],
    };
  }

  return null;
}

// ─── Branding helper ──────────────────────────────────────────────────────────

type BrandingData = {
  brandName: string;
  watermarkImageBuffer: Buffer | null;
  watermarkText: string;
  watermarkOpacity: number;
};

async function fetchBranding(): Promise<BrandingData> {
  const branding = await brandingService.resolvePdfWatermarkBranding();
  return {
    brandName: branding.brandName,
    watermarkImageBuffer: branding.watermarkImageBuffer,
    watermarkText: branding.watermarkText,
    watermarkOpacity: branding.watermarkOpacity,
  };
}

// ─── PDF renderer ─────────────────────────────────────────────────────────────

function renderPdf(report: ReportData, res: Response, branding: BrandingData): void {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 32, bufferPages: true, info: { Title: report.reportTitle, Author: branding.brandName } });
  doc.pipe(res);

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  function header() {
    doc.fillColor("#0a0a0a").rect(doc.page.margins.left, doc.page.margins.top, pageWidth, 50).fill();
    doc.fillColor("#FBBF24").font("Helvetica-Bold").fontSize(18).text(branding.brandName, doc.page.margins.left + 14, doc.page.margins.top + 10);
    doc.fillColor("#ffffff").font("Helvetica").fontSize(9).text(`${report.tournamentSport.toUpperCase()} · ${report.tournamentName}`, doc.page.margins.left + 14, doc.page.margins.top + 32);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(11).text(report.reportTitle, doc.page.margins.left, doc.page.margins.top + 10, { width: pageWidth - 28, align: "right" });
    doc.fillColor("#cbd5e1").font("Helvetica").fontSize(8).text(`Generated: ${new Date(report.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`, doc.page.margins.left, doc.page.margins.top + 32, { width: pageWidth - 14, align: "right" });
    doc.fillColor("#000000");
    doc.y = doc.page.margins.top + 60;
  }

  function summary() {
    if (!report.summary?.length) return;
    const boxW = pageWidth / report.summary.length;
    const yTop = doc.y;
    report.summary.forEach((s, i) => {
      const x = doc.page.margins.left + i * boxW;
      doc.roundedRect(x + 3, yTop, boxW - 6, 36, 4).fillAndStroke("#fef3c7", "#fcd34d");
      doc.fillColor("#78350f").font("Helvetica").fontSize(7).text(s.label.toUpperCase(), x + 8, yTop + 5, { width: boxW - 16 });
      const safeVal = String(s.value).replace(/₹/g, "Rs. ");
      doc.fillColor("#1f2937").font("Helvetica-Bold").fontSize(12).text(safeVal, x + 8, yTop + 16, { width: boxW - 16 });
    });
    doc.fillColor("#000000");
    doc.y = yTop + 44;
  }

  function filtersBlock() {
    if (!report.filtersApplied.length) return;
    const safeFilters = report.filtersApplied.map(f => f.replace(/₹/g, "Rs. "));
    doc.fillColor("#475569").font("Helvetica-Oblique").fontSize(8)
      .text(`Filters → ${safeFilters.join("  ·  ")}`, doc.page.margins.left, doc.y, { width: pageWidth });
    doc.moveDown(0.4);
    doc.fillColor("#000000");
  }

  function renderSection(section: ReportSection) {
    const totalW = section.columns.reduce((s, c) => s + (c.width ?? 1), 0);
    const colWidths = section.columns.map(c => ((c.width ?? 1) / totalW) * pageWidth);

    const drawTableHeader = () => {
      const hY = doc.y;
      doc.rect(doc.page.margins.left, hY, pageWidth, 18).fill("#1e293b");
      let x = doc.page.margins.left + 6;
      doc.fillColor("#fbbf24").font("Helvetica-Bold").fontSize(8);
      section.columns.forEach((c, i) => {
        const safeHeaderLabel = c.label.toUpperCase().replace(/₹/g, "RS.");
        doc.text(safeHeaderLabel, x, hY + 5, { width: colWidths[i] - 6, ellipsis: true, lineBreak: false });
        x += colWidths[i];
      });
      doc.fillColor("#000000");
      doc.y = hY + 18;
    };

    // Need room for section heading + table header + at least 2 data rows (~60pt)
    if (doc.y + 60 > doc.page.height - doc.page.margins.bottom - 20) {
      doc.addPage();
      header();
    }

    if (section.heading) {
      doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(11).text(section.heading.replace(/₹/g, "Rs. "), doc.page.margins.left, doc.y);
      doc.moveDown(0.3);
    }

    if (!section.rows.length) {
      doc.fillColor("#94a3b8").font("Helvetica-Oblique").fontSize(9).text("No matching records found", doc.page.margins.left, doc.y);
      doc.moveDown(0.5);
      return;
    }

    // header row
    drawTableHeader();

    // data rows
    section.rows.forEach((row, idx) => {
      if (doc.y + 20 > doc.page.height - doc.page.margins.bottom - 20) {
        doc.addPage();
        header();
        if (section.heading) {
          doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9).text(`${section.heading.replace(/₹/g, "Rs. ")} (continued)`, doc.page.margins.left, doc.y);
          doc.moveDown(0.2);
        }
        drawTableHeader();
      }

      const rY = doc.y;
      if (idx % 2 === 0) doc.rect(doc.page.margins.left, rY, pageWidth, 16).fill("#f8fafc");
      let cx = doc.page.margins.left + 6;
      doc.fillColor("#0f172a").font("Helvetica").fontSize(8);
      section.columns.forEach((c, i) => {
        const raw = row[c.key];
        const text = c.format ? c.format(raw, row) : fmtText(raw);
        const safeText = String(text).replace(/₹/g, "Rs. ");
        doc.text(safeText, cx, rY + 4, { width: colWidths[i] - 6, ellipsis: true, lineBreak: false });
        cx += colWidths[i];
      });
      doc.y = rY + 16;
    });

    doc.moveDown(0.6);
  }

  header();
  summary();
  filtersBlock();
  report.sections.forEach((s) => renderSection(s));

  // Footer with page numbers + watermark
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const w = doc.page.width;
    const h = doc.page.height;
    // watermark
    drawPdfPageWatermark(doc, branding);
    // footer
    doc.fillColor("#94a3b8").font("Helvetica").fontSize(7)
      .text(`Page ${i + 1} of ${range.count}  ·  ${branding.brandName} Report Center  ·  Confidential`, doc.page.margins.left, h - doc.page.margins.bottom + 6, { width: w - doc.page.margins.left - doc.page.margins.right, align: "center" });
  }

  doc.end();
}

// ─── Excel renderer ───────────────────────────────────────────────────────────

async function renderExcel(report: ReportData, res: Response, branding: BrandingData): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = branding.brandName;
  wb.created = new Date();

  for (let si = 0; si < report.sections.length; si++) {
    const section = report.sections[si];
    const sheetName = (section.heading?.split("(")[0].trim() || report.reportTitle).slice(0, 28) + (report.sections.length > 1 ? ` ${si + 1}` : "");
    const sheet = wb.addWorksheet(sheetName.replace(/[\\/?*[\]:]/g, "-"));

    // Title rows
    const colCount = Math.max(1, section.columns.length + 1);
    sheet.mergeCells(1, 1, 1, colCount);
    sheet.getCell(1, 1).value = `${report.tournamentName} — ${report.reportTitle}`;
    sheet.getCell(1, 1).font = { bold: true, size: 14, color: { argb: "FF0F172A" } };

    sheet.mergeCells(2, 1, 2, colCount);
    sheet.getCell(2, 1).value = `Generated ${new Date(report.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`;
    sheet.getCell(2, 1).font = { italic: true, size: 9, color: { argb: "FF64748B" } };

    if (section.heading) {
      sheet.mergeCells(3, 1, 3, colCount);
      sheet.getCell(3, 1).value = section.heading;
      sheet.getCell(3, 1).font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
    }

    const headerRowIdx = section.heading ? 5 : 4;
    sheet.getRow(headerRowIdx).values = ["#", ...section.columns.map(c => c.label)];
    sheet.getRow(headerRowIdx).font = { bold: true, color: { argb: "FFFBBF24" } };
    sheet.getRow(headerRowIdx).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    sheet.getRow(headerRowIdx).alignment = { vertical: "middle" };

    section.rows.forEach((row, idx) => {
      const r = sheet.getRow(headerRowIdx + 1 + idx);
      r.getCell(1).value = idx + 1;
      r.getCell(1).numFmt = "#,##0";

      section.columns.forEach((c, colIdx) => {
        const raw = row[c.key];
        const cell = r.getCell(colIdx + 2);

        // Numeric money fields
        if (["basePrice", "soldPrice", "retainedPrice", "acquisitionPrice", "purse", "boosterAmount", "effectivePurse", "purseUsed", "purseRemaining"].includes(c.key)) {
          if (raw !== null && raw !== undefined && !Number.isNaN(Number(raw))) {
            cell.value = Number(raw);
            if (report.auctionUnit === "rupee") {
              cell.numFmt = "[$₹-4009]#,##,##0";
            } else {
              cell.numFmt = '#,##,##0 "Pt."';
            }
          } else {
            cell.value = "";
          }
        } else if (c.key === "utilization") {
          if (raw !== null && raw !== undefined && !Number.isNaN(Number(raw))) {
            cell.value = Number(raw) / 100;
            cell.numFmt = "0.0%";
          } else {
            cell.value = "";
          }
        } else if (c.key === "playerCount" || c.key === "serialNo" || c.key === "count") {
          if (raw !== null && raw !== undefined && !Number.isNaN(Number(raw))) {
            cell.value = Number(raw);
            cell.numFmt = "#,##0";
          } else {
            cell.value = "";
          }
        } else {
          // Standard text / formatted text
          const formatted = c.format ? c.format(raw, row) : (raw === null || raw === undefined ? "" : String(raw));
          cell.value = formatted;
        }
      });

      if (idx % 2 === 0) {
        r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
    });

    // column widths
    sheet.getColumn(1).width = 5;
    section.columns.forEach((c, i) => {
      sheet.getColumn(i + 2).width = Math.max(12, (c.width ?? 1) * 14);
    });
    sheet.views = [{ state: "frozen", ySplit: headerRowIdx }];
  }

  // Summary sheet
  if (report.summary?.length) {
    const s = wb.addWorksheet("Summary");
    s.getCell(1, 1).value = report.reportTitle;
    s.getCell(1, 1).font = { bold: true, size: 14 };
    s.mergeCells(1, 1, 1, 2);
    s.getCell(2, 1).value = report.tournamentName;
    s.mergeCells(2, 1, 2, 2);
    report.summary.forEach((row, i) => {
      s.getCell(4 + i, 1).value = row.label;
      s.getCell(4 + i, 1).font = { bold: true };
      s.getCell(4 + i, 2).value = row.value;
    });
    if (report.filtersApplied.length) {
      const start = 5 + report.summary.length;
      s.getCell(start, 1).value = "Filters";
      s.getCell(start, 1).font = { bold: true };
      report.filtersApplied.forEach((f, i) => { s.getCell(start + 1 + i, 1).value = f; });
    }
    s.getColumn(1).width = 24;
    s.getColumn(2).width = 30;
  }

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  await wb.xlsx.write(res);
  res.end();
}

// ─── CSV renderer ─────────────────────────────────────────────────────────────

function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function renderCsv(report: ReportData, res: Response): void {
  const lines: string[] = [];
  lines.push(`# ${report.tournamentName} - ${report.reportTitle}`);
  lines.push(`# Generated ${new Date(report.generatedAt).toISOString()}`);
  if (report.filtersApplied.length) lines.push(`# Filters: ${report.filtersApplied.join(" | ")}`);
  for (const section of report.sections) {
    lines.push("");
    if (section.heading) lines.push(`# ${section.heading}`);
    lines.push(section.columns.map(c => csvEscape(c.label)).join(","));
    for (const row of section.rows) {
      lines.push(section.columns.map(c => {
        const raw = row[c.key];
        return csvEscape(c.format ? c.format(raw, row) : raw);
      }).join(","));
    }
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.send(lines.join("\n"));
}

// ─── Routes ───────────────────────────────────────────────────────────────────

router.get("/auth/admin/reports/types", requireReportAuth, heavyLimiter, (_req, res) => {
  res.json({ reports: REPORT_TYPES });
});

router.get("/auth/admin/reports/:tournamentId/context", requireReportAuth, heavyLimiter, async (req, res) => {
  const tournamentId = parseInt(String(req.params.tournamentId));
  if (!Number.isFinite(tournamentId)) { res.status(400).json({ error: "Invalid tournament id" }); return; }
  if (!(await verifyReportAccess(req, res, tournamentId))) return;
  const ctx = await loadContext(tournamentId);
  if (!ctx) { res.status(404).json({ error: "Tournament not found" }); return; }
  // distinct roles, cities, sizes, genders, tags for filter dropdowns
  const allPlayers = await db.select().from(playersTable).where(eq(playersTable.tournamentId, tournamentId));
  const roles = [...new Set(allPlayers.map(p => p.role).filter((r): r is string => !!r))].sort();
  const cities = [...new Set(allPlayers.map(p => p.city).filter((c): c is string => !!c))].sort();
  const genders = [...new Set(allPlayers.map(p => p.gender).filter((g): g is string => !!g))].sort();
  const playerTags = [...new Set(allPlayers.map(p => p.playerTag).filter((t): t is string => !!t))].sort();
  const jerseySizes = [...new Set(allPlayers.map(p => p.jerseySize ? (normalizeJerseySize(p.jerseySize) ?? p.jerseySize.trim()) : null).filter((s): s is string => !!s))]
    .sort((a, b) => {
      const ai = JERSEY_SIZE_VALUES.indexOf(a as typeof JERSEY_SIZE_VALUES[number]);
      const bi = JERSEY_SIZE_VALUES.indexOf(b as typeof JERSEY_SIZE_VALUES[number]);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
  const lowerSizes = [...new Set(allPlayers.map(p => p.lowerSize ? (normalizeLowerSize(p.lowerSize) ?? p.lowerSize.trim()) : null).filter((s): s is string => !!s))]
    .sort((a, b) => {
      const ai = LOWER_SIZE_VALUES.indexOf(a as typeof LOWER_SIZE_VALUES[number]);
      const bi = LOWER_SIZE_VALUES.indexOf(b as typeof LOWER_SIZE_VALUES[number]);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
  const regVisibility = resolveRegistrationFieldVisibilityFromTournament(ctx.tournament);
  const anyHasLowerSize = allPlayers.some(p => Boolean(p.lowerSize?.trim()));
  res.json({
    tournament: {
      id: ctx.tournament.id,
      name: ctx.tournament.name,
      sport: ctx.tournament.sport,
      logoUrl: ctx.tournament.logoUrl ?? null,
      season: ctx.tournament.season ?? null,
      city: ctx.tournament.city ?? null,
      auctionUnit: ctx.tournament.auctionUnit ?? "points",
      auctionEnabled: ctx.tournament.auctionEnabled !== false,
      scoringEnabled: ctx.tournament.scoringEnabled === true,
      enableRegistrationPayment: ctx.tournament.enableRegistrationPayment === true,
      bidValueMode: ctx.tournament.bidValueMode ?? "system",
      matchDates: ctx.tournament.matchDates ?? null,
      hasLowerSizeConfigured: regVisibility.lowerSize || anyHasLowerSize,
    },
    teams: ctx.teams.map(t => ({ id: t.id, name: t.name, shortCode: t.shortCode, color: t.color })),
    categories: ctx.categories.map(c => ({ id: c.id, name: c.name, colorCode: c.colorCode })),
    roles,
    cities,
    genders,
    playerTags,
    jerseySizes,
    jerseySizeOptions: [...JERSEY_SIZE_VALUES],
    lowerSizes,
    lowerSizeOptions: [...LOWER_SIZE_VALUES],
    playerCount: allPlayers.length,
  });
});

router.post("/auth/admin/reports/:tournamentId/preview", requireReportAuth, heavyLimiter, async (req, res) => {
  const tournamentId = parseInt(String(req.params.tournamentId));
  if (!Number.isFinite(tournamentId)) { res.status(400).json({ error: "Invalid tournament id" }); return; }
  if (!(await verifyReportAccess(req, res, tournamentId))) return;
  const parsed = previewBodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body", details: parsed.error.issues }); return; }
  if (!REPORT_TYPES.find(r => r.id === parsed.data.type)) { res.status(400).json({ error: "Unknown report type" }); return; }
  const data = await buildReport(parsed.data.type, tournamentId, parsed.data.filters ?? {});
  if (!data) { res.status(404).json({ error: "Report or tournament not found" }); return; }
  res.json(data);
});

router.post("/auth/admin/reports/:tournamentId/export", requireReportAuth, exportLimiter, async (req, res) => {
  const tournamentId = parseInt(String(req.params.tournamentId));
  if (!Number.isFinite(tournamentId)) { res.status(400).json({ error: "Invalid tournament id" }); return; }
  if (!(await verifyReportAccess(req, res, tournamentId))) return;
  const parsed = exportBodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body", details: parsed.error.issues }); return; }
  if (!REPORT_TYPES.find(r => r.id === parsed.data.type)) { res.status(400).json({ error: "Unknown report type" }); return; }
  const { type, filters, format } = parsed.data;
  const [data, branding] = await Promise.all([
    buildReport(type, tournamentId, filters ?? {}),
    fetchBranding(),
  ]);
  if (!data) { res.status(404).json({ error: "Report or tournament not found" }); return; }
  const safeName = `${data.tournamentName}-${data.reportTitle}-${new Date().toISOString().slice(0, 10)}`.replace(/[^a-z0-9-]/gi, "_");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}.${format}"`);
  if (format === "pdf") { renderPdf(data, res, branding); return; }
  if (format === "xlsx") { await renderExcel(data, res, branding); return; }
  if (format === "csv") { renderCsv(data, res); return; }
  res.status(400).json({ error: "Unsupported format" });
});

// ── Cheer settings (master admin only) ───────────────────────────────────────

router.patch("/auth/admin/tournaments/:tournamentId/cheer-settings", requireMasterAdmin, async (req, res) => {
  const tid = parseInt(String(req.params.tournamentId));
  if (isNaN(tid)) {
    res.status(400).json({ error: "Invalid tournament ID" });
    return;
  }

  const schema = z.object({
    cheerMessagesEnabled: z.boolean().optional(),
    cheerMessagePresets: z.array(z.string().max(120)).min(8).max(10).optional(),
    cheerCooldownSeconds: z.number().int().min(2).max(60).optional(),
    cheerHeatMeterEnabled: z.boolean().optional(),
    cheerFanBattleEnabled: z.boolean().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input" });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.cheerMessagesEnabled !== undefined) {
    updates.cheerMessagesEnabled = parsed.data.cheerMessagesEnabled;
  }
  if (parsed.data.cheerMessagePresets !== undefined) {
    updates.cheerMessagePresets = JSON.stringify(parsed.data.cheerMessagePresets);
  }
  if (parsed.data.cheerCooldownSeconds !== undefined) {
    updates.cheerCooldownSeconds = parsed.data.cheerCooldownSeconds;
  }
  if (parsed.data.cheerHeatMeterEnabled !== undefined) {
    updates.cheerHeatMeterEnabled = parsed.data.cheerHeatMeterEnabled;
  }
  if (parsed.data.cheerFanBattleEnabled !== undefined) {
    updates.cheerFanBattleEnabled = parsed.data.cheerFanBattleEnabled;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "Nothing to update" });
    return;
  }

  const [updated] = await db
    .update(tournamentsTable)
    .set(updates)
    .where(eq(tournamentsTable.id, tid))
    .returning({ id: tournamentsTable.id });

  if (!updated) {
    res.status(404).json({ error: "Tournament not found" });
    return;
  }

  res.json({ ok: true });
});

// suppress unused-warning helpers
void desc;

export default router;
