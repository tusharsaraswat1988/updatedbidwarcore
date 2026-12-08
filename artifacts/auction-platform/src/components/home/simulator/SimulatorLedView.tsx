import { useEffect, useMemo } from "react";
import "@/styles/display-tv-mode.css";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import { LedStageContent, StageThemeProvider } from "@/components/display/v1";
import type {
  DerivedState,
  LedPlayer,
  LedTeam,
  LedTopSold,
  LedView,
  LiveSponsorDTO,
} from "@/lib/led-view/types";
import {
  formatPoints,
  PLAYERS_QUEUE,
  SIMULATOR_SPONSORS,
  TOURNAMENT_NAME,
  type DemoPlayer,
  type DemoTeam,
  type SoldRecord,
} from "./simulator-data";
import type { BidLadderEntry } from "./useAuctionSimulatorEngine";

function toLedTeam(team: DemoTeam, soldRecords: SoldRecord[]): LedTeam {
  const teamPurchases = soldRecords.filter((r) => r.teamCode === team.code);
  const last = teamPurchases[0];
  return {
    id: team.id,
    name: team.name,
    short: team.code,
    color: team.color,
    purse: team.purse,
    totalPurse: team.initialPurse,
    purseUsed: Math.max(0, team.initialPurse - team.purse),
    logoUrl: team.logoSvg,
    playersBought: team.playersCount,
    playersSold: team.playersCount,
    retainedCount: 0,
    reservedAmount: Math.max(0, team.purse - team.maxBid),
    maxBidAllowed: team.maxBid,
    slotsRemaining: Math.max(1, 11 - team.playersCount),
    minimumSquadSize: 11,
    maximumSquadSize: 15,
    squadCap: 11,
    lastPurchase: last ? { playerName: last.playerName, amount: last.price } : null,
  };
}

function toLedPlayer(
  p: DemoPlayer,
  isCurrent: boolean,
  status: "active" | "sold" | "unsold",
  leadingTeamId: string,
  bid: number,
): LedPlayer {
  const specs = [
    { label: "Age", value: p.age },
    { label: "Bat", value: p.batStyle },
    ...(p.bowlStyle ? [{ label: "Bowl", value: p.bowlStyle }] : []),
    { label: "Matches", value: String(p.specs.matches) },
    ...(p.specs.runs ? [{ label: "Runs", value: String(p.specs.runs) }] : []),
    ...(p.specs.wickets ? [{ label: "Wickets", value: String(p.specs.wickets) }] : []),
  ];

  const ledStatus = isCurrent
    ? status === "sold"
      ? "sold"
      : status === "unsold"
      ? "unsold"
      : "live"
    : "queue";

  return {
    id: String(p.serialNo),
    name: p.name,
    roleRaw: p.role,
    specs,
    basePrice: p.basePrice,
    city: p.city,
    age: Number(p.age) || 24,
    serialNo: p.serialNo,
    portrait: p.photoUrl,
    gender: "male",
    status: ledStatus,
    soldToTeamId: isCurrent && status === "sold" ? leadingTeamId : null,
    soldPrice: isCurrent && status === "sold" ? bid : null,
    achievements: p.specs.speciality,
    categoryName: p.category,
    playerTag: p.category === "MARQUEE" ? "marquee" : null,
  };
}

