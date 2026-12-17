import { memo, useEffect, useMemo, useState } from "react";
import type { LedTeam, LedView } from "@/lib/led-view/types";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import { IPL_CHAMFER_SM_CLIP, IplHybridFrame } from "./IplStageFrame";

const ROTATION_INTERVAL_MS = 12000;
const PAGE_SIZE = 8;

/**
 * IPL FRANCHISE PURSE MATRIX — Dark Indigo 2x4 grid spanning the right Command Stage.
 * When teams.length > 8, pins activeTeamId at slot 0 and rotates remaining teams every 12s.
 */
export const IplFranchisePurseMatrix = memo(function IplFranchisePurseMatrix({
  view,
}: {
  view: LedView;
}) {
  const { state, leadingTeam, hasTeamBid, tournament } = view;
  const teams = state.teams ?? [];
  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);
  const activeTeamId = hasTeamBid && leadingTeam ? String(leadingTeam.id) : null;

  const isLargeRoster = teams.length > PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(teams.length / PAGE_SIZE));
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    if (!isLargeRoster) {
      setPageIndex(0);
      return;
    }
    const interval = setInterval(() => {
      setPageIndex((prev) => (prev + 1) % totalPages);
    }, ROTATION_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isLargeRoster, totalPages]);

  const visibleTeams = useMemo(() => {
    if (!isLargeRoster) return teams;
    if (activeTeamId) {
      const leader = teams.find((t) => String(t.id) === activeTeamId);
      const others = teams.filter((t) => String(t.id) !== activeTeamId);
      const perPage = PAGE_SIZE - 1;
      const start = (pageIndex * perPage) % Math.max(1, others.length);
      const slice = others.slice(start, start + perPage);
      return leader ? [leader, ...slice] : slice;
    }
    const start = (pageIndex * PAGE_SIZE) % teams.length;
    return teams.slice(start, start + PAGE_SIZE);
  }, [teams, isLargeRoster, activeTeamId, pageIndex]);

  return (
    <IplHybridFrame className="h-full w-full">
      <div className="flex h-full w-full flex-col gap-[0.7cqh] px-[1.2cqw] py-[1cqh]">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className="led-label text-[clamp(1rem,1.3cqw,1.55rem)] font-black uppercase tracking-[0.06em] text-slate-100">
            Franchise Purse &amp; Max Bid ({teams.length} Teams)
          </span>
          {isLargeRoster && (
            <span
              className="font-mono text-[clamp(0.95rem,1.15cqw,1.35rem)] font-black uppercase tracking-wide"
              style={{ color: "var(--accent)" }}
            >
              {activeTeamId ? "Leader Pinned · " : ""}Page {(pageIndex % totalPages) + 1} /{" "}
              {totalPages}
            </span>
          )}
        </div>

        {teams.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-slate-300 led-label text-[clamp(1.1rem,1.35cqw,1.6rem)] font-black">
            Awaiting Teams Data
          </div>
        ) : (
          <div
            className={`grid flex-1 min-h-0 grid-cols-4 gap-[0.65cqw] ${
              visibleTeams.length <= 4 ? "grid-rows-1 content-start" : "grid-rows-2"
            }`}
          >
            {visibleTeams.map((team: LedTeam) => {
              const isLeader = activeTeamId === String(team.id);
              const purseLabel = formatAuctionAmount(team.purse, auctionUnit);
              const maxBidLabel = formatAuctionAmount(team.maxBidAllowed, auctionUnit);
              const squadText =
                team.squadCap > 0 ? `${team.playersBought}/${team.squadCap}` : `${team.playersBought}`;

              return (
                <div
                  key={team.id}
                  className={`flex flex-col justify-between px-[0.75cqw] py-[0.6cqh] border min-w-0 transition-colors ${
                    isLeader
                      ? "bg-[#1E1B6E]/92 border-[#A3E635]/80 shadow-[inset_0_0_14px_rgba(163,230,53,0.14)]"
                      : "bg-[#07061F]/80 border-slate-400/25"
                  }`}
                  style={{
                    borderLeftWidth: "3.5px",
                    borderLeftColor: team.color,
                    clipPath: IPL_CHAMFER_SM_CLIP,
                  }}
                >
                  <div className="flex items-center justify-between gap-1 min-w-0">
                    <span className="led-team text-[clamp(1.35rem,1.9cqw,2.35rem)] font-black text-[#F8FAFC] truncate leading-none">
                      {team.short}
                    </span>
                    {isLeader ? (
                      <span
                        className="px-[0.45cqw] py-[0.2cqh] font-['Space_Grotesk'] text-[clamp(0.85rem,1.05cqw,1.2rem)] font-black uppercase shrink-0"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-on)",
                        }}
                      >
                        Bidding
                      </span>
                    ) : (
                      <span className="font-mono text-[clamp(1rem,1.25cqw,1.45rem)] font-extrabold text-slate-200 shrink-0">
                        {squadText}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-[0.25cqh] min-w-0">
                    <span className="font-['Barlow_Condensed'] text-[clamp(1.45rem,2.05cqw,2.55rem)] font-black text-[#F8FAFC] tabular-nums whitespace-nowrap leading-none">
                      {purseLabel}
                    </span>
                    <span
                      className="font-['Barlow_Condensed'] text-[clamp(1.05rem,1.35cqw,1.6rem)] font-extrabold tabular-nums whitespace-nowrap leading-none"
                      style={{ color: "var(--accent)" }}
                    >
                      MAX {maxBidLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </IplHybridFrame>
  );
});
