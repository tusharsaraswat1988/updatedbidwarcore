import { useEffect, useMemo } from "react";
import { useSearch } from "wouter";
import "@/styles/broadcast-canvas.css";
import { DisplayStageViewport } from "@/components/display/display-stage-viewport";
import { BroadcastCanvasProvider, DisplayViewport } from "@/components/display/broadcast-canvas";
import { parseBroadcastCanvasPreview } from "@/lib/broadcast-canvas/preview-mode";
import { StageThemeProvider } from "@/components/display/v1/StageThemeProvider";
import { IplStageContent } from "@/components/display/ipl";
import { IplSidePlayerStage } from "@/components/display/side/ipl/IplSidePlayerStage";
import { IplSideSponsorStage } from "@/components/display/side/ipl/IplSideSponsorStage";
import type { GlobalCricketPlayerProfile } from "@/lib/scoring-api";
import type { PlayerAuctionHistorySummary } from "@/components/player-auction-history";
import { IPL_STYLE_DISPLAY_THEME } from "@/lib/display-theme";
import { loadDisplayFonts } from "@/lib/load-display-fonts";
import type { DerivedState, LedPlayer, LedTeam, LedView } from "@/lib/led-view/types";

const CONTROLLED_TEAMS: LedTeam[] = [
  { id: "1", name: "Lucknow Super Giants", short: "LSG", color: "#06B6D4", purse: 142000000, totalPurse: 200000000, purseUsed: 58000000, logoUrl: null, playersBought: 12, playersSold: 11, retainedCount: 1, reservedAmount: 10000000, maxBidAllowed: 48000000, slotsRemaining: 6, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "2", name: "PNU Strikers", short: "PNU", color: "#F59E0B", purse: 115000000, totalPurse: 200000000, purseUsed: 85000000, logoUrl: null, playersBought: 14, playersSold: 14, retainedCount: 0, reservedAmount: 8000000, maxBidAllowed: 39000000, slotsRemaining: 4, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "3", name: "Tushar Warriors", short: "TW", color: "#EF4444", purse: 160000000, totalPurse: 200000000, purseUsed: 40000000, logoUrl: null, playersBought: 10, playersSold: 10, retainedCount: 0, reservedAmount: 12000000, maxBidAllowed: 52000000, slotsRemaining: 8, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "4", name: "Banarasi Hitmen", short: "AWF", color: "#10B981", purse: 0, totalPurse: 200000000, purseUsed: 200000000, logoUrl: null, playersBought: 18, playersSold: 17, retainedCount: 1, reservedAmount: 0, maxBidAllowed: 0, slotsRemaining: 0, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "5", name: "Royal Challengers of Varanasi & Purvanchal", short: "RCV", color: "#8B5CF6", purse: 4500000, totalPurse: 200000000, purseUsed: 195500000, logoUrl: null, playersBought: 16, playersSold: 16, retainedCount: 0, reservedAmount: 2000000, maxBidAllowed: 2500000, slotsRemaining: 2, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "6", name: "Lotus Feet Inn", short: "FGA", color: "#EC4899", purse: 200000000, totalPurse: 200000000, purseUsed: 0, logoUrl: null, playersBought: 0, playersSold: 0, retainedCount: 0, reservedAmount: 0, maxBidAllowed: 150000000, slotsRemaining: 18, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "7", name: "Kashi Royals", short: "KRR", color: "#3B82F6", purse: 106000000, totalPurse: 200000000, purseUsed: 94000000, logoUrl: null, playersBought: 13, playersSold: 13, retainedCount: 0, reservedAmount: 8000000, maxBidAllowed: 34000000, slotsRemaining: 5, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "8", name: "Varanasi Titans", short: "VNS", color: "#F97316", purse: 151000000, totalPurse: 200000000, purseUsed: 49000000, logoUrl: null, playersBought: 9, playersSold: 9, retainedCount: 0, reservedAmount: 14000000, maxBidAllowed: 49500000, slotsRemaining: 9, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "9", name: "Avadh Challengers", short: "AVC", color: "#14B8A6", purse: 118000000, totalPurse: 200000000, purseUsed: 82000000, logoUrl: null, playersBought: 12, playersSold: 12, retainedCount: 0, reservedAmount: 10000000, maxBidAllowed: 36000000, slotsRemaining: 6, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
  { id: "10", name: "Prayagraj Kings", short: "PRK", color: "#A855F7", purse: 129000000, totalPurse: 200000000, purseUsed: 71000000, logoUrl: null, playersBought: 11, playersSold: 11, retainedCount: 0, reservedAmount: 10000000, maxBidAllowed: 40000000, slotsRemaining: 7, minimumSquadSize: 15, maximumSquadSize: 18, squadCap: 18, lastPurchase: null },
];

const CONTROLLED_PLAYER: LedPlayer = {
  id: "42",
  name: "Rohan Deshmukh",
  roleRaw: "All-Rounder",
  specs: [
    { label: "Batting Hand", value: "Right Hand" },
    { label: "Bowling Style", value: "Right Arm Med" },
    { label: "Experience", value: "State Level" },
  ],
  basePrice: 2000000,
  city: "Varanasi",
  age: 26,
  serialNo: 42,
  portrait: "/assets/players/top-1.png",
  gender: "male",
  status: "live",
  soldToTeamId: null,
  soldPrice: null,
  achievements: "",
  categoryName: "Marquee",
  playerTag: "captain",
};

function buildControlledLedView(
  mode: string,
  portraitOverride?: string | null,
  teamCountOverride?: number | null,
): LedView {
  const player: LedPlayer = portraitOverride
    ? { ...CONTROLLED_PLAYER, portrait: portraitOverride }
    : CONTROLLED_PLAYER;
  const teams =
    teamCountOverride && teamCountOverride > 0
      ? CONTROLLED_TEAMS.slice(0, teamCountOverride)
      : CONTROLLED_TEAMS;
  const isUrgency = mode === "urgency";
  const isSold = mode === "sold";
  const isUnsold = mode === "unsold";
  const isDeferred = mode === "deferred";
  const isAwaitingNext = mode === "awaitingNext";
  const isIdle = mode === "idle";
  const isMidAuction = mode === "midAuction";
  const isPaused = mode === "paused";
  const isPausedNoPlayer = mode === "pausedNoPlayer";
  const isBreak = mode === "break";
  const isBreakDefault = mode === "breakDefault";
  const isTeamPurse = mode === "teamPurse";
  const isPlayerPool =
    mode === "playerPool" ||
    mode === "playerPool96" ||
    mode === "playerPoolSold" ||
    mode === "playerPoolTeam" ||
    mode === "playerPoolEmpty" ||
    mode === "playerPoolPinned";
  const isTopSold =
    mode === "topSold" ||
    mode === "topSoldTie1" ||
    mode === "topSoldTie5" ||
    mode === "topSoldFew" ||
    mode === "topSoldEmpty";

  const derivedState: DerivedState = isSold
    ? "sold"
    : isUnsold
      ? "unsold"
      : isDeferred || isAwaitingNext
        ? "awaitingNext"
        : isIdle || isMidAuction
          ? "idle"
          : isPaused || isPausedNoPlayer
            ? "paused"
            : isBreak || isBreakDefault
              ? "break"
              : isTeamPurse
                ? "teamPurse"
                : isPlayerPool
                  ? "playerWise"
                  : isTopSold
                    ? "topSold"
                    : "bidding";

  const leadingTeam = CONTROLLED_TEAMS[0]!;

  const poolRoster: LedPlayer[] = [
    player,
    { id: "101", name: "Siddharth Rajagopalachariar", roleRaw: "Opening Batsman", specs: [], basePrice: 1500000, city: "Lucknow", age: 24, serialNo: 101, portrait: "", gender: "male", status: "sold", soldToTeamId: "1", soldPrice: 14500000, achievements: "", categoryName: "Marquee", playerTag: null },
    { id: "102", name: "Ananya Sharma", roleRaw: "All-Rounder", specs: [], basePrice: 1000000, city: "Varanasi", age: 22, serialNo: 102, portrait: "", gender: "female", status: "retained", soldToTeamId: "5", soldPrice: 11000000, achievements: "", categoryName: "Icon", playerTag: null },
    { id: "103", name: "Vikramaditya Singh Chauhan", roleRaw: "Fast Bowler", specs: [], basePrice: 2000000, city: "Kanpur", age: 27, serialNo: 103, portrait: "/assets/players/top-1.png", gender: "male", status: "unsold", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "A+", playerTag: null },
    { id: "104", name: "Rohan Yadav", roleRaw: "Wicketkeeper", specs: [], basePrice: 500000, city: "Prayagraj", age: 21, serialNo: 104, portrait: "", gender: "male", status: "queue", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "Uncapped", playerTag: null },
    { id: "105", name: "Kabir Malhotra", roleRaw: "Leg Spinner", specs: [], basePrice: 1000000, city: "Agra", age: 25, serialNo: 105, portrait: "", gender: "male", status: "sold", soldToTeamId: "2", soldPrice: 8500000, achievements: "", categoryName: "B", playerTag: null },
    { id: "106", name: "Arjun Verma", roleRaw: "Batsman", specs: [], basePrice: 750000, city: "Noida", age: 23, serialNo: 106, portrait: "", gender: "male", status: "queue", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "Uncapped", playerTag: null },
    { id: "107", name: "Devendra Pratap Narayan", roleRaw: "Medium Pacer", specs: [], basePrice: 1200000, city: "Gorakhpur", age: 28, serialNo: 107, portrait: "", gender: "male", status: "sold", soldToTeamId: "3", soldPrice: 9200000, achievements: "", categoryName: "A", playerTag: null },
    { id: "108", name: "Meera Nair", roleRaw: "Off Spinner", specs: [], basePrice: 800000, city: "Kochi", age: 24, serialNo: 108, portrait: "", gender: "female", status: "unsold", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "B", playerTag: null },
    { id: "109", name: "Karanveer Gill", roleRaw: "All-Rounder", specs: [], basePrice: 1500000, city: "Chandigarh", age: 26, serialNo: 109, portrait: "", gender: "male", status: "queue", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "A", playerTag: null },
    { id: "110", name: "Harshvardhan Tiwari", roleRaw: "Left-Arm Orthodox", specs: [], basePrice: 500000, city: "Varanasi", age: 20, serialNo: 110, portrait: "", gender: "male", status: "sold", soldToTeamId: "7", soldPrice: 4500000, achievements: "", categoryName: "Uncapped", playerTag: null },
    { id: "111", name: "Nikhil Joshi", roleRaw: "Wicketkeeper", specs: [], basePrice: 1000000, city: "Pune", age: 25, serialNo: 111, portrait: "", gender: "male", status: "queue", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "B", playerTag: null },
    { id: "112", name: "Prashant Kumar Mishra", roleRaw: "Fast Bowler", specs: [], basePrice: 1500000, city: "Patna", age: 27, serialNo: 112, portrait: "", gender: "male", status: "sold", soldToTeamId: "8", soldPrice: 11500000, achievements: "", categoryName: "A", playerTag: null },
    { id: "113", name: "Aditya Raj", roleRaw: "Batsman", specs: [], basePrice: 500000, city: "Jaipur", age: 22, serialNo: 113, portrait: "", gender: "male", status: "queue", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "Uncapped", playerTag: null },
    { id: "114", name: "Saurabh Kulkarni", roleRaw: "All-Rounder", specs: [], basePrice: 2000000, city: "Nagpur", age: 29, serialNo: 114, portrait: "/assets/players/top-1.png", gender: "male", status: "live", soldToTeamId: null, soldPrice: null, achievements: "", categoryName: "Marquee", playerTag: null },
  ];

  const pool96Roster: LedPlayer[] =
    mode === "playerPool96"
      ? Array.from({ length: 96 }, (_, idx) => {
          const num = idx + 1;
          const statuses: LedPlayer["status"][] = ["queue", "sold", "retained", "unsold"];
          const status = statuses[idx % statuses.length]!;
          const team = CONTROLLED_TEAMS[idx % CONTROLLED_TEAMS.length]!;
          return {
            id: `p96-${num}`,
            name: `Player ${num} Sharma`,
            roleRaw: idx % 3 === 0 ? "All-Rounder" : idx % 3 === 1 ? "Batsman" : "Bowler",
            specs: [],
            basePrice: 1000000,
            city: "Varanasi",
            age: 22 + (idx % 10),
            serialNo: num,
            // Index 14 (Page 2, #15) intentionally uses a 404 URL to verify broken-image fallback handling.
            portrait:
              idx === 14
                ? "/assets/players/broken-404.png"
                : `/assets/players/top-1.png?p=${num}`,
            gender: idx % 7 === 0 ? "female" : "male",
            status,
            soldToTeamId: status === "sold" || status === "retained" ? team.id : null,
            soldPrice: status === "sold" || status === "retained" ? 2500000 + idx * 100000 : null,
            achievements: "",
            categoryName: "Pool",
            playerTag: null,
          };
        })
      : [];

  const filteredPool =
    mode === "playerPool96"
      ? pool96Roster
      : mode === "playerPoolEmpty"
        ? []
        : mode === "playerPoolSold"
          ? poolRoster.filter((p) => p.status === "sold")
          : mode === "playerPoolTeam"
            ? poolRoster.filter((p) => p.soldToTeamId === "1")
            : poolRoster;

  const poolFilter =
    mode === "playerPoolSold"
      ? { status: "sold" as const, teamId: null, categoryId: null }
      : mode === "playerPoolTeam"
        ? { status: "sold" as const, teamId: "1", categoryId: null }
        : mode === "playerPoolEmpty"
          ? { status: "retained" as const, teamId: "4", categoryId: null }
          : null;

  const poolLabel =
    mode === "playerPoolSold"
      ? "Sold Players"
      : mode === "playerPoolTeam"
        ? "Sold • Lucknow Super Giants"
        : mode === "playerPoolEmpty"
          ? "Retained • Banarasi Hitmen"
          : "All Players";

  const topSoldPreviewPlayers: LedPlayer[] =
    mode === "topSoldEmpty"
      ? [
          { ...player, status: "unsold", soldPrice: null, soldToTeamId: null },
          { id: "201", name: "Retained Star", roleRaw: "All-Rounder", specs: [], basePrice: 2000000, city: "Lucknow", age: 25, serialNo: 201, portrait: "", gender: "male", status: "retained", soldToTeamId: "1", soldPrice: 18000000, achievements: "", categoryName: "Icon", playerTag: null },
        ]
      : mode === "topSoldFew"
        ? [
            { id: "301", name: "Siddharth Rajagopalachariar", roleRaw: "Opening Batsman", specs: [], basePrice: 2000000, city: "Lucknow", age: 24, serialNo: 101, portrait: "/assets/players/top-1.png", gender: "male", status: "sold", soldToTeamId: "5", soldPrice: 245000000, achievements: "", categoryName: "Marquee", playerTag: null },
            { id: "302", name: "Ananya Sharma", roleRaw: "All-Rounder", specs: [], basePrice: 1000000, city: "Varanasi", age: 22, serialNo: 102, portrait: "", gender: "female", status: "sold", soldToTeamId: "1", soldPrice: 145000000, achievements: "", categoryName: "Icon", playerTag: null },
          ]
        : mode === "topSoldTie1"
          ? [
              { id: "301", name: "Siddharth Rajagopalachariar", roleRaw: "Opening Batsman", specs: [], basePrice: 2000000, city: "Lucknow", age: 24, serialNo: 12, portrait: "/assets/players/top-1.png", gender: "male", status: "sold", soldToTeamId: "5", soldPrice: 225000000, achievements: "", categoryName: "Marquee", playerTag: null },
              { id: "302", name: "Prashant Kumar Mishra", roleRaw: "Fast Bowler", specs: [], basePrice: 2000000, city: "Patna", age: 27, serialNo: 18, portrait: "", gender: "male", status: "sold", soldToTeamId: "1", soldPrice: 225000000, achievements: "", categoryName: "Marquee", playerTag: null },
              { id: "303", name: "Devendra Pratap Narayan", roleRaw: "All-Rounder", specs: [], basePrice: 1500000, city: "Gorakhpur", age: 28, serialNo: 24, portrait: "", gender: "male", status: "sold", soldToTeamId: "3", soldPrice: 180000000, achievements: "", categoryName: "A+", playerTag: null },
              { id: "304", name: "Kabir Malhotra", roleRaw: "Leg Spinner", specs: [], basePrice: 1000000, city: "Agra", age: 25, serialNo: 31, portrait: "", gender: "male", status: "sold", soldToTeamId: "2", soldPrice: 142500000, achievements: "", categoryName: "A", playerTag: null },
              { id: "305", name: "Harshvardhan Tiwari", roleRaw: "Wicketkeeper", specs: [], basePrice: 1000000, city: "Varanasi", age: 21, serialNo: 44, portrait: "", gender: "male", status: "sold", soldToTeamId: "7", soldPrice: 115000000, achievements: "", categoryName: "B", playerTag: null },
            ]
          : mode === "topSoldTie5"
            ? [
                { id: "301", name: "Siddharth Rajagopalachariar", roleRaw: "Opening Batsman", specs: [], basePrice: 2000000, city: "Lucknow", age: 24, serialNo: 5, portrait: "/assets/players/top-1.png", gender: "male", status: "sold", soldToTeamId: "5", soldPrice: 267500000, achievements: "", categoryName: "Marquee", playerTag: null },
                { id: "302", name: "Prashant Kumar Mishra", roleRaw: "Fast Bowler", specs: [], basePrice: 2000000, city: "Patna", age: 27, serialNo: 9, portrait: "/assets/players/top-2.png", gender: "male", status: "sold", soldToTeamId: "1", soldPrice: 195000000, achievements: "", categoryName: "Marquee", playerTag: null },
                { id: "303", name: "Devendra Pratap Narayan", roleRaw: "All-Rounder", specs: [], basePrice: 1500000, city: "Gorakhpur", age: 28, serialNo: 14, portrait: "/assets/players/top-3.png", gender: "male", status: "sold", soldToTeamId: "3", soldPrice: 162500000, achievements: "", categoryName: "A+", playerTag: null },
                { id: "304", name: "Kabir Malhotra", roleRaw: "Leg Spinner", specs: [], basePrice: 1000000, city: "Agra", age: 25, serialNo: 21, portrait: "/assets/players/top-4.png", gender: "male", status: "sold", soldToTeamId: "2", soldPrice: 140000000, achievements: "", categoryName: "A", playerTag: null },
                { id: "305", name: "Harshvardhan Tiwari", roleRaw: "Wicketkeeper", specs: [], basePrice: 1000000, city: "Varanasi", age: 21, serialNo: 28, portrait: "/assets/players/top-5.png", gender: "male", status: "sold", soldToTeamId: "7", soldPrice: 112500000, achievements: "", categoryName: "B", playerTag: null },
                { id: "306", name: "Ananya Sharma", roleRaw: "All-Rounder", specs: [], basePrice: 1000000, city: "Varanasi", age: 22, serialNo: 33, portrait: "", gender: "female", status: "sold", soldToTeamId: "8", soldPrice: 112500000, achievements: "", categoryName: "B", playerTag: null },
                { id: "307", name: "Saurabh Kulkarni", roleRaw: "Fast Bowler", specs: [], basePrice: 1000000, city: "Nagpur", age: 29, serialNo: 41, portrait: "/assets/players/ankit-head.png", gender: "male", status: "sold", soldToTeamId: "9", soldPrice: 112500000, achievements: "", categoryName: "B", playerTag: null },
              ]
            : [
                { id: "301", name: "Siddharth Rajagopalachariar", roleRaw: "Opening Batsman", specs: [], basePrice: 2000000, city: "Lucknow", age: 24, serialNo: 7, portrait: "/assets/players/top-1.png", gender: "male", status: "sold", soldToTeamId: "5", soldPrice: 267500000, achievements: "", categoryName: "Marquee", playerTag: null },
                { id: "302", name: "Prashant Kumar Mishra", roleRaw: "Fast Bowler", specs: [], basePrice: 2000000, city: "Patna", age: 27, serialNo: 14, portrait: "/assets/players/top-2.png", gender: "male", status: "sold", soldToTeamId: "1", soldPrice: 195000000, achievements: "", categoryName: "Marquee", playerTag: null },
                { id: "303", name: "Devendra Pratap Narayan", roleRaw: "All-Rounder", specs: [], basePrice: 1500000, city: "Gorakhpur", age: 28, serialNo: 22, portrait: "/assets/players/top-3.png", gender: "male", status: "sold", soldToTeamId: "3", soldPrice: 162500000, achievements: "", categoryName: "A+", playerTag: null },
                { id: "304", name: "Kabir Malhotra", roleRaw: "Leg Spinner", specs: [], basePrice: 1000000, city: "Agra", age: 25, serialNo: 31, portrait: "/assets/players/top-4.png", gender: "male", status: "sold", soldToTeamId: "2", soldPrice: 140000000, achievements: "", categoryName: "A", playerTag: null },
                { id: "305", name: "Harshvardhan Tiwari", roleRaw: "Wicketkeeper", specs: [], basePrice: 1000000, city: "Varanasi", age: 21, serialNo: 44, portrait: "", gender: "male", status: "sold", soldToTeamId: "7", soldPrice: 112500000, achievements: "", categoryName: "B", playerTag: null },
              ];

  return {
    state: {
      currentBid: isUnsold ? 2000000 : 12500000,
      isBidding: derivedState === "bidding",
      countdown: isUrgency ? 4 : 12,
      teams,
      players: isPlayerPool
        ? poolRoster
        : isTopSold
          ? topSoldPreviewPlayers
          : isMidAuction
            ? [{ ...player, status: "sold", soldPrice: 12500000, soldToTeamId: "1" }]
            : [player],
      log: [
        { id: "b1", type: "BID", amount: 12500000, teamId: "1" },
        { id: "b2", type: "BID", amount: 12000000, teamId: "2" },
        { id: "b3", type: "BID", amount: 11500000, teamId: "1" },
      ],
      lastSold: null,
    },
    currentPlayer:
      mode === "playerPoolPinned"
        ? poolRoster[14]!
        : isIdle || isMidAuction || isAwaitingNext || isPausedNoPlayer || isTeamPurse || isPlayerPool || isTopSold
          ? null
          : player,
    leadingTeam: isUnsold || isDeferred || isAwaitingNext || isPaused || isPausedNoPlayer || isBreak || isBreakDefault || isTeamPurse || isTopSold ? null : leadingTeam,
    hasTeamBid: !isUnsold && !isIdle && !isMidAuction && !isDeferred && !isAwaitingNext && !isTeamPurse && !isTopSold,
    remaining: 101,
    totalPlayers: 120,
    derivedState,
    currentBidLabel: isUnsold ? "₹20 Lakh" : "₹1.25 Cr",
    basePriceLabel: "₹20 Lakh",
    nextMinLabel: "₹1.30 Cr",
    incrementLabel: "₹5 Lakh",
    ladder: [
      { id: "b1", team: CONTROLLED_TEAMS[0]!, amount: 12500000, amountLabel: "₹1.25 Cr" },
      { id: "b2", team: CONTROLLED_TEAMS[1]!, amount: 12000000, amountLabel: "₹1.20 Cr" },
      { id: "b3", team: CONTROLLED_TEAMS[0]!, amount: 11500000, amountLabel: "₹1.15 Cr" },
    ],
    uniqueBidders: 4,
    tournament: {
      id: 0,
      auctionCode: "PREVIEW",
      name: "BidWar Premier Cricket League",
      organizer: "BidWar Dev Preview",
      venue: "Aam Bagh Ground",
      date: "2026-12-10",
      logoUrl: null,
      auctionUnit: "rupee",
      isTrial: false,
      featuresJson: { ledDesignSystem: "ipl-style" },
    },
    roleLabel: "All-Rounder",
    sponsors: isBreakDefault
      ? []
      : [
          { name: "BPL", type: "Title Sponsor", logoUrl: "", tier: "title" },
          { name: "JIO BP PETROL PUMP & ENERGY", type: "Associate Partner", logoUrl: "", tier: "co_sponsor" },
          { name: "RAJEEV STORES", type: "Jersey Sponsor", logoUrl: "", tier: "normal" },
        ],
    branding: null,
    banner: { enabled: false, url: null, fit: "cover" },
    lastOutcome: isSold
      ? {
          type: "sold",
          playerId: 42,
          playerName: player.name,
          teamId: 1,
          teamName: leadingTeam.name,
          amount: 12500000,
          photoUrl: player.portrait,
          teamColor: leadingTeam.color,
        }
      : isUnsold
        ? {
            type: "unsold",
            playerId: 42,
            playerName: player.name,
            photoUrl: player.portrait,
          }
        : isDeferred
          ? {
              type: "deferred",
              playerId: 42,
              playerName: player.name,
            }
          : isAwaitingNext
            ? {
                type: "sold",
                playerId: 41,
                playerName: "Previous Sold Player",
                teamId: 2,
                teamName: "PNU Strikers",
                amount: 9500000,
              }
            : null,
    toast: null,
    purseBooster: null,
    purseBoosterOverlay: null,
    wheel: { active: false, spinning: false, items: [], winner: null },
    breakInfo: {
      active: isBreak || isBreakDefault,
      endsAt: null,
      secondsLeft: 285,
      type: "break",
      message: isBreakDefault ? null : "Tea & Refreshments — Back at 4:15 PM",
    },
    pausedSeconds: isPaused || isPausedNoPlayer ? 45 : null,
    auctionStatus: "active",
    teamPurseViewActive: false,
    displayOverlay: isPlayerPool ? "player_wise" : null,
    displayPlayerFilter: isPlayerPool ? poolFilter : null,
    playerFilterLabel: isPlayerPool ? poolLabel : "All Players",
    teamSquads: [],
    filteredPlayers: isPlayerPool ? filteredPool : [CONTROLLED_PLAYER],
    topSoldPlayers: [],
    timerCeiling: 15,
    minimumBid: 2000000,
    randomPlayerReveal: null,
    loading: false,
    error: null,
    connectionStatus: "connected",
  };
}

/** DEV-only controlled auction preview for IPL Style Main & Side LED verification. */
export default function IplLedPreviewPage() {
  const search = useSearch();
  const { mode, portrait, teamCount, surface } = useMemo(() => {
    try {
      const p = new URLSearchParams(search);
      const rawTeams = p.get("teams");
      const parsedTeams = rawTeams ? parseInt(rawTeams, 10) : null;
      return {
        mode: p.get("state") || "bidding",
        portrait: p.get("portrait"),
        teamCount: parsedTeams && !Number.isNaN(parsedTeams) ? parsedTeams : null,
        surface: p.get("surface") || "main",
      };
    } catch {
      return { mode: "bidding", portrait: null, teamCount: null, surface: "main" };
    }
  }, [search]);

  useEffect(() => {
    loadDisplayFonts();
  }, []);

  const view = useMemo(() => {
    const base = buildControlledLedView(mode, portrait, teamCount);
    if (surface === "sideSponsors") {
      if (mode === "sponsorsEmpty") {
        return { ...base, sponsors: [] };
      }
      if (mode === "sponsorsSingle") {
        return { ...base, sponsors: base.sponsors.slice(0, 1) };
      }
      return base;
    }
    if (surface !== "side") return base;
    if (mode === "sideSparse") {
      return {
        ...base,
        roleLabel: "Player",
        currentPlayer: {
          ...CONTROLLED_PLAYER,
          name: "Aarav Singh",
          roleRaw: "Player",
          specs: [],
          city: "",
          age: 0,
          portrait: "",
          categoryName: null,
          playerTag: null,
          achievements: "",
        },
      };
    }
    if (mode === "sideLongNoHistory") {
      return {
        ...base,
        roleLabel: "Opening Batsman",
        currentPlayer: {
          ...CONTROLLED_PLAYER,
          name: "Siddharth Rajagopalachariar Venkataraman",
          roleRaw: "Opening Batsman",
          specs: [
            { label: "Batting Hand", value: "Left Hand" },
            { label: "Bowling Style", value: "Right Arm Off Spin" },
            { label: "Experience", value: "Ranji Trophy" },
          ],
          city: "Thiruvananthapuram",
          age: 24,
          portrait: "",
          categoryName: "Marquee",
          achievements: "",
        },
      };
    }
    if (mode === "sideFullCareer") {
      return {
        ...base,
        roleLabel: "All-Rounder",
        currentPlayer: {
          ...CONTROLLED_PLAYER,
          name: "Rohan Deshmukh",
          roleRaw: "All-Rounder",
          jerseyNumber: "18",
          achievements:
            "Player of the Series — Varanasi Premier League 2025; Highest Strike Rate (168.4) in Knockouts\nHat-trick vs Lucknow Super Giants",
        },
      };
    }
    return base;
  }, [mode, portrait, teamCount, surface]);

  if (surface === "sideSponsors") {
    const previewIndex =
      mode === "sponsorCo" ? 1 : mode === "sponsorNormal" ? 2 : 0;
    return (
      <BroadcastCanvasProvider initialPreview={parseBroadcastCanvasPreview(search)}>
        <DisplayViewport>
          <StageThemeProvider initialTheme={IPL_STYLE_DISPLAY_THEME}>
            <IplSideSponsorStage
              view={view}
              tournamentId={0}
              previewIndex={previewIndex}
            />
          </StageThemeProvider>
        </DisplayViewport>
      </BroadcastCanvasProvider>
    );
  }

  if (surface === "side") {
    const previewCareerProfile: GlobalCricketPlayerProfile | null =
      mode === "sideFullCareer"
        ? {
            globalPlayer: { id: "gp_42", name: "Rohan Deshmukh", city: "Varanasi" },
            careerStats: {
              matches: 38,
              runs: 1284,
              wickets: 29,
              battingAverage: 41.4,
              strikeRate: 152.8,
              economy: 6.94,
            },
            manOfTheMatchCount: 6,
            tournaments: [
              { id: 1, name: "Varanasi Premier League 2025" },
              { id: 2, name: "Purvanchal T20 Cup 2024" },
              { id: 3, name: "UP Champions Trophy 2024" },
            ],
          }
        : null;

    const previewAuctionHistory: PlayerAuctionHistorySummary | null =
      mode === "sideFullCareer"
        ? {
            records: [
              {
                tournamentId: 1,
                tournamentName: "Varanasi Premier League 2025",
                tournamentStatus: "completed",
                soldPrice: 18500000,
                buyingTeamName: "Lucknow Super Giants",
                buyingTeamColor: "#06B6D4",
                isTop5: true,
                auctionUnit: "inr",
              },
              {
                tournamentId: 2,
                tournamentName: "Purvanchal T20 Cup 2024",
                tournamentStatus: "completed",
                soldPrice: 12000000,
                buyingTeamName: "Royal Challengers of Varanasi & Purvanchal",
                buyingTeamColor: "#8B5CF6",
                isTop5: false,
                auctionUnit: "inr",
              },
            ],
            totalSoldAppearances: 2,
            bestSoldRecord: null,
            lastSoldRecord: null,
            hasTop5Badge: true,
            isBestTop5: true,
          }
        : null;

    return (
      <BroadcastCanvasProvider initialPreview={parseBroadcastCanvasPreview(search)}>
        <DisplayViewport>
          <StageThemeProvider initialTheme={IPL_STYLE_DISPLAY_THEME}>
            <IplSidePlayerStage
              view={view}
              previewCareerProfile={previewCareerProfile}
              previewAuctionHistory={previewAuctionHistory}
            />
          </StageThemeProvider>
        </DisplayViewport>
      </BroadcastCanvasProvider>
    );
  }

  return (
    <DisplayStageViewport>
      <StageThemeProvider initialTheme={IPL_STYLE_DISPLAY_THEME}>
        <IplStageContent view={view} tournamentId={0} />
      </StageThemeProvider>
    </DisplayStageViewport>
  );
}
