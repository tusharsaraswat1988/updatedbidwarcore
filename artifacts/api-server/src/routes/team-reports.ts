import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { tournamentsTable, teamsTable, categoriesTable, playersTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { resolveRetainedSpend } from "@workspace/api-base/retained-price";
import { buildTeamReportAuctionRules, computeTeamReportPlanningRows } from "@workspace/api-base/team-report-rules";
import { parseSponsorLogos, getSponsorsByPriority } from "@workspace/api-base/sponsor-priority";
import { PLATFORM_BASE_URL } from "@workspace/api-base/branding-assets";
import { canAccessPrivateTournamentData } from "../middleware/require-organizer";
import { brandingService } from "../lib/branding-service.js";
import { drawPdfPageWatermark, fetchImageBuffer } from "../lib/pdf-branding.js";
import { jerseySizeLabel } from "@workspace/api-base/jersey-size";
import { lowerSizeLabel } from "@workspace/api-base/lower-size";

function playerAcquisitionAmount(p: {
  status: string;
  soldPrice: number | null;
  retainedPrice: number | null;
  basePrice: number;
}): number {
  if (p.status === "retained") return resolveRetainedSpend(p);
  return p.soldPrice ?? 0;
}

const router = Router();

function fmtAmount(n: number | null | undefined, unit: "rupee" | "points" = "points", forPdf = false): string {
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
  if (unit === "rupee") {
    return `${forPdf ? "Rs. " : "₹"}${prefix}${result}`;
  }
  return `${prefix}${result} Pt.`;
}

function fmtShort(n: number | null | undefined, unit: "rupee" | "points" = "points", forPdf = false): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "-";
  if (n >= 10000000) {
    const val = (n / 10000000).toFixed(2);
    return unit === "rupee" ? `${forPdf ? "Rs. " : "₹"}${val} Cr` : `${val} Cr Pt.`;
  }
  if (n >= 100000) {
    const val = (n / 100000).toFixed(2);
    return unit === "rupee" ? `${forPdf ? "Rs. " : "₹"}${val} L` : `${val} L Pt.`;
  }
  if (n >= 1000) {
    const val = (n / 1000).toFixed(1);
    return unit === "rupee" ? `${forPdf ? "Rs. " : "₹"}${val} K` : `${val} K Pt.`;
  }
  return unit === "rupee" ? `${forPdf ? "Rs. " : "₹"}${n}` : `${n} Pt.`;
}

