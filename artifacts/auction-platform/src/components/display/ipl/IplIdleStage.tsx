import { memo, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import {
  formatAuctionAmount,
  normalizeAuctionUnit,
  type AuctionUnit,
} from "@workspace/api-base/auction-unit";
import { cldUrl } from "@/lib/cloudinary";
import type { LedTeam, LiveSponsorDTO, LiveSponsorTier } from "@/lib/led-view/types";
import type { AuctionSpotlightSnapshot } from "../v1/SponsorSpotlight";
import { formatLedDateDDMMYYYY } from "@/lib/led-view/format-led-date";
import { IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";

const TIER_ORDER: Record<LiveSponsorTier, number> = {
  title: 0,
  co_sponsor: 1,
  normal: 2,
};

export const FRANCHISE_PAGE_SIZE = 8;
const FRANCHISE_PAGE_MS = 8000;
export const FRANCHISE_TABLE_GRID_COLS =
  "grid-cols-[minmax(0,3.15fr)_0.62fr_0.95fr_0.95fr_1.05fr]";

export type IdleStageMetrics = {
  isMidAuction: boolean;
  isLive: boolean;
  hasPoolActivity: boolean;
  hasPurseActivity: boolean;
  statusLabel: string;
  poolKpiValue: string;
  poolKpiLabel: string;
  purseKpiValue: string;
  purseKpiLabel: string;
};

/**
 * Derive consistent KPI and status labels for IplIdleStage so pre-auction retentions,
 * partial-loading snapshots, and mid-auction standings stay aligned with IplTopRail
 * and the Franchise Summary table.
 */
export function resolveIdleStageMetrics(
  snapshot: AuctionSpotlightSnapshot | undefined,
  teams: readonly LedTeam[],
  auctionUnit: AuctionUnit,
): IdleStageMetrics {
  const soldPlayers = snapshot?.soldPlayers ?? 0;
  const retainedPlayers = snapshot?.retainedPlayers ?? 0;
  const isMidAuction = soldPlayers > 0;
  const isLive = snapshot?.auctionStatus === "active";

  const totalPlayers = snapshot?.totalPlayers ?? 0;
  const remainingPlayers = snapshot?.remainingPlayers ?? totalPlayers;

  const totalPursePool =
    snapshot?.totalPursePool ??
    (teams.length > 0
      ? teams.reduce((sum, t) => sum + (t.totalPurse > 0 ? t.totalPurse : Math.max(0, t.purse)), 0)
      : null);
  const remainingPursePool =
    snapshot?.remainingPursePool ??
    teams.reduce((sum, t) => sum + Math.max(0, t.purse), 0);

  const hasTeamActivity = teams.some((t) => t.playersBought > 0 || t.purseUsed > 0);
  const hasPoolActivity =
    isMidAuction ||
    retainedPlayers > 0 ||
    (totalPlayers > 0 && remainingPlayers < totalPlayers);
  const hasPurseActivity =
    isMidAuction ||
    retainedPlayers > 0 ||
    hasTeamActivity ||
    (totalPursePool != null && totalPursePool > 0 && remainingPursePool < totalPursePool);

  const statusLabel = isMidAuction
    ? "Live Auction · Franchise Standings"
    : isLive
      ? "Player Auction · Live Arena"
      : "Player Auction · On Deck";

  const poolKpiValue = hasPoolActivity
    ? `${remainingPlayers} / ${totalPlayers}`
    : `${snapshot?.totalPlayers ?? "—"}`;
  const poolKpiLabel = hasPoolActivity ? "Remaining / Pool" : "Player Pool";

  const purseKpiValue = hasPurseActivity
    ? formatAuctionAmount(remainingPursePool, auctionUnit)
    : totalPursePool != null
      ? formatAuctionAmount(totalPursePool, auctionUnit)
      : "—";
  const purseKpiLabel = hasPurseActivity ? "Purse Remaining" : "Total Purse";

  return {
    isMidAuction,
    isLive,
    hasPoolActivity,
    hasPurseActivity,
    statusLabel,
    poolKpiValue,
    poolKpiLabel,
    purseKpiValue,
    purseKpiLabel,
  };
}

function sortSponsors(sponsors: LiveSponsorDTO[]): LiveSponsorDTO[] {
  return [...sponsors].sort(
    (a, b) => TIER_ORDER[a.tier ?? "normal"] - TIER_ORDER[b.tier ?? "normal"],
  );
}

function topSponsorBadge(sponsor: LiveSponsorDTO): string {
  if (sponsor.tier === "title") return "★ Title Sponsor";
  if (sponsor.tier === "co_sponsor") return "◆ Co-Sponsor";
  return sponsor.type?.trim() || "Official Partner";
}

/**
 * IPL IDLE STAGE — Broadcast Studio Arena Showcase & Mid-Auction Summary.
 * - Tournament name stays exclusively in IplTopRail (no duplicate title here).
 * - Left (56%): Status + DD-MM-YYYY date + KPIs + Broadcast Franchise Summary Table + Fan QR.
 * - Right (44%): Partner Spotlight Podium (tier/role badge only, no carousel position numbers).
 */
export const IplIdleStage = memo(function IplIdleStage({
  tournamentName,
  sponsors,
  teams: propTeams,
  snapshot,
}: {
  tournamentName: string;
  tournamentLogoUrl?: string | null;
  sponsors: LiveSponsorDTO[];
  teams?: LedTeam[];
  snapshot?: AuctionSpotlightSnapshot;
}) {
  const orderedSponsors = useMemo(() => sortSponsors(sponsors), [sponsors]);
  const [slideIdx, setSlideIdx] = useState(0);
  const [franchisePage, setFranchisePage] = useState(0);
  const [sponsorImgFailed, setSponsorImgFailed] = useState(false);

  const activeSponsor = orderedSponsors[slideIdx % Math.max(1, orderedSponsors.length)] ?? null;
  const teams = propTeams ?? [];
  const totalPages = Math.max(1, Math.ceil(teams.length / FRANCHISE_PAGE_SIZE));

  useEffect(() => {
    setSponsorImgFailed(false);
  }, [activeSponsor?.logoUrl, slideIdx]);

  useEffect(() => {
    if (orderedSponsors.length <= 1) return;
    const ms = activeSponsor?.tier === "title" ? 5600 : 4800;
    const id = setTimeout(() => setSlideIdx((i) => (i + 1) % orderedSponsors.length), ms);
    return () => clearTimeout(id);
  }, [orderedSponsors.length, slideIdx, activeSponsor?.tier]);

  useEffect(() => {
    if (totalPages <= 1) {
      setFranchisePage(0);
      return;
    }
    const id = setInterval(() => setFranchisePage((p) => (p + 1) % totalPages), FRANCHISE_PAGE_MS);
    return () => clearInterval(id);
  }, [totalPages]);

  const auctionUnit = normalizeAuctionUnit(snapshot?.auctionUnit);
  const metrics = resolveIdleStageMetrics(snapshot, teams, auctionUnit);

  const formattedDate = formatLedDateDDMMYYYY(snapshot?.date);
  const metaLine = [snapshot?.venue, formattedDate].filter(Boolean).join(" • ");
  const fanUrl = snapshot?.auctionCode ? `https://fan.bidwar.in/${snapshot.auctionCode}` : null;

  const pageIdx = franchisePage % totalPages;
  const visibleTeams = teams.slice(
    pageIdx * FRANCHISE_PAGE_SIZE,
    pageIdx * FRANCHISE_PAGE_SIZE + FRANCHISE_PAGE_SIZE,
  );
  const rowHeightClass =
    totalPages > 1
      ? "h-[12.5%] shrink-0"
      : teams.length <= 4
        ? "h-[20%] shrink-0"
        : "flex-1";

  return (
    <div className="relative grid h-full w-full grid-cols-[56%_1fr] gap-[1.6cqw] px-[2.2cqw] py-[2cqh] min-h-0">
      {/* Left: Auction Status + KPIs + Franchise Summary Table + Fan QR */}
      <IplHybridFrame className="h-full w-full">
        <div className="flex h-full w-full flex-col justify-between gap-[1.2cqh] px-[1.6cqw] py-[1.6cqh]">
          {/* Status Kicker + Venue/Date + 3 KPI Tiles */}
          <div className="flex flex-col gap-[1cqh] shrink-0">
            <div className="flex items-center justify-between gap-3">
              <span
                className="px-[1.05cqw] py-[0.45cqh] font-['Space_Grotesk'] text-[clamp(1rem,1.25cqw,1.45rem)] font-black uppercase tracking-[0.08em] shrink-0"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-on)",
                  clipPath: IPL_CHAMFER_SM_CLIP,
                }}
              >
                {metrics.statusLabel}
              </span>

              {metaLine && (
                <span className="led-caption text-[clamp(1rem,1.18cqw,1.38rem)] font-bold text-slate-100 truncate">
                  {metaLine}
                </span>
              )}
            </div>

            <div className="grid grid-cols-[0.95fr_0.75fr_1.5fr] gap-[0.8cqw]">
              <div
                className="px-[0.95cqw] py-[0.85cqh] bg-[#060B24]/88 border-t-2"
                style={{ borderTopColor: "var(--accent)", clipPath: IPL_CHAMFER_SM_CLIP }}
              >
                <div className="led-value font-['Barlow_Condensed'] text-[clamp(1.75rem,2.6cqw,3.1rem)] font-black text-[#F8FAFC] tabular-nums whitespace-nowrap leading-none">
                  {metrics.poolKpiValue}
                </div>
                <div className="led-caption text-[clamp(0.95rem,1.08cqw,1.25rem)] font-extrabold text-slate-200 mt-[0.3cqh]">
                  {metrics.poolKpiLabel}
                </div>
              </div>

              <div
                className="px-[0.95cqw] py-[0.85cqh] bg-[#060B24]/88 border-t-2"
                style={{ borderTopColor: "var(--accent)", clipPath: IPL_CHAMFER_SM_CLIP }}
              >
                <div className="led-value font-['Barlow_Condensed'] text-[clamp(1.75rem,2.6cqw,3.1rem)] font-black text-[#F8FAFC] tabular-nums leading-none">
                  {snapshot?.teamCount ?? teams.length}
                </div>
                <div className="led-caption text-[clamp(0.95rem,1.08cqw,1.25rem)] font-extrabold text-slate-200 mt-[0.3cqh]">
                  Franchises
                </div>
              </div>

              <div
                className="px-[0.95cqw] py-[0.85cqh] bg-[#060B24]/88 border-t-2"
                style={{ borderTopColor: "var(--accent)", clipPath: IPL_CHAMFER_SM_CLIP }}
              >
                <div className="led-value font-['Barlow_Condensed'] text-[clamp(1.75rem,2.5cqw,3rem)] font-black text-[#F8FAFC] tabular-nums whitespace-nowrap leading-none">
                  {metrics.purseKpiValue}
                </div>
                <div className="led-caption text-[clamp(0.95rem,1.08cqw,1.25rem)] font-extrabold text-slate-200 mt-[0.3cqh]">
                  {metrics.purseKpiLabel}
                </div>
              </div>
            </div>
          </div>

          {/* Broadcast-Quality Franchise Summary Table */}
          <div className="flex-1 min-h-0 flex flex-col gap-[0.55cqh]">
            <div className="flex items-center justify-between">
              <span className="led-label text-[clamp(1.05rem,1.25cqw,1.45rem)] font-black uppercase tracking-[0.06em] text-slate-100">
                Franchise Summary
              </span>
              {totalPages > 1 && (
                <span className="font-mono text-[clamp(0.95rem,1.1cqw,1.28rem)] font-black text-[#A3E635]">
                  Page {pageIdx + 1} / {totalPages}
                </span>
              )}
            </div>

            <div className="flex-1 min-h-0 flex flex-col bg-[#060B24]/88 border border-slate-400/35 rounded-md overflow-hidden">
              {/* Header Row */}
              <div
                className={`grid ${FRANCHISE_TABLE_GRID_COLS} items-center gap-[0.45cqw] px-[0.85cqw] py-[0.7cqh] bg-[#13256B]/85 border-b border-blue-400/45 font-['Space_Grotesk'] text-[clamp(0.92rem,1.08cqw,1.25rem)] font-black uppercase tracking-[0.05em] text-slate-100 shrink-0`}
              >
                <span>Franchise</span>
                <span className="text-center">Bought</span>
                <span className="text-right">Spent</span>
                <span className="text-right">Max Bid</span>
                <span className="text-right text-[#A3E635]">Remaining</span>
              </div>

              {/* Team Rows */}
              <div className="flex-1 min-h-0 flex flex-col divide-y divide-white/10">
                {visibleTeams.map((t) => {
                  const boughtText =
                    t.squadCap > 0 ? `${t.playersBought}/${t.squadCap}` : `${t.playersBought}`;
                  return (
                    <div
                      key={t.id}
                      className={`${rowHeightClass} grid ${FRANCHISE_TABLE_GRID_COLS} items-center gap-[0.45cqw] px-[0.85cqw] py-[0.3cqh] min-h-0`}
                      style={{ borderLeft: `4px solid ${t.color}` }}
                    >
                      <div className="flex items-center gap-[0.5cqw] min-w-0">
                        {t.logoUrl ? (
                          <img
                            src={cldUrl(t.logoUrl, "teamLogo")}
                            alt={t.name}
                            className="h-[2.8cqh] w-[2.8cqh] rounded bg-white p-[0.18cqh] object-contain shrink-0"
                          />
                        ) : (
                          <div
                            className="h-[2.8cqh] w-[2.8cqh] rounded flex items-center justify-center font-extrabold text-[1.05cqh] text-[#060B24] shrink-0"
                            style={{ backgroundColor: t.color }}
                          >
                            {t.short}
                          </div>
                        )}
                        <span className="led-team text-[clamp(1.15rem,1.42cqw,1.7rem)] font-black text-[#F8FAFC] truncate leading-none">
                          {t.name}
                        </span>
                      </div>

                      <span className="font-['Barlow_Condensed'] text-[clamp(1.15rem,1.45cqw,1.72rem)] font-extrabold text-slate-100 text-center tabular-nums leading-none">
                        {boughtText}
                      </span>

                      <span className="font-['Barlow_Condensed'] text-[clamp(1.15rem,1.45cqw,1.72rem)] font-extrabold text-slate-100 text-right tabular-nums whitespace-nowrap leading-none">
                        {formatAuctionAmount(t.purseUsed, auctionUnit)}
                      </span>

                      <span className="font-['Barlow_Condensed'] text-[clamp(1.15rem,1.45cqw,1.72rem)] font-extrabold text-sky-300 text-right tabular-nums whitespace-nowrap leading-none">
                        {formatAuctionAmount(t.maxBidAllowed, auctionUnit)}
                      </span>

                      <span
                        className="font-['Barlow_Condensed'] text-[clamp(1.25rem,1.6cqw,1.9rem)] font-black text-right tabular-nums whitespace-nowrap leading-none"
                        style={{ color: "var(--accent)" }}
                      >
                        {formatAuctionAmount(t.purse, auctionUnit)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Fan & Squad Hub QR */}
          {fanUrl && (
            <div
              className="flex items-center gap-[1cqw] px-[1cqw] py-[0.8cqh] bg-[#060B24]/86 border border-blue-500/45 shrink-0"
              style={{ clipPath: IPL_CHAMFER_SM_CLIP }}
            >
              <div className="p-[0.35cqh] bg-white rounded-md shrink-0">
                <QRCodeSVG value={fanUrl} size={64} className="h-[5.6cqh] w-[5.6cqh]" />
              </div>
              <div className="min-w-0">
                <div className="led-team text-[clamp(1.15rem,1.42cqw,1.68rem)] font-black text-[#F8FAFC] leading-tight">
                  Live Fan &amp; Squad Hub
                </div>
                <div className="led-caption text-[clamp(0.95rem,1.08cqw,1.25rem)] font-bold text-slate-200 mt-[0.2cqh] truncate">
                  Scan for Live Bids &amp; Rosters · {fanUrl.replace("https://", "")}
                </div>
              </div>
            </div>
          )}
        </div>
      </IplHybridFrame>

      {/* Right: Partner Spotlight Podium (tier/role badge only — no carousel position numbers) */}
      <IplHybridFrame className="h-full w-full">
        <div className="relative flex h-full w-full flex-col items-center justify-center p-[2.4cqw] text-center overflow-hidden">
          <IplOrangeWave
            variant="outcome-sweep"
            className="absolute right-0 bottom-0 h-[34%] w-[85%] opacity-80"
          />
          {activeSponsor ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${activeSponsor.name}-${slideIdx}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.35 }}
                className="relative z-[1] flex flex-col items-center justify-center gap-[2cqh] w-full"
              >
                <div className="led-label text-[clamp(1.25rem,1.55cqw,1.85rem)] font-black uppercase tracking-[0.1em] text-[#A3E635]">
                  {topSponsorBadge(activeSponsor)}
                </div>

                <div className="flex items-center justify-center w-[84%] h-[34cqh] rounded-xl bg-white p-[2.2cqh] shadow-2xl border-2 border-slate-200/80">
                  {activeSponsor.logoUrl && !sponsorImgFailed ? (
                    <img
                      src={cldUrl(activeSponsor.logoUrl, "sponsorLogo") || activeSponsor.logoUrl}
                      alt={activeSponsor.name}
                      onError={() => setSponsorImgFailed(true)}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[clamp(2.4rem,4.5cqw,5.2rem)] font-black uppercase text-[#0B0A2B]">
                      {activeSponsor.name}
                    </span>
                  )}
                </div>

                <div>
                  <div className="led-player text-[clamp(2.2rem,3.3cqw,4rem)] font-black text-[#F8FAFC]">
                    {activeSponsor.name}
                  </div>
                  {(activeSponsor.tier === "title" || activeSponsor.tier === "co_sponsor") &&
                  activeSponsor.type ? (
                    <div className="led-caption text-[clamp(1.1rem,1.35cqw,1.55rem)] font-extrabold text-slate-200 mt-[0.45cqh]">
                      {activeSponsor.type}
                    </div>
                  ) : null}
                </div>
              </motion.div>
            </AnimatePresence>
          ) : (
            <div className="relative z-[1] flex flex-col items-center gap-[1.4cqh]">
              <div className="led-label text-[clamp(0.9rem,1.2cqw,1.4rem)] text-[#A3E635] tracking-[0.18em]">
                Official Broadcast Stage
              </div>
              <div className="led-player text-[clamp(2.2rem,3.6cqw,4.4rem)] font-extrabold text-[#F8FAFC]">
                {tournamentName}
              </div>
              <div className="led-caption text-[clamp(0.85rem,1.05cqw,1.2rem)] text-slate-300">
                Stage Ready · Powered by BidWar
              </div>
            </div>
          )}
        </div>
      </IplHybridFrame>
    </div>
  );
});
