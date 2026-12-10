import { memo, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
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

const FRANCHISE_PAGE_SIZE = 6;
const FRANCHISE_PAGE_MS = 8000;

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

  const activeSponsor = orderedSponsors[slideIdx % Math.max(1, orderedSponsors.length)] ?? null;
  const teams = propTeams ?? [];
  const totalPages = Math.max(1, Math.ceil(teams.length / FRANCHISE_PAGE_SIZE));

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
  const isMidAuction = (snapshot?.soldPlayers ?? 0) > 0;
  const isLive = snapshot?.auctionStatus === "active";

  const purseKpiValue = isMidAuction
    ? formatAuctionAmount(snapshot?.remainingPursePool ?? 0, auctionUnit)
    : snapshot?.totalPursePool != null
      ? formatAuctionAmount(snapshot.totalPursePool, auctionUnit)
      : "—";

  const poolKpiValue = isMidAuction
    ? `${snapshot?.remainingPlayers ?? 0} / ${snapshot?.totalPlayers ?? 0}`
    : `${snapshot?.totalPlayers ?? "—"}`;

  const formattedDate = formatLedDateDDMMYYYY(snapshot?.date);
  const metaLine = [snapshot?.venue, formattedDate].filter(Boolean).join(" • ");
  const fanUrl = snapshot?.auctionCode ? `https://fan.bidwar.in/${snapshot.auctionCode}` : null;

  const pageIdx = franchisePage % totalPages;
  const visibleTeams = teams.slice(
    pageIdx * FRANCHISE_PAGE_SIZE,
    pageIdx * FRANCHISE_PAGE_SIZE + FRANCHISE_PAGE_SIZE,
  );

  return (
    <div className="relative grid h-full w-full grid-cols-[56%_1fr] gap-[1.6cqw] px-[2.2cqw] py-[2cqh] min-h-0">
      {/* Left: Auction Status + KPIs + Franchise Summary Table + Fan QR */}
      <IplHybridFrame className="h-full w-full">
        <div className="flex h-full w-full flex-col justify-between gap-[1.2cqh] px-[1.6cqw] py-[1.6cqh]">
          {/* Status Kicker + Venue/Date + 3 KPI Tiles */}
          <div className="flex flex-col gap-[1cqh] shrink-0">
            <div className="flex items-center justify-between gap-3">
              <span
                className="px-[0.9cqw] py-[0.38cqh] font-['Space_Grotesk'] text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold uppercase tracking-[0.12em] shrink-0"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-on)",
                  clipPath: IPL_CHAMFER_SM_CLIP,
                }}
              >
                {isMidAuction
                  ? "Live Auction · Franchise Standings"
                  : isLive
                    ? "Player Auction · Live Arena"
                    : "Player Auction · On Deck"}
              </span>

              {metaLine && (
                <span className="led-caption text-[clamp(0.72rem,0.9cqw,1.05rem)] text-slate-200 truncate">
                  {metaLine}
                </span>
              )}
            </div>

            <div className="grid grid-cols-[0.9fr_0.8fr_1.5fr] gap-[0.8cqw]">
              <div
                className="px-[0.9cqw] py-[0.85cqh] bg-[#060B24]/82 border-t-2"
                style={{ borderTopColor: "var(--accent)", clipPath: IPL_CHAMFER_SM_CLIP }}
              >
                <div className="led-value font-['Barlow_Condensed'] text-[clamp(1.25rem,2cqw,2.35rem)] font-extrabold text-[#F8FAFC] tabular-nums whitespace-nowrap leading-none">
                  {poolKpiValue}
                </div>
                <div className="led-caption text-[clamp(0.62rem,0.78cqw,0.9rem)] text-slate-300/85 mt-[0.25cqh]">
                  {isMidAuction ? "Remaining / Pool" : "Player Pool"}
                </div>
              </div>

              <div
                className="px-[0.9cqw] py-[0.85cqh] bg-[#060B24]/82 border-t-2"
                style={{ borderTopColor: "var(--accent)", clipPath: IPL_CHAMFER_SM_CLIP }}
              >
                <div className="led-value font-['Barlow_Condensed'] text-[clamp(1.25rem,2cqw,2.35rem)] font-extrabold text-[#F8FAFC] tabular-nums leading-none">
                  {snapshot?.teamCount ?? teams.length}
                </div>
                <div className="led-caption text-[clamp(0.62rem,0.78cqw,0.9rem)] text-slate-300/85 mt-[0.25cqh]">
                  Franchises
                </div>
              </div>

              <div
                className="px-[0.9cqw] py-[0.85cqh] bg-[#060B24]/82 border-t-2"
                style={{ borderTopColor: "var(--accent)", clipPath: IPL_CHAMFER_SM_CLIP }}
              >
                <div className="led-value font-['Barlow_Condensed'] text-[clamp(1.25rem,1.95cqw,2.3rem)] font-extrabold text-[#F8FAFC] tabular-nums whitespace-nowrap leading-none">
                  {purseKpiValue}
                </div>
                <div className="led-caption text-[clamp(0.62rem,0.78cqw,0.9rem)] text-slate-300/85 mt-[0.25cqh]">
                  {isMidAuction ? "Purse Remaining" : "Total Purse"}
                </div>
              </div>
            </div>
          </div>

          {/* Broadcast-Quality Franchise Summary Table */}
          <div className="flex-1 min-h-0 flex flex-col gap-[0.55cqh]">
            <div className="flex items-center justify-between">
              <span className="led-label text-[clamp(0.75rem,0.95cqw,1.1rem)] font-extrabold uppercase tracking-[0.1em] text-slate-200">
                Franchise Summary
              </span>
              {totalPages > 1 && (
                <span className="font-mono text-[clamp(0.68rem,0.84cqw,0.98rem)] font-bold text-[#A3E635]">
                  Page {pageIdx + 1} / {totalPages}
                </span>
              )}
            </div>

            <div className="flex-1 min-h-0 flex flex-col bg-[#060B24]/84 border border-slate-400/25 rounded-md overflow-hidden">
              {/* Header Row */}
              <div className="grid grid-cols-[minmax(0,2.2fr)_0.7fr_1.15fr_1.15fr_1.3fr] items-center gap-[0.6cqw] px-[0.9cqw] py-[0.65cqh] bg-[#13256B]/75 border-b border-blue-400/35 font-['Space_Grotesk'] text-[clamp(0.62rem,0.78cqw,0.9rem)] font-extrabold uppercase tracking-[0.08em] text-slate-200 shrink-0">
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
                      className="flex-1 grid grid-cols-[minmax(0,2.2fr)_0.7fr_1.15fr_1.15fr_1.3fr] items-center gap-[0.6cqw] px-[0.9cqw] py-[0.45cqh] min-h-0"
                      style={{ borderLeft: `4px solid ${t.color}` }}
                    >
                      <div className="flex items-center gap-[0.55cqw] min-w-0">
                        {t.logoUrl ? (
                          <img
                            src={cldUrl(t.logoUrl, "teamLogo")}
                            alt={t.name}
                            className="h-[3.2cqh] w-[3.2cqh] rounded bg-white p-[0.2cqh] object-contain shrink-0"
                          />
                        ) : (
                          <div
                            className="h-[3.2cqh] w-[3.2cqh] rounded flex items-center justify-center font-extrabold text-[1.15cqh] text-[#060B24] shrink-0"
                            style={{ backgroundColor: t.color }}
                          >
                            {t.short}
                          </div>
                        )}
                        <span className="led-team text-[clamp(0.88rem,1.15cqw,1.35rem)] font-extrabold text-[#F8FAFC] truncate">
                          {t.name}
                        </span>
                      </div>

                      <span className="font-['Barlow_Condensed'] text-[clamp(0.95rem,1.25cqw,1.45rem)] font-bold text-slate-200 text-center tabular-nums">
                        {boughtText}
                      </span>

                      <span className="font-['Barlow_Condensed'] text-[clamp(0.95rem,1.25cqw,1.45rem)] font-bold text-slate-200 text-right tabular-nums whitespace-nowrap">
                        {formatAuctionAmount(t.purseUsed, auctionUnit)}
                      </span>

                      <span className="font-['Barlow_Condensed'] text-[clamp(0.95rem,1.25cqw,1.45rem)] font-bold text-sky-300 text-right tabular-nums whitespace-nowrap">
                        {formatAuctionAmount(t.maxBidAllowed, auctionUnit)}
                      </span>

                      <span
                        className="font-['Barlow_Condensed'] text-[clamp(1.05rem,1.4cqw,1.65rem)] font-extrabold text-right tabular-nums whitespace-nowrap"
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
                <div className="led-team text-[clamp(0.9rem,1.15cqw,1.35rem)] font-extrabold text-[#F8FAFC]">
                  Live Fan &amp; Squad Hub
                </div>
                <div className="led-caption text-[clamp(0.65rem,0.82cqw,0.95rem)] text-slate-300 mt-[0.15cqh] truncate">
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
                <div className="led-label text-[clamp(0.9rem,1.2cqw,1.4rem)] font-extrabold uppercase tracking-[0.18em] text-[#A3E635]">
                  {topSponsorBadge(activeSponsor)}
                </div>

                <div className="flex items-center justify-center w-[76%] h-[30cqh] rounded-xl bg-white p-[2.4cqh] shadow-2xl border-2 border-slate-200/80">
                  {activeSponsor.logoUrl ? (
                    <img
                      src={activeSponsor.logoUrl}
                      alt={activeSponsor.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[clamp(2rem,4cqw,4.8rem)] font-extrabold uppercase text-[#0B0A2B]">
                      {activeSponsor.name}
                    </span>
                  )}
                </div>

                <div>
                  <div className="led-player text-[clamp(1.6rem,2.6cqw,3.2rem)] font-extrabold text-[#F8FAFC]">
                    {activeSponsor.name}
                  </div>
                  {(activeSponsor.tier === "title" || activeSponsor.tier === "co_sponsor") &&
                  activeSponsor.type ? (
                    <div className="led-caption text-[clamp(0.8rem,1cqw,1.15rem)] text-slate-300 mt-[0.4cqh]">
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