router.get("/tournaments/:tournamentId/team-reports", async (req: Request, res: Response) => {
  const tid = parseInt(String(req.params.tournamentId));
  if (!(await canAccessPrivateTournamentData(req, tid))) { res.status(403).json({ error: "Unauthorized" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!tournament) { res.status(404).json({ error: "Tournament not found" }); return; }

  const teams = await db.select().from(teamsTable).where(eq(teamsTable.tournamentId, tid)).orderBy(teamsTable.createdAt);
  const players = await db.select({
    teamId: playersTable.teamId,
    status: playersTable.status,
    isNonPlayingMember: playersTable.isNonPlayingMember,
  }).from(playersTable).where(eq(playersTable.tournamentId, tid));

  const result = teams.map(team => {
    const tp = players.filter(p => p.teamId === team.id);
    return {
      teamId: team.id,
      teamName: team.name,
      shortCode: team.shortCode,
      ownerName: team.ownerName,
      logoUrl: team.logoUrl ?? null,
      color: team.color ?? null,
      purse: team.purse,
      purseUsed: team.purseUsed,
      retainedCount: tp.filter(p => p.status === "retained" && !p.isNonPlayingMember).length,
      preSoldCount: tp.filter(p => p.status === "sold" && !p.isNonPlayingMember).length,
      nonPlayingCount: tp.filter(p => p.isNonPlayingMember).length,
    };
  });

  res.json(result);
});

router.get("/tournaments/:tournamentId/team-reports/:teamId", async (req: Request, res: Response) => {
  const tid = parseInt(String(req.params.tournamentId));
  const teamId = parseInt(String(req.params.teamId));
  if (!(await canAccessPrivateTournamentData(req, tid))) { res.status(403).json({ error: "Unauthorized" }); return; }

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!tournament) { res.status(404).json({ error: "Tournament not found" }); return; }

  const [team] = await db.select().from(teamsTable).where(and(eq(teamsTable.id, teamId), eq(teamsTable.tournamentId, tid)));
  if (!team) { res.status(404).json({ error: "Team not found" }); return; }

  const categories = await db.select().from(categoriesTable).where(eq(categoriesTable.tournamentId, tid)).orderBy(categoriesTable.sortOrder);
  const catMap = new Map(categories.map(c => [c.id, c]));

  const allPlayers = await db.select().from(playersTable).where(and(eq(playersTable.teamId, teamId), eq(playersTable.tournamentId, tid))).orderBy(playersTable.serialNo);

  const enrich = (p: typeof playersTable.$inferSelect) => ({
    id: p.id,
    serialNo: p.serialNo,
    name: p.name,
    role: p.role ?? null,
    city: p.city ?? null,
    age: p.age ?? null,
    gender: p.gender ?? null,
    photoUrl: p.photoUrl ?? null,
    mobileNumber: p.mobileNumber || null,
    email: p.email ?? null,
    jerseyNumber: p.jerseyNumber ?? null,
    jerseySize: p.jerseySize ?? null,
    lowerSize: p.lowerSize ?? null,
    playerTag: p.playerTag ?? null,
    categoryId: p.categoryId ?? null,
    categoryName: p.categoryId ? (catMap.get(p.categoryId)?.name ?? null) : null,
    categoryColor: p.categoryId ? (catMap.get(p.categoryId)?.colorCode ?? null) : null,
    basePrice: p.basePrice,
    soldPrice: p.soldPrice ?? null,
    retainedPrice: p.retainedPrice ?? null,
    status: p.status,
    isNonPlayingMember: p.isNonPlayingMember,
  });

  const retainedPlayers = allPlayers.filter(p => p.status === "retained" && !p.isNonPlayingMember).map(enrich);
  const preSoldPlayers = allPlayers.filter(p => p.status === "sold" && !p.isNonPlayingMember).map(enrich);
  const nonPlayingMembers = allPlayers.filter(p => p.isNonPlayingMember).map(enrich);

  const retainedSpend = retainedPlayers.reduce((s, p) => s + playerAcquisitionAmount(p), 0);
  const preSoldSpend = preSoldPlayers.reduce((s, p) => s + playerAcquisitionAmount(p), 0);
  const remainingPurse = team.purse - retainedSpend - preSoldSpend;

  const totalAcquired = retainedPlayers.length + preSoldPlayers.length;
  const { planningRows, slotsRemaining } = computeTeamReportPlanningRows(
    totalAcquired,
    tournament.minimumSquadSize,
    tournament.maximumSquadSize,
  );

  const auctionRules = buildTeamReportAuctionRules({
    minBid: tournament.minBid,
    auctionUnit: tournament.auctionUnit,
    bidValueMode: tournament.bidValueMode,
    minimumSquadSize: tournament.minimumSquadSize,
    maximumSquadSize: tournament.maximumSquadSize,
    categories: categories.map((category) => ({
      name: category.name,
      minBid: category.minBid,
    })),
    tournament,
  });

  const sponsors = getSponsorsByPriority(parseSponsorLogos(tournament.sponsorLogos))
    .map((sponsor) => ({
      name: sponsor.name?.trim() || "Sponsor",
      type: sponsor.type ?? null,
    }))
    .filter((sponsor) => sponsor.name.length > 0);

  res.json({
    isLicensed: tournament.licenseStatus === "active" || (tournament.licenseStatus === "completed" && tournament.licenseGrantedAt != null),
    tournament: {
      id: tournament.id,
      name: tournament.name,
      sport: tournament.sport,
      status: tournament.status,
      logoUrl: tournament.logoUrl ?? null,
      licenseStatus: tournament.licenseStatus,
      minimumSquadSize: tournament.minimumSquadSize,
      maximumSquadSize: tournament.maximumSquadSize,
      auctionUnit: tournament.auctionUnit,
    },
    team: {
      id: team.id,
      name: team.name,
      shortCode: team.shortCode,
      ownerName: team.ownerName,
      ownerMobile: team.ownerMobile,
      ownerEmail: team.ownerEmail ?? null,
      ownerPhotoUrl: team.ownerPhotoUrl ?? null,
      logoUrl: team.logoUrl ?? null,
      color: team.color ?? null,
      purse: team.purse,
      purseUsed: team.purseUsed,
    },
    purgeSummary: {
      totalPurse: team.purse,
      retainedSpend,
      preSoldSpend,
      remainingPurse,
    },
    auctionRules,
    sponsors,
    platform: {
      brandName: "BidWar",
      websiteUrl: PLATFORM_BASE_URL,
    },
    retainedPlayers,
    preSoldPlayers,
    nonPlayingMembers,
    categories: categories.map(c => ({ id: c.id, name: c.name, colorCode: c.colorCode ?? null })),
    squadInfo: { totalAcquired, slotsRemaining, planningRows },
  });
});

const pdfBodySchema = z.object({
  columns: z.array(z.string()).default([]),
});

router.post("/tournaments/:tournamentId/team-reports/:teamId/pdf", async (req: Request, res: Response) => {
  const tid = parseInt(String(req.params.tournamentId));
  const teamId = parseInt(String(req.params.teamId));
  if (!(await canAccessPrivateTournamentData(req, tid))) { res.status(403).json({ error: "Unauthorized" }); return; }

  const body = pdfBodySchema.safeParse(req.body);
  const selectedCols: string[] = body.success ? body.data.columns : [];

  const [tournament] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, tid));
  if (!tournament) { res.status(404).json({ error: "Tournament not found" }); return; }

  const [team] = await db.select().from(teamsTable).where(and(eq(teamsTable.id, teamId), eq(teamsTable.tournamentId, tid)));
  if (!team) { res.status(404).json({ error: "Team not found" }); return; }

  const isLicensed = tournament.licenseStatus === "active" || (tournament.licenseStatus === "completed" && tournament.licenseGrantedAt != null);
  const unit = tournament.auctionUnit === "rupee" ? "rupee" : "points";
  const isCompleted = tournament.status === "completed";

  const categories = await db.select().from(categoriesTable).where(eq(categoriesTable.tournamentId, tid)).orderBy(categoriesTable.sortOrder);
  const catMap = new Map(categories.map(c => [c.id, c]));

  const allPlayers = await db.select().from(playersTable).where(and(eq(playersTable.teamId, teamId), eq(playersTable.tournamentId, tid))).orderBy(playersTable.serialNo);

  type EnrichedPlayer = {
    id: number; serialNo: number; name: string; role: string | null; city: string | null; age: number | null;
    mobileNumber: string | null; email: string | null; jerseyNumber: string | null; jerseySize: string | null; lowerSize: string | null; playerTag: string | null; categoryName: string | null;
    basePrice: number;
    soldPrice: number | null; retainedPrice: number | null; status: string; isNonPlayingMember: boolean;
  };

  const enrich = (p: typeof playersTable.$inferSelect): EnrichedPlayer => ({
    id: p.id, serialNo: p.serialNo, name: p.name, role: p.role ?? null, city: p.city ?? null, age: p.age ?? null,
    mobileNumber: p.mobileNumber || null, email: p.email ?? null, jerseyNumber: p.jerseyNumber ?? null, jerseySize: p.jerseySize ?? null,
    lowerSize: p.lowerSize ?? null, playerTag: p.playerTag ?? null,
    categoryName: p.categoryId ? (catMap.get(p.categoryId)?.name ?? null) : null,
    basePrice: p.basePrice,
    soldPrice: p.soldPrice ?? null, retainedPrice: p.retainedPrice ?? null,
    status: p.status, isNonPlayingMember: p.isNonPlayingMember,
  });

  const retained = allPlayers.filter(p => p.status === "retained" && !p.isNonPlayingMember).map(enrich);
  const preSold = allPlayers.filter(p => p.status === "sold" && !p.isNonPlayingMember).map(enrich);
  const nonPlaying = allPlayers.filter(p => p.isNonPlayingMember).map(enrich);
  const allAcquired = [...retained, ...preSold];

  const retainedSpend = retained.reduce((s, p) => s + playerAcquisitionAmount(p), 0);
  const preSoldSpend = preSold.reduce((s, p) => s + playerAcquisitionAmount(p), 0);
  const remainingPurse = team.purse - retainedSpend - preSoldSpend;

  const totalAcquired = allAcquired.length;
  const { planningRows } = computeTeamReportPlanningRows(
    totalAcquired,
    tournament.minimumSquadSize,
    tournament.maximumSquadSize,
  );

  const optionalCols = [
    { key: "age", label: "Age" },
    { key: "city", label: "City" },
    { key: "mobileNumber", label: "Mobile" },
    { key: "email", label: "Email" },
    { key: "categoryName", label: "Category" },
    { key: "role", label: "Role" },
    { key: "jerseyNumber", label: "Jersey No." },
    { key: "jerseySize", label: "Jersey Size" },
    { key: "lowerSize", label: "Lower Size" },
    { key: "status", label: "Type" },
    { key: "remainingBalance", label: "Balance" },
  ].filter(c => selectedCols.includes(c.key));

  const fileName = `${team.name.replace(/[^a-zA-Z0-9]/g, "_")}_${isCompleted ? "Squad_Reconciliation" : "PreAuction"}_Report.pdf`;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

  const branding = await brandingService.resolvePdfWatermarkBranding();
  const brandLogoBuffer = branding.footerLogoBuffer;
  const ownerPhotoBuffer = team.ownerPhotoUrl ? await fetchImageBuffer(team.ownerPhotoUrl) : null;

  const doc = new PDFDocument({ size: "A4", layout: "portrait", margin: 28, bufferPages: true });
  doc.pipe(res);

  const W = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const LEFT = doc.page.margins.left;
  const TOP = doc.page.margins.top;

  const reportDocHeading = isCompleted ? "OFFICIAL SQUAD & PURSE RECONCILIATION" : "PRE-AUCTION TEAM REPORT";

  function drawPageHeader() {
    doc.save();
    doc.fillColor("#0a0a0a").rect(LEFT, TOP, W, 48).fill();
    doc.fillColor("#FBBF24").font("Helvetica-Bold").fontSize(15).text("BidWar", LEFT + 10, TOP + 8);
    doc.fillColor("#ffffff").font("Helvetica").fontSize(8).text(tournament.sport.toUpperCase() + " · " + tournament.name, LEFT + 10, TOP + 28);
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(10)
      .text(reportDocHeading, LEFT, TOP + 8, { width: W - 10, align: "right" });
    doc.fillColor("#94a3b8").font("Helvetica").fontSize(7)
      .text(new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }), LEFT, TOP + 28, { width: W - 10, align: "right" });
    doc.restore();
    doc.y = TOP + 56;
  }

  function ensureRoom(needed: number) {
    if (doc.y + needed > doc.page.height - doc.page.margins.bottom - 24) {
      doc.addPage();
      drawPageHeader();
    }
  }

  drawPageHeader();

  const hdrY = doc.y;
  const thirdW = W / 3;

  // Left column — team + owner
  doc.save();
  doc.fillColor("#0f172a").roundedRect(LEFT, hdrY, thirdW - 6, 80, 4).fill();
  doc.fillColor("#FBBF24").font("Helvetica-Bold").fontSize(13).text(team.name, LEFT + 10, hdrY + 10, { width: thirdW - 20 });
  const ownerTextX = ownerPhotoBuffer ? LEFT + 42 : LEFT + 10;
  if (ownerPhotoBuffer) {
    doc.image(ownerPhotoBuffer, LEFT + 10, hdrY + 36, { width: 28, height: 28 });
  }
  doc.fillColor("#e2e8f0").font("Helvetica-Bold").fontSize(9).text(team.ownerName, ownerTextX, hdrY + 38, { width: thirdW - (ownerTextX - LEFT) - 10 });
  if (team.ownerMobile) {
    doc.fillColor("#94a3b8").font("Helvetica").fontSize(8).text(team.ownerMobile, ownerTextX, hdrY + 52, { width: thirdW - (ownerTextX - LEFT) - 10 });
  }
  doc.restore();

  // Center column — purse summary
  const cX = LEFT + thirdW;
  doc.save();
  doc.fillColor("#0f172a").roundedRect(cX, hdrY, thirdW - 6, 80, 4).fill();
  doc.fillColor("#94a3b8").font("Helvetica").fontSize(7).text("PURSE SUMMARY", cX + 10, hdrY + 8);

  const summaryItems = [
    { label: "Total Purse", value: fmtShort(team.purse, unit, true) },
    { label: "Retained Spend", value: fmtShort(retainedSpend, unit, true) },
    { label: isCompleted ? "Auction Spend" : "Pre-Sold Spend", value: fmtShort(preSoldSpend, unit, true) },
    { label: isCompleted ? "Unspent Purse" : "Remaining Purse", value: fmtShort(remainingPurse, unit, true) },
  ];
  summaryItems.forEach((item, i) => {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const ix = cX + 10 + col * ((thirdW - 20) / 2);
    const iy = hdrY + 22 + row * 24;
    doc.fillColor("#64748b").font("Helvetica").fontSize(7).text(item.label, ix, iy, { width: (thirdW - 24) / 2 });
    doc.fillColor(i === 3 ? "#FBBF24" : "#e2e8f0").font("Helvetica-Bold").fontSize(9).text(item.value, ix, iy + 9, { width: (thirdW - 24) / 2 });
  });
  doc.restore();

  // Right column — non-playing members (only when present)
  if (nonPlaying.length > 0) {
    const rX = LEFT + thirdW * 2;
    doc.save();
    doc.fillColor("#0f172a").roundedRect(rX, hdrY, thirdW - 2, 80, 4).fill();
    doc.fillColor("#94a3b8").font("Helvetica").fontSize(7).text("NON-PLAYING MEMBERS", rX + 10, hdrY + 8);
    nonPlaying.slice(0, 5).forEach((m, i) => {
      doc.fillColor("#e2e8f0").font("Helvetica").fontSize(8).text(
        `${m.name}${m.role ? ` (${m.role})` : ""}`, rX + 10, hdrY + 24 + i * 11, { width: thirdW - 20, ellipsis: true, lineBreak: false }
      );
    });
    if (nonPlaying.length > 5) {
      doc.fillColor("#64748b").font("Helvetica").fontSize(7).text(`+${nonPlaying.length - 5} more`, rX + 10, hdrY + 24 + 5 * 11);
    }
    doc.restore();
  }

  doc.y = hdrY + 88;

  // ── Player table ────────────────────────────────────────────────────────────

  type ColDef = { label: string; width: number; get: (p: EnrichedPlayer, balance: number) => string };

  const mandatoryCols: ColDef[] = [
    { label: "Serial #", width: 0.4, get: (p) => String(p.serialNo) },
    { label: "Player Name", width: 2.2, get: (p) => p.name },
    { label: `Amount`, width: 1.0, get: (p) => fmtShort(playerAcquisitionAmount(p), unit, true) },
  ];

  const colMap: Record<string, ColDef> = {
    age: { label: "Age", width: 0.5, get: (p) => p.age ? String(p.age) : "-" },
    city: { label: "City", width: 0.9, get: (p) => p.city || "-" },
    mobileNumber: { label: "Mobile", width: 1.1, get: (p) => p.mobileNumber || "-" },
    email: { label: "Email", width: 1.4, get: (p) => p.email || "-" },
    categoryName: { label: "Category", width: 0.9, get: (p) => p.categoryName || "-" },
    role: { label: "Role", width: 0.9, get: (p) => p.role?.replace(/_/g, " ") || "-" },
    jerseyNumber: { label: "Jersey", width: 0.55, get: (p) => p.jerseyNumber || "-" },
    jerseySize: { label: "Size", width: 1.45, get: (p) => p.jerseySize ? jerseySizeLabel(p.jerseySize) : "-" },
    lowerSize: { label: "Lower", width: 0.7, get: (p) => p.lowerSize ? (lowerSizeLabel(p.lowerSize) || p.lowerSize) : "-" },
    status: { label: "Type", width: 0.7, get: (p) => p.status === "retained" ? "Retained" : (isCompleted ? "Acquired" : "Pre-Sold") },
    remainingBalance: { label: "Balance", width: 0.95, get: (_p, balance) => fmtShort(balance, unit, true) },
  };

  const activeCols = [
    mandatoryCols[0],
    mandatoryCols[1],
    ...optionalCols.filter(c => c.key !== "remainingBalance").map(c => colMap[c.key]).filter(Boolean),
    mandatoryCols[2],
    ...(selectedCols.includes("remainingBalance") ? [colMap.remainingBalance] : []),
  ];

  const totalW = activeCols.reduce((s, c) => s + c.width, 0);
  const colWidths = activeCols.map(c => (c.width / totalW) * W);

  function drawTableHeader() {
    ensureRoom(20);
    const hY = doc.y;
    doc.fillColor("#1e293b").rect(LEFT, hY, W, 16).fill();
    let x = LEFT + 4;
    doc.fillColor("#FBBF24").font("Helvetica-Bold").fontSize(7.5);
    activeCols.forEach((c, i) => {
      doc.text(c.label.toUpperCase(), x, hY + 4, { width: colWidths[i] - 6, lineBreak: false, ellipsis: true });
      x += colWidths[i];
    });
    doc.y = hY + 16;
  }

  function drawSectionHeading(label: string) {
    ensureRoom(22);
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9).text(label, LEFT, doc.y, { width: W });
    doc.moveDown(0.3);
  }

  let balance = team.purse;
  let rowIdx = 0;

  function drawPlayerRow(p: EnrichedPlayer) {
    const price = playerAcquisitionAmount(p);
    balance -= price;
    ensureRoom(15);
    const rY = doc.y;
    if (rowIdx % 2 === 0) doc.fillColor("#f8fafc").rect(LEFT, rY, W, 14).fill();
    let x = LEFT + 4;
    doc.fillColor("#0f172a").font("Helvetica").fontSize(7.5);
    activeCols.forEach((c, i) => {
      const text = c.get(p, balance);
      doc.text(text, x, rY + 3, { width: colWidths[i] - 6, lineBreak: false, ellipsis: true });
      x += colWidths[i];
    });
    doc.y = rY + 14;
    rowIdx++;
  }

  // Retained players
  if (retained.length > 0) {
    drawSectionHeading(`Retained Players (${retained.length})`);
    drawTableHeader();
    retained.forEach((p) => drawPlayerRow(p));
    doc.moveDown(0.5);
  }

  // Pre-sold / acquired players
  if (preSold.length > 0) {
    drawSectionHeading(`${isCompleted ? "Auction Acquisitions" : "Pre-Sold Players"} (${preSold.length})`);
    drawTableHeader();
    preSold.forEach((p) => drawPlayerRow(p));
    doc.moveDown(0.5);
  }

  if (retained.length === 0 && preSold.length === 0) {
    ensureRoom(30);
    doc.fillColor("#94a3b8").font("Helvetica-Oblique").fontSize(9).text("No players assigned to this team yet.", LEFT, doc.y);
    doc.moveDown(0.5);
  }

  // ── Auction planning table (only when planning rows remain) ──────────────

  if (planningRows > 0) {
    ensureRoom(32);
    doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9).text(`Auction Working Sheet — ${planningRows} Slots Remaining`, LEFT, doc.y);
    doc.moveDown(0.3);

    const planCols = [
      { label: "S.No", w: 0.4 },
      { label: "Player Name", w: 2.0 },
      { label: "Category", w: 0.9 },
      { label: "Amount", w: 0.9 },
      { label: "Balance", w: 0.9 },
    ];
    const planTotal = planCols.reduce((s, c) => s + c.w, 0);
    const planWidths = planCols.map(c => (c.w / planTotal) * W);

    ensureRoom(18);
    const phY = doc.y;
    doc.fillColor("#1e293b").rect(LEFT, phY, W, 15).fill();
    let px = LEFT + 4;
    doc.fillColor("#FBBF24").font("Helvetica-Bold").fontSize(7.5);
    planCols.forEach((c, i) => {
      doc.text(c.label.toUpperCase(), px, phY + 4, { width: planWidths[i] - 6, lineBreak: false });
      px += planWidths[i];
    });
    doc.y = phY + 15;

    for (let i = 0; i < planningRows; i++) {
      ensureRoom(14);
      const rY = doc.y;
      if (i % 2 === 0) doc.fillColor("#f8fafc").rect(LEFT, rY, W, 13).fill();
      doc.fillColor("#94a3b8").font("Helvetica").fontSize(7.5).text(String(totalAcquired + i + 1), LEFT + 4, rY + 3, { width: planWidths[0] - 6, lineBreak: false });
      doc.fillColor("#cbd5e1").font("Helvetica").fontSize(7).text("___________________________", LEFT + 4 + planWidths[0], rY + 5, { width: planWidths[1] - 6, lineBreak: false });
      doc.y = rY + 13;
    }
  }

  // ── Footer + watermark ──────────────────────────────────────────────────────

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const pw = doc.page.width;
    const ph = doc.page.height;

    if (!isLicensed) {
      doc.save();
      doc.rotate(-30, { origin: [pw / 2, ph / 2] });
      doc.fillColor("#000000", 0.06).font("Helvetica-Bold").fontSize(90)
        .text("UNLICENSED COPY", 0, ph / 2 - 50, { width: pw, align: "center" });
      doc.restore();
    }

    drawPdfPageWatermark(doc, branding);

    doc.save();
    doc.fillColor("#0a0a0a").rect(LEFT, ph - doc.page.margins.bottom + 4, W, 18).fill();
    const footerY = ph - doc.page.margins.bottom + 9;
    if (branding.showBrandingPdf) {
      const brandTextX = brandLogoBuffer ? LEFT + 22 : LEFT + 6;
      if (brandLogoBuffer) {
        doc.image(brandLogoBuffer, LEFT + 6, footerY - 2, { width: 12, height: 12 });
      }
      doc.fillColor("#FBBF24").font("Helvetica-Bold").fontSize(7)
        .text(branding.poweredByText, brandTextX, footerY);
    }
    doc.fillColor("#94a3b8").font("Helvetica").fontSize(6.5)
      .text(`Page ${i + 1} of ${range.count}  ·  ${team.name} ${isCompleted ? "Squad Reconciliation" : "Pre-Auction"} Report  ·  Confidential`, LEFT, ph - doc.page.margins.bottom + 9, { width: W - 6, align: "right" });
    doc.restore();
  }

  doc.end();
});

export default router;