export function SimulatorLedView({
  player,
  bid,
  leadingTeam,
  teams,
  hasTeamBid,
  status,
  timer,
  remainingLots,
  totalLots,
  ledSubView,
  soldRecords,
  bidLadder,
  randomPlayerReveal,
}: {
  player: DemoPlayer;
  bid: number;
  leadingTeam: DemoTeam;
  teams: DemoTeam[];
  hasTeamBid: boolean;
  status: "active" | "sold" | "unsold";
  timer: number;
  remainingLots: number;
  totalLots: number;
  ledSubView: "main" | "top5";
  soldRecords: SoldRecord[];
  bidLadder: BidLadderEntry[];
  randomPlayerReveal: { playerId: number; startedAt: number } | null;
}) {
  useEffect(() => {
    loadDisplayFonts();
  }, []);

  const ledView = useMemo<LedView>(() => {
    const ledTeams = teams.map((t) => toLedTeam(t, soldRecords));
    const ledLeadTeam = ledTeams.find((t) => t.id === leadingTeam.id) ?? null;
    const ledPlayers = PLAYERS_QUEUE.map((p) =>
      toLedPlayer(p, p.id === player.id, status, leadingTeam.id, bid),
    );
    const currentLedPlayer =
      ledPlayers.find((p) => p.serialNo === player.serialNo) ?? ledPlayers[0] ?? null;

    const derivedState: DerivedState =
      ledSubView === "top5"
        ? "topSold"
        : status === "sold"
        ? "sold"
        : status === "unsold"
        ? "unsold"
        : "bidding";

    const nextMin = hasTeamBid ? bid + 5000 : player.basePrice;

    const ladder = bidLadder.map((entry) => {
      const team =
        ledTeams.find((t) => t.short === entry.teamCode) ??
        ledTeams[0];
      return {
        id: entry.id,
        team,
        amount: entry.amount,
        amountLabel: formatPoints(entry.amount),
      };
    });

    const topSoldPlayers: LedTopSold[] = soldRecords.slice(0, 5).map((r) => ({
      id: r.id,
      name: r.playerName,
      roleRaw: r.role,
      portrait: r.photoUrl || "/assets/players/top-1.png",
      soldPrice: r.price,
      soldPriceLabel: formatPoints(r.price),
      team: ledTeams.find((t) => t.short === r.teamCode) ?? null,
    }));

    const sponsors: LiveSponsorDTO[] = SIMULATOR_SPONSORS.map((s, idx) => ({
      name: s.name,
      type: s.tier,
      logoUrl: "",
      tier: idx === 0 ? "title" : idx === 1 ? "co_sponsor" : "normal",
    }));

    return {
      state: {
        currentBid: bid,
        isBidding: status === "active",
        countdown: timer,
        teams: ledTeams,
        players: ledPlayers,
        log: bidLadder.map((b) => ({
          id: b.id,
          type: "BID" as const,
          amount: b.amount,
          teamId: b.teamCode,
        })),
        lastSold: status === "sold" ? { playerId: String(player.serialNo) } : null,
      },
      currentPlayer: currentLedPlayer,
      leadingTeam: ledLeadTeam,
      hasTeamBid,
      remaining: remainingLots,
      totalPlayers: totalLots,
      derivedState,
      currentBidLabel: formatPoints(bid),
      basePriceLabel: formatPoints(player.basePrice),
      nextMinLabel: formatPoints(nextMin),
      incrementLabel: "+5,000 PT.",
      ladder,
      uniqueBidders: new Set(bidLadder.map((b) => b.teamCode)).size,
      tournament: {
        id: 1,
        auctionCode: "BPL-DEMO",
        name: TOURNAMENT_NAME,
        organizer: "BidWar Official",
        venue: "Main Arena",
        date: "LIVE DEMO",
        logoUrl: null,
        auctionUnit: "points",
        isTrial: false,
      },
      roleLabel: "Player",
      sponsors,
      branding: {
        brandName: "BidWar",
        miniBrandText: "BIDWAR",
        poweredByText: "Powered by BidWar",
        mainLogoUrl: "/assets/branding/bidwar-reverse-logo-official.png",
        miniLogoUrl: "/assets/branding/bidwar-reverse-logo-official.png",
        primaryColor: "#f59e0b",
        accentColor: "#f59e0b",
      },
      banner: { enabled: false, url: null, fit: "contain" },
      lastOutcome:
        status === "active"
          ? null
          : {
              type: status,
              playerId: player.serialNo,
              playerName: player.name,
              teamId: status === "sold" ? Number(leadingTeam.id.replace(/\D/g, "")) || 1 : undefined,
              teamName: status === "sold" ? leadingTeam.name : undefined,
              amount: status === "sold" ? bid : undefined,
              photoUrl: player.photoUrl,
              teamLogoUrl: status === "sold" ? leadingTeam.logoSvg : undefined,
              teamColor: status === "sold" ? leadingTeam.color : undefined,
            },
      toast: null,
      purseBooster: null,
      purseBoosterOverlay: null,
      wheel: { active: false, spinning: false, items: [], winner: null },
      breakInfo: { active: false, endsAt: null, secondsLeft: 0, type: "break", message: null },
      pausedSeconds: null,
      auctionStatus: status === "active" ? "active" : "paused",
      teamPurseViewActive: false,
      displayOverlay: ledSubView === "top5" ? "top5" : null,
      displayPlayerFilter: null,
      playerFilterLabel: "All Players",
      teamSquads: [],
      filteredPlayers: ledPlayers,
      topSoldPlayers,
      timerCeiling: 15,
      minimumBid: player.basePrice,
      randomPlayerReveal,
      loading: false,
      error: null,
      connectionStatus: "connected",
    };
  }, [
    bid,
    bidLadder,
    hasTeamBid,
    leadingTeam,
    ledSubView,
    player,
    randomPlayerReveal,
    remainingLots,
    soldRecords,
    status,
    teams,
    timer,
    totalLots,
  ]);

  return (
    <div className="relative w-full h-full flex items-center justify-center rounded-xl overflow-hidden bg-black border border-amber-400/25">
      {/* Mobile summary preview (preserves homepage mobile chrome contract) */}
      <div
        data-mobile-auction-preview=""
        className="md:hidden w-full p-3 space-y-2.5 bg-[#070b14]"
        style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400 font-bold">
            {TOURNAMENT_NAME}
          </span>
          <span className="text-[10px] font-mono text-emerald-400 font-bold">
            {status === "active" ? `LIVE · ${timer}s` : status.toUpperCase()}
          </span>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-2.5">
          <img
            src={player.photoUrl}
            alt={player.name}
            className="w-14 h-16 rounded object-cover object-top border border-amber-400/40 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-mono text-amber-300 font-bold">{player.role}</div>
            <div className="text-base font-black uppercase truncate">{player.name}</div>
            <div className="text-lg font-black text-emerald-400 tabular-nums">{formatPoints(bid)}</div>
            <div className="text-[10px] font-mono text-slate-300">
              {hasTeamBid ? `Leading: ${leadingTeam.name}` : "Awaiting opening bid"}
            </div>
          </div>
        </div>
      </div>

      {/* Actual Production V1 LED Stage (16:9 @container/stage) */}
      <div
        className="hidden md:block @container/stage relative w-full aspect-video max-h-full overflow-hidden"
        style={{ containerType: "size" }}
      >
        <StageThemeProvider>
          <LedStageContent view={ledView} />
        </StageThemeProvider>
      </div>
    </div>
  );
}
