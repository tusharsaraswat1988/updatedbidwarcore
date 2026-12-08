import { useEffect, useMemo } from "react";
import { Video } from "lucide-react";
import "@/components/broadcast/obs-v2/broadcast.css";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import { BroadcastStage } from "@/components/broadcast/obs-v2/BroadcastStage";
import { ScaledStage } from "@/components/broadcast/obs-v2/ScaledStage";
import type { BroadcastFrame, TeamPurse } from "@/components/broadcast/obs-v2/contracts";
import {
  SIMULATOR_SPONSORS,
  type DemoPlayer,
  type DemoTeam,
} from "./simulator-data";
import type { BidLadderEntry } from "./useAuctionSimulatorEngine";

export function SimulatorObsView({
  player,
  bid,
  leadingTeam,
  teams,
  hasTeamBid,
  status,
  timer,
  bidLadder,
}: {
  player: DemoPlayer;
  bid: number;
  leadingTeam: DemoTeam;
  teams: DemoTeam[];
  hasTeamBid: boolean;
  status: "active" | "sold" | "unsold";
  timer: number;
  bidLadder: BidLadderEntry[];
}) {
  useEffect(() => {
    loadDisplayFonts();
  }, []);

  const frame = useMemo<BroadcastFrame>(() => {
    const obsTeams: TeamPurse[] = teams.map((t) => ({
      teamId: t.id,
      name: t.name,
      short: t.code,
      logoUrl: t.logoSvg,
      purseRemaining: t.purse,
      playersBought: t.playersCount,
      slotsRemaining: Math.max(1, 11 - t.playersCount),
    }));

    const obsLeadTeam = obsTeams.find((t) => t.teamId === leadingTeam.id);

    const obsPlayer = {
      id: String(player.serialNo),
      name: player.name,
      role: player.role,
      photoUrl: player.photoUrl,
      basePrice: player.basePrice,
      category: player.category,
      age: Number(player.age) || 24,
      detail: `${player.city} · ${player.specs.matches}M${
        player.specs.runs ? ` · ${player.specs.runs}R` : ""
      }${player.specs.wickets ? ` · ${player.specs.wickets}W` : ""}`,
    };

    const sponsors = SIMULATOR_SPONSORS.map((s, idx) => ({
      id: `sp-${idx}`,
      name: s.name,
      tier: (idx === 0 ? "title" : idx === 1 ? "co" : "associate") as
        | "title"
        | "co"
        | "associate",
      label: s.tier,
    }));

    const common = {
      branding: {
        tournamentName: "BIDWAR",
        tournamentAccent: "PREMIER LEAGUE",
        tournamentShort: "BPL",
        venue: "MAIN ARENA",
      },
      sponsors,
      teams: obsTeams,
      settings: {
        performanceMode: false,
        showTicker: true,
        tournamentId: 1,
      },
      feed: { status: "live" as const },
    };

    if (status === "sold" && obsLeadTeam) {
      return {
        ...common,
        scene: "SOLD",
        model: {
          player: obsPlayer,
          soldPrice: bid,
          team: obsLeadTeam,
        },
      };
    }

    if (status === "unsold") {
      return {
        ...common,
        scene: "UNSOLD",
        model: {
          player: obsPlayer,
        },
      };
    }

    return {
      ...common,
      scene: "AUCTION",
      model: {
        player: obsPlayer,
        currentBid: bid,
        leadingTeam: hasTeamBid ? obsLeadTeam : undefined,
        bidCount: bidLadder.length,
        timerSeconds: timer,
      },
    };
  }, [bid, bidLadder.length, hasTeamBid, leadingTeam.id, player, status, teams, timer]);

  return (
    <div className="relative w-full h-full flex items-center justify-center rounded-xl overflow-hidden bg-black border border-amber-400/25">
      <div className="relative w-full aspect-video max-h-full overflow-hidden bg-slate-950">
        {/* Simulated Live Camera Feed Backdrop */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(30,41,59,0.55)_0%,rgba(2,6,23,0.95)_75%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(#ffffff0a_1px,transparent_1px)] [background-size:22px_22px]" />

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none pb-14">
          <div className="w-11 h-11 rounded-full bg-white/5 border border-white/15 flex items-center justify-center mb-2">
            <Video className="h-5 w-5 text-amber-400/80" />
          </div>
          <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-white/70 font-bold">
            OBS 1080p60 Camera Safe Zone
          </span>
          <span className="text-[10px] font-mono text-slate-400 mt-0.5">
            Your stage / auctioneer camera feed sits behind the real obs-v2 overlay
          </span>
        </div>

        {/* Actual Production OBS V2 BroadcastStage scaled 1920x1080 -> container */}
        <ScaledStage className="relative z-10 h-full w-full">
          <BroadcastStage frame={frame} />
        </ScaledStage>
      </div>
    </div>
  );
}
