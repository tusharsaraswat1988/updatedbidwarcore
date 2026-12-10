import { memo, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { LedTeam, LedView } from "@/lib/led-view/types";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import { cldUrl } from "@/lib/cloudinary";
import { IplTopRail } from "./IplTopRail";
import { IplSponsorChyron } from "./IplSponsorChyron";
import { IplHybridFrame } from "./IplStageFrame";
import { IplOrangeWave } from "./IplOrangeWave";

const PAGE_SIZE = 8;
const PAGE_INTERVAL_MS = 10000;

/**
 * IPL TEAM PURSE / AUCTION SUMMARY SCREEN
 * Dedicated broadcast table showing every participating franchise's
 * crest, full name, max bid, players bought, total spent, and remaining purse.
 * Fixed 8-row grid geometry ensures Page 1 and Page 2 share identical row height & alignment.
 */
export const IplTeamPurseScreen = memo(function IplTeamPurseScreen({ view }: { view: LedView }) {
  const { state, tournament } = view;
  const teams = state.teams ?? [];
  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);

  const totalPages = Math.max(1, Math.ceil(teams.length / PAGE_SIZE));
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    if (totalPages <= 1) {
      setPageIndex(0);
      return;
    }
    const id = setInterval(() => setPageIndex((p) => (p + 1) % totalPages), PAGE_INTERVAL_MS);
    return () => clearInterval(id);
  }, [totalPages]);

  const currentPage = pageIndex % totalPages;
  const visibleTeams = teams.slice(
    currentPage * PAGE_SIZE,
    currentPage * PAGE_SIZE + PAGE_SIZE,
  );

  return (
    <div className="relative z-30 grid h-full w-full grid-rows-[6.2cqh_1fr_minmax(46px,5.4cqh)] pointer-events-none">
      <IplTopRail view={view} />

      <main className="flex items-center justify-center px-[3.2cqw] py-[2cqh] min-h-0 overflow-hidden">
        <IplHybridFrame className="h-full w-full max-w-[1720px]">
          <div className="relative flex h-full w-full flex-col min-h-0 overflow-hidden">
            <IplOrangeWave
              variant="outcome-sweep"
              className="absolute right-0 bottom-0 h-[26%] w-[62%] opacity-40 z-0"
            />

            {/* Clean High-Contrast Heading Bar with Approved Header Wave */}
            <div className="relative z-[1] flex items-center px-[2cqw] py-[1.45cqh] bg-[#0B1648]/88 border-b border-blue-400/35 shrink-0 overflow-hidden">
              <IplOrangeWave
                variant="header-ribbon"
                className="absolute left-0 bottom-0 h-[0.75cqh] w-[42%] opacity-90 z-0"
              />
              <div
                role="heading"
                aria-level={1}
                className="relative z-[1] led-player text-[clamp(1.6rem,2.5cqw,3rem)] font-extrabold uppercase tracking-[0.04em] !text-[#F8FAFC] leading-none"
                style={{ color: "#F8FAFC" }}
              >
                Franchise Purse Summary
              </div>
            </div>

            {/* Table Column Header Row */}
            <div className="relative z-[1] grid grid-cols-[minmax(0,2.5fr)_1.15fr_0.85fr_1.15fr_1.35fr] items-center gap-[1cqw] px-[2cqw] py-[1cqh] bg-[#13256B]/85 border-b-2 border-blue-400/45 font-['Space_Grotesk'] text-[clamp(0.72rem,0.92cqw,1.08rem)] font-extrabold uppercase tracking-[0.1em] text-slate-100 shrink-0">
              <span>Team Name</span>
              <span className="text-right">Max Bid</span>
              <span className="text-center">Players</span>
              <span className="text-right">Spent</span>
              <span className="text-right text-[#A3E635]">Remaining</span>
            </div>

            {/* Dynamic Fixed-Height Row Body: 8 rows fill table; <=7 rows keep fixed height & center cleanly */}
            {teams.length === 0 ? (
              <div className="relative z-[1] flex-1 flex items-center justify-center led-label text-[clamp(1rem,1.3cqw,1.5rem)] text-slate-300">
                Awaiting Franchise Data
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={`purse-page-${currentPage}-${visibleTeams.length}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className={`relative z-[1] flex-1 min-h-0 flex flex-col ${
                    visibleTeams.length >= PAGE_SIZE ? "justify-between" : "justify-center"
                  }`}
                >
                  {visibleTeams.map((team: LedTeam, idx: number) => {
                    const isExhausted = team.purse <= 0;
                    const isLow =
                      !isExhausted && team.totalPurse > 0 && team.purse / team.totalPurse < 0.05;
                    const playersText =
                      team.squadCap > 0
                        ? `${team.playersBought} / ${team.squadCap}`
                        : `${team.playersBought}`;
                    const rowBg =
                      idx % 2 === 0 ? "rgba(11, 20, 66, 0.56)" : "rgba(6, 11, 36, 0.52)";

                    return (
                      <div
                        key={team.id}
                        className="h-[12.5%] shrink-0 grid grid-cols-[minmax(0,2.5fr)_1.15fr_0.85fr_1.15fr_1.35fr] items-center gap-[1cqw] px-[2cqw] border-b border-white/10"
                        style={{
                          borderLeft: `4px solid ${team.color}`,
                          backgroundColor: rowBg,
                        }}
                      >
                        {/* Crest + Full Franchise Name */}
                        <div className="flex items-center gap-[0.9cqw] min-w-0">
                          {team.logoUrl ? (
                            <img
                              src={cldUrl(team.logoUrl, "teamLogo")}
                              alt={team.name}
                              className="h-[4.2cqh] w-[4.2cqh] rounded-md bg-white p-[0.25cqh] object-contain shrink-0 border border-white/30"
                            />
                          ) : (
                            <div
                              className="h-[4.2cqh] w-[4.2cqh] rounded-md flex items-center justify-center font-extrabold text-[clamp(0.85rem,1.15cqw,1.35rem)] text-[#060B24] shrink-0"
                              style={{ backgroundColor: team.color }}
                            >
                              {team.short}
                            </div>
                          )}
                          <span className="led-team text-[clamp(1.05rem,1.55cqw,1.85rem)] font-extrabold uppercase tracking-[0.02em] text-[#F8FAFC] truncate">
                            {team.name}
                          </span>
                        </div>

                        {/* Max Bid — crisp high-contrast silver-white */}
                        <span
                          className={`font-['Barlow_Condensed'] text-[clamp(1.1rem,1.6cqw,1.9rem)] font-bold text-right tabular-nums whitespace-nowrap ${
                            team.maxBidAllowed <= 0 ? "text-slate-400" : "text-[#E2E8F0]"
                          }`}
                        >
                          {formatAuctionAmount(team.maxBidAllowed, auctionUnit)}
                        </span>

                        {/* Players Bought */}
                        <span className="font-['Barlow_Condensed'] text-[clamp(1.1rem,1.6cqw,1.9rem)] font-bold text-[#F8FAFC] text-center tabular-nums whitespace-nowrap">
                          {playersText}
                        </span>

                        {/* Total Spent */}
                        <span className="font-['Barlow_Condensed'] text-[clamp(1.1rem,1.6cqw,1.9rem)] font-bold text-[#CBD5E1] text-right tabular-nums whitespace-nowrap">
                          {formatAuctionAmount(team.purseUsed, auctionUnit)}
                        </span>

                        {/* Remaining Purse */}
                        <div className="flex items-center justify-end gap-[0.6cqw] min-w-0">
                          {isExhausted && (
                            <span className="px-[0.45cqw] py-[0.15cqh] bg-red-500/20 border border-red-400/60 font-['Space_Grotesk'] text-[clamp(0.58rem,0.72cqw,0.85rem)] font-extrabold uppercase text-red-300 shrink-0">
                              Exhausted
                            </span>
                          )}
                          <span
                            className="font-['Barlow_Condensed'] text-[clamp(1.25rem,1.85cqw,2.2rem)] font-extrabold tabular-nums whitespace-nowrap leading-none"
                            style={{
                              color: isExhausted
                                ? "#FCA5A5"
                                : isLow
                                  ? "#FBBF24"
                                  : "var(--accent)",
                            }}
                          >
                            {formatAuctionAmount(team.purse, auctionUnit)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </IplHybridFrame>
      </main>

      <IplSponsorChyron view={view} />
    </div>
  );
});
