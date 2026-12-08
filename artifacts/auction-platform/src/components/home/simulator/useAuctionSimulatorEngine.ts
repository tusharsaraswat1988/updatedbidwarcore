import { useCallback, useEffect, useRef, useState } from "react";
import {
  INITIAL_SOLD_LEADERBOARD,
  INITIAL_TEAMS,
  PLAYERS_QUEUE,
  simulatorSfx,
  type DemoPlayer,
  type DemoTeam,
  type SimulatorScreen,
  type SoldRecord,
} from "./simulator-data";
import type { SimulatorStepId } from "./useSimulatorVoiceGuide";

export interface BidLadderEntry {
  id: string;
  teamCode: string;
  teamName: string;
  teamColor: string;
  amount: number;
}

export function useAuctionSimulatorEngine(options: {
  isActiveModal: boolean;
  onStepTrigger?: (stepId: SimulatorStepId) => void;
}) {
  const { isActiveModal, onStepTrigger } = options;

  const [activeScreen, setActiveScreen] = useState<SimulatorScreen>("led");
  const [ledSubView, setLedSubView] = useState<"main" | "top5">("main");
  const [teams, setTeams] = useState<DemoTeam[]>(INITIAL_TEAMS);
  const [playerIdx, setPlayerIdx] = useState(0);
  const [currentBid, setCurrentBid] = useState<number>(PLAYERS_QUEUE[0].basePrice);
  const [leadingTeamId, setLeadingTeamId] = useState<string>("t2");
  const [hasTeamBid, setHasTeamBid] = useState<boolean>(true);
  const [status, setStatus] = useState<"active" | "sold" | "unsold">("active");
  const [timerSeconds, setTimerSeconds] = useState<number>(12);
  const [soldRecords, setSoldRecords] = useState<SoldRecord[]>(INITIAL_SOLD_LEADERBOARD);
  const [bidLadder, setBidLadder] = useState<BidLadderEntry[]>([
    {
      id: "init-1",
      teamCode: "DEL",
      teamName: "DELHI DEVILS",
      teamColor: "#ef4444",
      amount: PLAYERS_QUEUE[0].basePrice,
    },
  ]);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [rivalAutoBidNote, setRivalAutoBidNote] = useState<string | null>(null);
  const [randomPlayerReveal, setRandomPlayerReveal] = useState<{
    playerId: number;
    startedAt: number;
  } | null>(null);

  const rivalCounteredLotRef = useRef<Set<string>>(new Set());
  const rivalTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentPlayer: DemoPlayer = PLAYERS_QUEUE[playerIdx % PLAYERS_QUEUE.length];
  const leadingTeam = teams.find((t) => t.id === leadingTeamId) || teams[0];
  const userTeam = teams.find((t) => t.id === "pw") || teams[0];

  const soldCount = soldRecords.length - INITIAL_SOLD_LEADERBOARD.length;
  const remainingLots = Math.max(1, PLAYERS_QUEUE.length - (playerIdx % PLAYERS_QUEUE.length));

  useEffect(() => {
    simulatorSfx.enabled = !sfxMuted;
  }, [sfxMuted]);

  // Countdown tick only when modal is open and lot is active
  useEffect(() => {
    if (!isActiveModal || status !== "active") return;
    const id = setInterval(() => {
      setTimerSeconds((prev) => (prev > 0 ? prev - 1 : 15));
    }, 1000);
    return () => clearInterval(id);
  }, [isActiveModal, status]);

  useEffect(() => {
    return () => {
      if (rivalTimeoutRef.current) clearTimeout(rivalTimeoutRef.current);
    };
  }, []);

  const clearRivalTimer = useCallback(() => {
    if (rivalTimeoutRef.current) {
      clearTimeout(rivalTimeoutRef.current);
      rivalTimeoutRef.current = null;
    }
  }, []);

  const scheduleRivalCounterBid = useCallback(
    (lotId: string, bidderTeamId: string, nextAmount: number) => {
      if (rivalCounteredLotRef.current.has(lotId)) return;
      rivalCounteredLotRef.current.add(lotId);

      const rival = bidderTeamId === "t1" ? teams.find((t) => t.id === "t2") : teams.find((t) => t.id === "t1");
      if (!rival || rival.maxBid < nextAmount + 5000) return;

      clearRivalTimer();
      rivalTimeoutRef.current = setTimeout(() => {
        setStatus((curStatus) => {
          if (curStatus !== "active") return curStatus;
          const counterAmount = nextAmount + 5000;
          setCurrentBid(counterAmount);
          setLeadingTeamId(rival.id);
          setHasTeamBid(true);
          setTimerSeconds(15);
          setBidLadder((prev) => [
            {
              id: `${lotId}-${Date.now()}`,
              teamCode: rival.code,
              teamName: rival.name,
              teamColor: rival.color,
              amount: counterAmount,
            },
            ...prev.slice(0, 4),
          ]);
          setRivalAutoBidNote(`${rival.name} counter-bid +5,000 PT.`);
          simulatorSfx.playBid();
          return curStatus;
        });
      }, 1350);
    },
    [clearRivalTimer, teams],
  );

  const handleRaiseBid = useCallback(
    (increment = 5000, targetTeamId?: string) => {
      if (status !== "active") return;
      const nextTeamId =
        targetTeamId ?? (leadingTeamId === "t2" ? "t1" : leadingTeamId === "t1" ? "pw" : "t2");

      if (hasTeamBid && nextTeamId === leadingTeamId) return;

      const targetTeam = teams.find((t) => t.id === nextTeamId);
      const nextAmount = hasTeamBid ? currentBid + increment : currentPlayer.basePrice;
      if (targetTeam && targetTeam.maxBid < nextAmount) return;

      setRivalAutoBidNote(null);
      setCurrentBid(nextAmount);
      setLeadingTeamId(nextTeamId);
      setHasTeamBid(true);
      setTimerSeconds(15);
      if (targetTeam) {
        setBidLadder((prev) => [
          {
            id: `${currentPlayer.id}-${Date.now()}`,
            teamCode: targetTeam.code,
            teamName: targetTeam.name,
            teamColor: targetTeam.color,
            amount: nextAmount,
          },
          ...prev.slice(0, 4),
        ]);
      }
      simulatorSfx.playBid();
      onStepTrigger?.("first_bid");

      if (nextTeamId === "pw" || nextTeamId === "t2") {
        scheduleRivalCounterBid(currentPlayer.id, nextTeamId, nextAmount);
      }
    },
    [
      currentBid,
      currentPlayer.basePrice,
      currentPlayer.id,
      hasTeamBid,
      leadingTeamId,
      onStepTrigger,
      scheduleRivalCounterBid,
      status,
      teams,
    ],
  );

  const handleTeamBid = useCallback(() => {
    if (status !== "active") return;
    if (hasTeamBid && leadingTeamId === "pw") return;
    handleRaiseBid(5000, "pw");
  }, [handleRaiseBid, hasTeamBid, leadingTeamId, status]);

  const handleSold = useCallback(() => {
    if (status !== "active" || !hasTeamBid) return;
    clearRivalTimer();
    setRivalAutoBidNote(null);
    setStatus("sold");
    simulatorSfx.playSold();
    onStepTrigger?.("lot_sold");

    setTeams((prev) =>
      prev.map((team) => {
        if (team.id !== leadingTeamId) return team;
        const nextPurse = Math.max(0, team.purse - currentBid);
        const nextMaxBid = Math.max(0, nextPurse - 50000);
        return {
          ...team,
          purse: nextPurse,
          maxBid: nextMaxBid,
          playersCount: team.playersCount + 1,
        };
      }),
    );

    const record: SoldRecord = {
      id: `sold-${currentPlayer.id}-${Date.now()}`,
      playerName: currentPlayer.name,
      role: currentPlayer.role,
      teamCode: leadingTeam.code,
      teamName: leadingTeam.name,
      teamColor: leadingTeam.color,
      price: currentBid,
      photoUrl: currentPlayer.photoUrl,
      lotLabel: `Lot 0${currentPlayer.serialNo}`,
    };

    setSoldRecords((prev) => {
      const filtered = prev.filter((item) => item.playerName !== currentPlayer.name);
      return [record, ...filtered].sort((a, b) => b.price - a.price).slice(0, 5);
    });
  }, [
    clearRivalTimer,
    currentBid,
    currentPlayer.id,
    currentPlayer.name,
    currentPlayer.photoUrl,
    currentPlayer.role,
    currentPlayer.serialNo,
    hasTeamBid,
    leadingTeam.code,
    leadingTeam.color,
    leadingTeam.name,
    leadingTeamId,
    onStepTrigger,
    status,
  ]);

  const handleUnsold = useCallback(() => {
    if (status !== "active") return;
    clearRivalTimer();
    setRivalAutoBidNote(null);
    setStatus("unsold");
    simulatorSfx.playUnsold();
  }, [clearRivalTimer, status]);

  const handleNextPlayer = useCallback(() => {
    clearRivalTimer();
    setRivalAutoBidNote(null);
    const nextIdx = (playerIdx + 1) % PLAYERS_QUEUE.length;
    const nextPlayer = PLAYERS_QUEUE[nextIdx];
    setPlayerIdx(nextIdx);
    setCurrentBid(nextPlayer.basePrice);
    setLeadingTeamId("t2");
    setHasTeamBid(false);
    setStatus("active");
    setTimerSeconds(15);
    setBidLadder([]);
    setRandomPlayerReveal({ playerId: nextPlayer.serialNo, startedAt: Date.now() });
  }, [clearRivalTimer, playerIdx]);

  const handleReset = useCallback(() => {
    clearRivalTimer();
    rivalCounteredLotRef.current.clear();
    setRivalAutoBidNote(null);
    setRandomPlayerReveal(null);
    setTeams(INITIAL_TEAMS);
    setPlayerIdx(0);
    setCurrentBid(PLAYERS_QUEUE[0].basePrice);
    setLeadingTeamId("t2");
    setHasTeamBid(true);
    setStatus("active");
    setTimerSeconds(12);
    setSoldRecords(INITIAL_SOLD_LEADERBOARD);
    setBidLadder([
      {
        id: "init-1",
        teamCode: "DEL",
        teamName: "DELHI DEVILS",
        teamColor: "#ef4444",
        amount: PLAYERS_QUEUE[0].basePrice,
      },
    ]);
    setLedSubView("main");
  }, [clearRivalTimer]);

  const selectScreen = useCallback(
    (screen: SimulatorScreen) => {
      setActiveScreen(screen);
      if (screen === "obs") onStepTrigger?.("tab_obs");
      if (screen === "team") onStepTrigger?.("tab_team");
      if (screen === "led") onStepTrigger?.("welcome_led");
    },
    [onStepTrigger],
  );

  return {
    activeScreen,
    selectScreen,
    ledSubView,
    setLedSubView,
    teams,
    currentPlayer,
    currentBid,
    leadingTeam,
    userTeam,
    hasTeamBid,
    status,
    timerSeconds,
    soldRecords,
    bidLadder,
    soldCount,
    remainingLots,
    totalLots: PLAYERS_QUEUE.length,
    sfxMuted,
    setSfxMuted,
    rivalAutoBidNote,
    randomPlayerReveal,
    handleRaiseBid,
    handleTeamBid,
    handleSold,
    handleUnsold,
    handleNextPlayer,
    handleReset,
  };
}
