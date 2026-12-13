import { memo, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { Award, History, Sparkles, Trophy, User, UserRound } from "lucide-react";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import type { LedPlayer, LedView } from "@/lib/led-view/types";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { formatLedDateDDMMYYYY } from "@/lib/led-view/format-led-date";
import { cldUrl } from "@/lib/cloudinary";
import { getGlobalCricketPlayerProfile, type GlobalCricketPlayerProfile } from "@/lib/scoring-api";
import {
  usePlayerAuctionHistory,
  type PlayerAuctionHistorySummary,
} from "@/components/player-auction-history";
import { TrialLicenseBadge } from "@/components/trial-license-badge";
import { useStageTheme } from "../../v1/StageThemeProvider";
import { LedTopBrandMark } from "../../v1/led-top-brand-mark";
import { PortraitPlayerTagBadge, resolvePortraitPlayerTag } from "../../v1/portrait-player-tag";
import { IplOrangeWave } from "../../ipl/IplOrangeWave";
import { DisplayCanvas } from "../../broadcast-canvas";
import { SideStageFrame } from "../SideStageFrame";
import { SideBreakBadge, sidePanelShowsStatusBadge } from "../SideBreakBadge";
import {
  resolveNonGenericRole,
  resolveSideAuctionHistoryRows,
  resolveSideCareerMetrics,
  resolveSideHighlights,
  resolveSidePlayerSpecs,
} from "./side-player-intelligence";

const SIDE_CHAMFER_LG =
  "polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)";
const SIDE_CHAMFER_SM =
  "polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)";

function IplSideHybridFrame({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`relative p-[2.5px] min-h-0 min-w-0 shadow-[0_14px_34px_rgba(2,1,16,0.65)] ${className}`}
      style={{
        clipPath: SIDE_CHAMFER_LG,
        background:
          "linear-gradient(135deg, #F1F5F9 0%, #94A3B8 28%, #E2E8F0 52%, #475569 78%, #CBD5E1 100%)",
        ...style,
      }}
    >
      <div
        className="h-full w-full min-h-0 min-w-0 p-[2px]"
        style={{
          clipPath: SIDE_CHAMFER_LG,
          background:
            "linear-gradient(145deg, rgba(56, 189, 248, 0.85) 0%, rgba(29, 78, 216, 0.92) 50%, rgba(56, 189, 248, 0.68) 100%)",
        }}
      >
        <div
          className="relative h-full w-full min-h-0 min-w-0 overflow-hidden"
          style={{
            clipPath: SIDE_CHAMFER_LG,
            background:
              "linear-gradient(165deg, rgba(12, 22, 72, 0.62) 0%, rgba(6, 11, 36, 0.78) 100%)",
            boxShadow:
              "inset 0 1px 0 rgba(255, 255, 255, 0.2), inset 0 0 24px rgba(37, 99, 235, 0.24)",
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function SectionHeading({
  title,
  rightBadge,
}: {
  title: string;
  rightBadge?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 mb-3.5 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <IplOrangeWave variant="deck-accent" className="w-[54px] h-[14px] shrink-0" />
        <div
          role="heading"
          aria-level={2}
          className="font-['Space_Grotesk'] text-[20px] font-extrabold uppercase tracking-[0.14em] !text-[#F8FAFC] truncate"
          style={{ color: "#F8FAFC" }}
        >
          {title}
        </div>
      </div>
      {rightBadge}
    </div>
  );
}

function playerMonogram(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "BW";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function PortraitBox({
  player,
  photoFailed,
  onPhotoError,
  className,
}: {
  player: LedPlayer;
  photoFailed: boolean;
  onPhotoError: () => void;
  className: string;
}) {
  const showPhoto = hasUsablePortrait(player.portrait) && !photoFailed;
  const FallbackIcon = player.gender === "female" ? UserRound : User;

  return (
    <div
      className={`relative p-[2.5px] shrink-0 ${className}`}
      style={{
        clipPath: SIDE_CHAMFER_SM,
        background:
          "linear-gradient(135deg, #ECFCCB 0%, #A3E635 45%, #38BDF8 100%)",
        boxShadow: "0 14px 30px rgba(2, 6, 23, 0.65)",
      }}
    >
      <div
        className="relative h-full w-full overflow-hidden flex items-center justify-center"
        style={{
          clipPath: SIDE_CHAMFER_SM,
          background:
            "radial-gradient(circle at 50% 34%, rgba(37, 99, 235, 0.42) 0%, rgba(6, 11, 36, 0.96) 80%)",
        }}
      >
        {showPhoto ? (
          <>
            <img
              src={cldUrl(player.portrait, "playerCard")}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover scale-110 blur-2xl opacity-30"
            />
            <img
              src={cldUrl(player.portrait, "playerCard")}
              alt={player.name}
              onError={onPhotoError}
              className="relative z-10 h-full w-full object-cover object-[center_15%]"
            />
          </>
        ) : (
          <div className="relative flex flex-col items-center justify-center gap-2 text-center px-4">
            <FallbackIcon
              className="h-[110px] w-[110px] text-sky-300/25"
              strokeWidth={1.2}
            />
            <div className="font-['Barlow_Condensed'] text-[64px] font-extrabold tracking-[0.06em] text-[#A3E635] leading-none">
              {playerMonogram(player.name)}
            </div>
          </div>
        )}

        <div
          className="absolute top-3 left-3 z-20 px-3 py-1 bg-[#060B24]/92 border-l-[3px] font-mono text-[17px] font-extrabold tabular-nums"
          style={{
            borderLeftColor: "#A3E635",
            color: "#A3E635",
            clipPath: SIDE_CHAMFER_SM,
          }}
        >
          LOT #{String(player.serialNo).padStart(3, "0")}
        </div>
      </div>
    </div>
  );
}

function resolveStatusPill(view: LedView): {
  label: string;
  bg: string;
  border: string;
  text: string;
  pulse?: boolean;
} {
  if (view.derivedState === "sold") {
    return { label: "SOLD", bg: "#A3E635", border: "#D9F99D", text: "#060B24" };
  }
  if (view.derivedState === "unsold") {
    return { label: "UNSOLD", bg: "#EF4444", border: "#FCA5A5", text: "#FFFFFF" };
  }
  if (view.derivedState === "paused") {
    return { label: "PAUSED", bg: "#D97706", border: "#FDE68A", text: "#060B24" };
  }
  if (view.state.isBidding && view.derivedState === "bidding") {
    return {
      label: "LIVE BIDDING",
      bg: "#DC2626",
      border: "#FCA5A5",
      text: "#FFFFFF",
      pulse: true,
    };
  }
  if (view.currentPlayer) {
    return { label: "ON STAGE", bg: "#A3E635", border: "#D9F99D", text: "#060B24" };
  }
  return {
    label: view.auctionStatus === "active" ? "ON DECK" : "STANDBY",
    bg: "#A3E635",
    border: "#D9F99D",
    text: "#060B24",
  };
}

function IplSideTopRail({ view }: { view: LedView }) {
  const { tournament, remaining, totalPlayers } = view;
  const pill = resolveStatusPill(view);
  const metaLine = [tournament.venue, formatLedDateDDMMYYYY(tournament.date)]
    .filter(Boolean)
    .join(" • ");

  return (
    <header
      className="relative z-10 flex h-[108px] shrink-0 items-center justify-between gap-4 px-[44px] border-b-2 border-[#60A5FA]/55 shadow-[0_6px_22px_rgba(2,1,16,0.55)] overflow-hidden"
      style={{
        background:
          "linear-gradient(90deg, rgba(16, 28, 86, 0.95) 0%, rgba(8, 13, 44, 0.97) 50%, rgba(16, 28, 86, 0.95) 100%)",
      }}
    >
      <IplOrangeWave
        variant="header-ribbon"
        className="absolute left-0 bottom-0 h-[14px] w-[520px] opacity-95 z-0"
      />

      <div className="relative z-10 flex items-center gap-3.5 min-w-0 flex-1">
        {tournament.logoUrl ? (
          <img
            src={cldUrl(tournament.logoUrl, "teamLogo")}
            alt={tournament.name}
            className="h-[62px] w-[62px] shrink-0 rounded-md object-contain bg-white p-1 border border-slate-300/65"
          />
        ) : (
          <div className="h-[62px] w-[62px] shrink-0 rounded-md bg-white text-[#060B24] font-['Barlow_Condensed'] font-extrabold text-[24px] flex items-center justify-center border border-slate-300/65">
            {tournament.name.slice(0, 3).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <div className="font-['Barlow_Condensed'] text-[34px] font-extrabold uppercase tracking-[0.03em] text-[#F8FAFC] truncate leading-none">
            {tournament.name}
          </div>
          {metaLine && (
            <div className="font-['Space_Grotesk'] text-[15px] font-semibold text-slate-300/85 truncate mt-1">
              {metaLine}
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-3 shrink-0">
        {tournament.isTrial && <TrialLicenseBadge />}
        <div
          className="flex items-center gap-2 px-4 py-2 border font-['Space_Grotesk'] text-[17px] font-extrabold uppercase tracking-[0.1em]"
          style={{
            backgroundColor: pill.bg,
            borderColor: pill.border,
            color: pill.text,
            clipPath: SIDE_CHAMFER_SM,
          }}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full shrink-0 ${pill.pulse ? "bg-white animate-pulse" : ""}`}
            style={{ backgroundColor: pill.pulse ? "#FFFFFF" : pill.text }}
          />
          <span>{pill.label}</span>
        </div>

        <div
          className="flex items-center gap-2 px-4 py-2 bg-[#1E1B6E]/85 border border-slate-300/45 font-mono text-[18px] font-bold tabular-nums text-white"
          style={{ clipPath: SIDE_CHAMFER_SM }}
        >
          <span className="text-slate-300 font-['Space_Grotesk'] text-[14px] tracking-wider">
            POOL
          </span>
          <span style={{ color: "var(--accent, #A3E635)" }}>{remaining}</span>
          <span className="text-slate-400">/ {totalPlayers}</span>
        </div>
      </div>
    </header>
  );
}

function IplSideIdleCard({ view }: { view: LedView }) {
  const { tournament, state, remaining, totalPlayers } = view;
  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);
  const isLive = view.auctionStatus === "active";
  const totalPurseLeft = state.teams.reduce((sum, t) => sum + (t.purse ?? 0), 0);

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-[48px] py-[40px]">
      <IplSideHybridFrame className="w-full">
        <div className="relative px-[48px] py-[68px] text-center overflow-hidden">
          <IplOrangeWave
            variant="outcome-sweep"
            className="absolute right-0 bottom-0 h-[160px] w-[72%] opacity-65 z-0"
          />
          <div className="relative z-10 flex flex-col items-center">
            <div
              className="inline-flex items-center gap-3 px-6 py-2 font-['Space_Grotesk'] text-[20px] font-extrabold uppercase tracking-[0.14em] mb-6"
              style={{
                backgroundColor: "var(--accent, #A3E635)",
                color: "#060B24",
                clipPath: SIDE_CHAMFER_SM,
              }}
            >
              {isLive ? "Auction Live · On Deck" : "Player Profile Stage"}
            </div>

            <div
              role="heading"
              aria-level={1}
              className="font-['Barlow_Condensed'] text-[78px] font-extrabold uppercase tracking-[0.02em] !text-[#F8FAFC] leading-none"
              style={{ color: "#F8FAFC" }}
            >
              {isLive ? "Next Player Stepping Up" : "Awaiting Player Selection"}
            </div>

            <p className="font-['Space_Grotesk'] text-[24px] font-semibold text-slate-300 mt-4">
              {isLive
                ? "Player profile, career intelligence & specifications will appear here"
                : "Tournament ready for live auction broadcast"}
            </p>

            <div className="grid grid-cols-3 gap-5 w-full mt-12">
              <div
                className="px-5 py-5 bg-[#060B24]/85 border-t-2"
                style={{ borderTopColor: "#A3E635", clipPath: SIDE_CHAMFER_SM }}
              >
                <div className="font-['Barlow_Condensed'] text-[46px] font-extrabold text-[#F8FAFC] tabular-nums leading-none">
                  {remaining} / {totalPlayers}
                </div>
                <div className="font-['Space_Grotesk'] text-[16px] font-bold uppercase tracking-[0.1em] text-slate-300 mt-2">
                  Remaining Pool
                </div>
              </div>
              <div
                className="px-5 py-5 bg-[#060B24]/85 border-t-2"
                style={{ borderTopColor: "#A3E635", clipPath: SIDE_CHAMFER_SM }}
              >
                <div className="font-['Barlow_Condensed'] text-[46px] font-extrabold text-[#F8FAFC] tabular-nums leading-none">
                  {state.teams.length}
                </div>
                <div className="font-['Space_Grotesk'] text-[16px] font-bold uppercase tracking-[0.1em] text-slate-300 mt-2">
                  Franchises
                </div>
              </div>
              <div
                className="px-5 py-5 bg-[#060B24]/85 border-t-2"
                style={{ borderTopColor: "#A3E635", clipPath: SIDE_CHAMFER_SM }}
              >
                <div className="font-['Barlow_Condensed'] text-[44px] font-extrabold text-[#A3E635] tabular-nums leading-none whitespace-nowrap">
                  {formatAuctionAmount(totalPurseLeft, auctionUnit)}
                </div>
                <div className="font-['Space_Grotesk'] text-[16px] font-bold uppercase tracking-[0.1em] text-slate-300 mt-2">
                  Purse Pool
                </div>
              </div>
            </div>
          </div>
        </div>
      </IplSideHybridFrame>
    </div>
  );
}

/**
 * IPL STYLE SIDE LED — PLAYER PROFILE & CAREER INTELLIGENCE (1080×1920).
 * Adaptive broadcast composition:
 * - When career stats / history / highlights exist: 3-zone (Identity + Specs + Career Intelligence).
 * - When history is unavailable: expands Hero Portrait & Specs with a sleek debut footer strip (no empty panels).
 */
export const IplSidePlayerStage = memo(function IplSidePlayerStage({
  view,
  previewCareerProfile,
  previewAuctionHistory,
}: {
  view: LedView;
  previewCareerProfile?: GlobalCricketPlayerProfile | null;
  previewAuctionHistory?: PlayerAuctionHistorySummary | null;
}) {
  const { theme } = useStageTheme();
  const shouldReduceMotion = useReducedMotion();
  const styleVars = theme.vars as unknown as CSSProperties;
  const patternImage = theme.vars["--led-pattern-image"];

  const {
    currentPlayer,
    roleLabel,
    basePriceLabel,
    currentBidLabel,
    leadingTeam,
    lastOutcome,
    state,
    tournament,
    branding,
    derivedState,
    hasTeamBid,
  } = view;

  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [currentPlayer?.id, currentPlayer?.portrait]);

  const numericPlayerId = currentPlayer ? parseInt(currentPlayer.id, 10) : NaN;
  const { data: fetchedAuctionHistory } = usePlayerAuctionHistory({
    tournamentId: tournament.id ?? 0,
    playerId: Number.isFinite(numericPlayerId) ? numericPlayerId : null,
    globalPlayerId: currentPlayer?.globalPlayerId ?? null,
    enabled: previewAuctionHistory === undefined && Boolean(currentPlayer && tournament.id),
  });
  const auctionHistory =
    previewAuctionHistory !== undefined ? previewAuctionHistory : fetchedAuctionHistory;

  const globalPlayerId = currentPlayer?.globalPlayerId?.trim() || null;
  const { data: fetchedCricketProfile } = useQuery({
    queryKey: ["side-led-cricket-profile", globalPlayerId],
    queryFn: () => getGlobalCricketPlayerProfile(globalPlayerId!),
    enabled: previewCareerProfile === undefined && Boolean(globalPlayerId),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const cricketProfile =
    previewCareerProfile !== undefined ? previewCareerProfile : fetchedCricketProfile;

  const specs = useMemo(
    () => (currentPlayer ? resolveSidePlayerSpecs(currentPlayer) : []),
    [currentPlayer],
  );
  const careerMetrics = useMemo(
    () => resolveSideCareerMetrics(cricketProfile),
    [cricketProfile],
  );
  const historyRows = useMemo(
    () => resolveSideAuctionHistoryRows(auctionHistory, tournament.auctionUnit),
    [auctionHistory, tournament.auctionUnit],
  );
  const highlights = useMemo(
    () => resolveSideHighlights(currentPlayer?.achievements),
    [currentPlayer?.achievements],
  );

  const pastTournaments = useMemo(
    () =>
      (cricketProfile?.tournaments ?? [])
        .filter((t) => t.id !== tournament.id)
        .slice(0, 4),
    [cricketProfile?.tournaments, tournament.id],
  );

  const hasCareerIntelligence = Boolean(
    careerMetrics ||
      historyRows.length > 0 ||
      pastTournaments.length > 0 ||
      highlights.length > 0,
  );

  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);
  const isSold = derivedState === "sold";
  const isUnsold = derivedState === "unsold";
  const soldTeamName = lastOutcome?.teamName ?? leadingTeam?.name ?? null;
  const soldTeamColor = lastOutcome?.teamColor ?? leadingTeam?.color ?? "#A3E635";
  const soldAmountLabel =
    lastOutcome?.amount != null && lastOutcome.amount > 0
      ? formatAuctionAmount(lastOutcome.amount, auctionUnit)
      : currentBidLabel;

  const nonGenericRole = resolveNonGenericRole(roleLabel || currentPlayer?.roleRaw);
  const playerTag = resolvePortraitPlayerTag(currentPlayer?.playerTag);

  const motionProps = (delay = 0) =>
    shouldReduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  const renderAuctionStrip = () => (
    <div
      className="grid grid-cols-2 gap-4 px-5 py-4 bg-[#060B24]/90 border border-slate-300/30"
      style={{ clipPath: SIDE_CHAMFER_SM }}
    >
      <div className="min-w-0">
        <div className="font-['Space_Grotesk'] text-[14px] font-bold uppercase tracking-[0.12em] text-slate-400">
          Base Price
        </div>
        <div className="font-['Barlow_Condensed'] text-[36px] font-extrabold text-[#F8FAFC] tabular-nums leading-none mt-1 whitespace-nowrap">
          {basePriceLabel}
        </div>
      </div>

      <div className="min-w-0 border-l border-white/15 pl-4">
        {isSold && soldTeamName ? (
          <>
            <div
              className="font-['Space_Grotesk'] text-[14px] font-extrabold uppercase tracking-[0.12em] truncate"
              style={{ color: soldTeamColor }}
            >
              Sold To · {soldTeamName}
            </div>
            <div className="font-['Barlow_Condensed'] text-[36px] font-extrabold text-[#A3E635] tabular-nums leading-none mt-1 whitespace-nowrap">
              {soldAmountLabel}
            </div>
          </>
        ) : hasTeamBid && leadingTeam && state.currentBid > 0 ? (
          <>
            <div className="font-['Space_Grotesk'] text-[14px] font-extrabold uppercase tracking-[0.12em] text-[#A3E635] truncate">
              Leading · {leadingTeam.short}
            </div>
            <div className="font-['Barlow_Condensed'] text-[36px] font-extrabold text-[#A3E635] tabular-nums leading-none mt-1 whitespace-nowrap">
              {currentBidLabel}
            </div>
          </>
        ) : (
          <>
            <div className="font-['Space_Grotesk'] text-[14px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Auction Status
            </div>
            <div className="font-['Barlow_Condensed'] text-[34px] font-extrabold text-sky-300 uppercase leading-none mt-1 truncate">
              {isUnsold ? "Unsold" : state.isBidding ? "Bidding Open" : "On Stage"}
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <DisplayCanvas>
      <SideStageFrame variant="viewport">
        <div
          className="relative flex h-full w-full flex-col overflow-hidden"
          style={{
            ...styleVars,
            backgroundColor: "#060B24",
            backgroundImage:
              "radial-gradient(ellipse 95% 70% at 50% 24%, #13256B 0%, #0B1442 52%, #060B24 100%)",
            color: "#F8FAFC",
          }}
        >
          {/* Stadium Floodlights */}
          <div
            aria-hidden="true"
            className="ipl-stadium-floodlights pointer-events-none absolute inset-0"
            style={{
              background: [
                "radial-gradient(ellipse 56% 36% at 14% 0%, rgba(56, 189, 248, 0.24) 0%, rgba(37, 99, 235, 0.08) 45%, transparent 72%)",
                "radial-gradient(ellipse 56% 36% at 86% 0%, rgba(59, 130, 246, 0.26) 0%, rgba(37, 99, 235, 0.08) 45%, transparent 72%)",
                "radial-gradient(ellipse 68% 28% at 50% 100%, rgba(249, 115, 22, 0.12) 0%, transparent 68%)",
              ].join(", "),
            }}
          />

          {/* Broadcast Texture C + Ambient Sweep */}
          {patternImage ? (
            <>
              <div
                aria-hidden="true"
                className="ipl-signature-texture"
                style={{
                  backgroundImage: patternImage,
                  backgroundRepeat: "repeat",
                  backgroundSize: theme.vars["--led-pattern-size"] ?? "240px 240px",
                  opacity: theme.vars["--led-pattern-opacity"] ?? "1",
                }}
              />
              <div aria-hidden="true" className="ipl-signature-sweep" />
            </>
          ) : null}

          <IplSideTopRail view={view} />

          {!currentPlayer ? (
            <IplSideIdleCard view={view} />
          ) : hasCareerIntelligence ? (
            /* ── FULL 3-ZONE BROADCAST PROFILE (Identity + Specs + Career Intelligence) ── */
            <main
              key={currentPlayer.id}
              className="relative z-10 flex flex-1 min-h-0 flex-col gap-[20px] px-[44px] py-[24px] overflow-hidden"
            >
              {/* ZONE A — PLAYER IDENTITY (~30%) */}
              <motion.section {...motionProps(0)} className="shrink-0">
                <IplSideHybridFrame>
                  <div className="relative grid grid-cols-[290px_1fr] gap-[26px] p-[22px] overflow-hidden">
                    <IplOrangeWave
                      variant="nameplate-arc"
                      className="absolute right-0 bottom-0 h-[160px] w-[52%] opacity-75 z-0"
                    />

                    <PortraitBox
                      player={currentPlayer}
                      photoFailed={photoFailed}
                      onPhotoError={() => setPhotoFailed(true)}
                      className="h-[350px] w-[290px] z-10"
                    />

                    <div className="relative z-10 flex flex-col justify-between min-w-0">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5 mb-2.5">
                          {currentPlayer.categoryName && (
                            <span
                              className="px-3.5 py-1 bg-[#A3E635] text-[#060B24] font-['Space_Grotesk'] text-[16px] font-extrabold uppercase tracking-[0.1em]"
                              style={{ clipPath: SIDE_CHAMFER_SM }}
                            >
                              {currentPlayer.categoryName}
                            </span>
                          )}
                          {playerTag && <PortraitPlayerTagBadge tag={playerTag} />}
                        </div>

                        <div
                          role="heading"
                          aria-level={1}
                          className={`font-['Barlow_Condensed'] font-extrabold uppercase tracking-[0.02em] leading-[0.94] !text-[#F8FAFC] line-clamp-2 ${
                            currentPlayer.name.length > 28
                              ? "text-[50px]"
                              : currentPlayer.name.length > 20
                                ? "text-[58px]"
                                : "text-[68px]"
                          }`}
                          style={{ color: "#F8FAFC" }}
                        >
                          {currentPlayer.name}
                        </div>

                        {(nonGenericRole || currentPlayer.city) && (
                          <p className="font-['Space_Grotesk'] text-[22px] font-bold uppercase tracking-[0.08em] text-sky-300 mt-2.5 truncate">
                            {[nonGenericRole, currentPlayer.city].filter(Boolean).join(" • ")}
                          </p>
                        )}
                      </div>

                      <div className="mt-4">{renderAuctionStrip()}</div>
                    </div>
                  </div>
                </IplSideHybridFrame>
              </motion.section>

              {/* ZONE B — PLAYER SPECIFICATIONS (~25%) */}
              {specs.length > 0 && (
                <motion.section {...motionProps(0.06)} className="shrink-0">
                  <IplSideHybridFrame>
                    <div className="px-[24px] py-[20px]">
                      <SectionHeading title="Player Specifications" />
                      <div
                        className={`grid gap-3.5 ${
                          specs.length === 1 ? "grid-cols-1" : "grid-cols-2"
                        }`}
                      >
                        {specs.slice(0, 6).map((spec) => (
                          <div
                            key={spec.id}
                            className="px-4 py-3 bg-[#060B24]/84 border border-blue-400/30 min-w-0"
                            style={{ clipPath: SIDE_CHAMFER_SM }}
                          >
                            <div className="font-['Space_Grotesk'] text-[14px] font-bold uppercase tracking-[0.12em] text-slate-300 truncate">
                              {spec.label}
                            </div>
                            <div
                              className="font-['Barlow_Condensed'] text-[28px] font-extrabold uppercase leading-[1.1] mt-1 line-clamp-2"
                              style={{ color: "#F8FAFC" }}
                            >
                              {spec.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </IplSideHybridFrame>
                </motion.section>
              )}

              {/* ZONE C — CAREER INTELLIGENCE (~40%) */}
              <motion.section {...motionProps(0.12)} className="min-h-0 flex-1 flex flex-col">
                <IplSideHybridFrame className="flex-1">
                  <div className="flex h-full flex-col justify-between gap-4 px-[24px] py-[20px] overflow-hidden">
                    <div className="min-h-0 flex flex-col gap-4">
                      <SectionHeading
                        title="Career Intelligence"
                        rightBadge={
                          cricketProfile && cricketProfile.tournaments.length > 0 ? (
                            <span
                              className="px-3 py-1 bg-[#13256B]/90 border border-[#A3E635]/45 font-mono text-[15px] font-bold text-[#A3E635]"
                              style={{ clipPath: SIDE_CHAMFER_SM }}
                            >
                              {cricketProfile.tournaments.length}{" "}
                              {cricketProfile.tournaments.length === 1 ? "TOURNAMENT" : "TOURNAMENTS"}
                            </span>
                          ) : auctionHistory?.hasTop5Badge ? (
                            <span
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#A3E635] text-[#060B24] font-['Space_Grotesk'] text-[14px] font-extrabold uppercase tracking-[0.08em]"
                              style={{ clipPath: SIDE_CHAMFER_SM }}
                            >
                              <Trophy className="h-4 w-4" />
                              Past Top 5
                            </span>
                          ) : undefined
                        }
                      />

                      {careerMetrics && (
                        <div className="grid grid-cols-4 gap-3 shrink-0">
                          {careerMetrics.map((metric) => (
                            <div
                              key={metric.id}
                              className="px-3.5 py-3 bg-[#060B24]/86 border-t-2 min-w-0"
                              style={{
                                borderTopColor: metric.highlight ? "#A3E635" : "#38BDF8",
                                clipPath: SIDE_CHAMFER_SM,
                              }}
                            >
                              <div className="font-['Space_Grotesk'] text-[13px] font-bold uppercase tracking-[0.1em] text-slate-300 truncate">
                                {metric.label}
                              </div>
                              <div
                                className="font-['Barlow_Condensed'] text-[38px] font-extrabold tabular-nums leading-none mt-1.5 whitespace-nowrap"
                                style={{ color: metric.highlight ? "#A3E635" : "#F8FAFC" }}
                              >
                                {metric.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {historyRows.length > 0 ? (
                        <div className="flex flex-col gap-2.5 min-h-0">
                          {historyRows.slice(0, careerMetrics ? 2 : 4).map((row) => (
                            <div
                              key={row.id}
                              className="grid grid-cols-[1fr_auto] items-center gap-4 px-4 py-3 bg-[#060B24]/84 border border-slate-400/20"
                              style={{
                                borderLeft: `4px solid ${row.teamColor ?? "#38BDF8"}`,
                                clipPath: SIDE_CHAMFER_SM,
                              }}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className="font-['Barlow_Condensed'] text-[25px] font-extrabold uppercase leading-[1.12] line-clamp-2"
                                    style={{ color: "#F8FAFC" }}
                                  >
                                    {row.teamName}
                                  </span>
                                  {row.isTop5 && (
                                    <span className="px-2 py-0.5 bg-[#F97316] text-white font-['Space_Grotesk'] text-[12px] font-extrabold uppercase shrink-0">
                                      TOP 5
                                    </span>
                                  )}
                                </div>
                                <div className="font-['Space_Grotesk'] text-[15px] font-semibold text-slate-300 truncate mt-1">
                                  {row.tournamentName}
                                </div>
                              </div>
                              <div className="font-['Barlow_Condensed'] text-[32px] font-extrabold text-[#A3E635] tabular-nums whitespace-nowrap">
                                {row.soldPriceLabel}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : pastTournaments.length > 0 ? (
                        <div className="flex flex-wrap gap-2.5">
                          {pastTournaments.map((t) => (
                            <div
                              key={t.id}
                              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#060B24]/82 border border-blue-400/30 font-['Space_Grotesk'] text-[18px] font-bold text-[#F8FAFC]"
                              style={{ clipPath: SIDE_CHAMFER_SM }}
                            >
                              <History className="h-4 w-4 text-[#A3E635] shrink-0" />
                              <span className="truncate">{t.name}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {highlights.length > 0 && (
                      <div className="pt-3 border-t border-white/15 shrink-0">
                        <div className="flex items-center gap-2 mb-2">
                          <Award className="h-5 w-5 text-[#F97316] shrink-0" />
                          <span className="font-['Space_Grotesk'] text-[17px] font-extrabold uppercase tracking-[0.14em] text-[#F97316]">
                            Career Highlights
                          </span>
                        </div>
                        <div className="flex flex-col gap-2">
                          {highlights.map((item, idx) => (
                            <div
                              key={idx}
                              className="flex items-start gap-2.5 px-3.5 py-2 bg-[#060B24]/80 border-l-2 border-[#A3E635]"
                              style={{ clipPath: SIDE_CHAMFER_SM }}
                            >
                              <Sparkles className="h-4 w-4 text-[#A3E635] shrink-0 mt-1" />
                              <span className="font-['Space_Grotesk'] text-[18px] font-semibold text-slate-100 leading-snug line-clamp-2">
                                {item}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </IplSideHybridFrame>
              </motion.section>
            </main>
          ) : (
            /* ── PROFILE-FOCUSED ADAPTIVE LAYOUT (No giant empty career boxes!) ── */
            <main
              key={currentPlayer.id}
              className="relative z-10 flex flex-1 min-h-0 flex-col gap-[22px] px-[44px] py-[24px] overflow-hidden"
            >
              {/* ZONE A — EXPANDED HERO IDENTITY & PORTRAIT SPOTLIGHT */}
              <motion.section {...motionProps(0)} className="flex-1 min-h-0 flex flex-col">
                <IplSideHybridFrame className="flex-1">
                  <div className="relative flex h-full flex-col justify-between p-[28px] overflow-hidden">
                    <IplOrangeWave
                      variant="outcome-sweep"
                      className="absolute right-0 bottom-0 h-[210px] w-[72%] opacity-65 z-0"
                    />

                    <div className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-evenly gap-5 py-2">
                      <PortraitBox
                        player={currentPlayer}
                        photoFailed={photoFailed}
                        onPhotoError={() => setPhotoFailed(true)}
                        className={specs.length === 0 ? "h-[580px] w-[470px]" : "h-[500px] w-[410px]"}
                      />

                      <div className="w-full text-center px-2">
                        <div className="flex flex-wrap items-center justify-center gap-2.5 mb-3">
                          {currentPlayer.categoryName && (
                            <span
                              className="px-4 py-1 bg-[#A3E635] text-[#060B24] font-['Space_Grotesk'] text-[17px] font-extrabold uppercase tracking-[0.12em]"
                              style={{ clipPath: SIDE_CHAMFER_SM }}
                            >
                              {currentPlayer.categoryName}
                            </span>
                          )}
                          {playerTag && <PortraitPlayerTagBadge tag={playerTag} />}
                        </div>

                        <div
                          role="heading"
                          aria-level={1}
                          className={`font-['Barlow_Condensed'] font-extrabold uppercase tracking-[0.02em] leading-[0.96] !text-[#F8FAFC] line-clamp-2 px-2 ${
                            currentPlayer.name.length > 30
                              ? "text-[52px]"
                              : currentPlayer.name.length > 20
                                ? "text-[62px]"
                                : specs.length === 0
                                  ? "text-[84px]"
                                  : "text-[68px]"
                          }`}
                          style={{ color: "#F8FAFC" }}
                        >
                          {currentPlayer.name}
                        </div>

                        {(nonGenericRole || currentPlayer.city) && (
                          <p className="font-['Space_Grotesk'] text-[24px] font-bold uppercase tracking-[0.1em] text-sky-300 mt-3 truncate">
                            {[nonGenericRole, currentPlayer.city].filter(Boolean).join(" • ")}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="relative z-10 mt-5 shrink-0">{renderAuctionStrip()}</div>
                  </div>
                </IplSideHybridFrame>
              </motion.section>

              {/* ZONE B — PLAYER SPECIFICATIONS (When real specs exist) OR AUCTION CONTENDERS (When sparse) */}
              {specs.length > 0 ? (
                <motion.section {...motionProps(0.08)} className="shrink-0">
                  <IplSideHybridFrame>
                    <div className="px-[26px] py-[22px]">
                      <SectionHeading title="Player Specifications" />
                      <div
                        className={`grid gap-4 ${
                          specs.length === 1 ? "grid-cols-1" : "grid-cols-2"
                        }`}
                      >
                        {specs.slice(0, 6).map((spec) => (
                          <div
                            key={spec.id}
                            className="px-5 py-3.5 bg-[#060B24]/86 border border-blue-400/30 min-w-0"
                            style={{ clipPath: SIDE_CHAMFER_SM }}
                          >
                            <div className="font-['Space_Grotesk'] text-[15px] font-bold uppercase tracking-[0.12em] text-slate-300 truncate">
                              {spec.label}
                            </div>
                            <div
                              className="font-['Barlow_Condensed'] text-[30px] font-extrabold uppercase leading-[1.12] mt-1 line-clamp-2"
                              style={{ color: "#F8FAFC" }}
                            >
                              {spec.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </IplSideHybridFrame>
                </motion.section>
              ) : state.teams.length > 0 ? (
                <motion.section {...motionProps(0.08)} className="shrink-0">
                  <IplSideHybridFrame>
                    <div className="px-[26px] py-[20px]">
                      <SectionHeading
                        title="Eligible Contenders · Max Bid"
                        rightBadge={
                          <span className="font-mono text-[15px] font-bold text-[#A3E635]">
                            {state.teams.length} FRANCHISES
                          </span>
                        }
                      />
                      <div className="grid grid-cols-2 gap-3.5">
                        {state.teams
                          .slice()
                          .sort((a, b) => b.maxBidAllowed - a.maxBidAllowed)
                          .slice(0, 4)
                          .map((team) => (
                            <div
                              key={team.id}
                              className="flex items-center justify-between gap-3 px-4 py-3 bg-[#060B24]/86 border border-blue-400/25 min-w-0"
                              style={{
                                borderLeft: `4px solid ${team.color}`,
                                clipPath: SIDE_CHAMFER_SM,
                              }}
                            >
                              <div className="min-w-0">
                                <div className="font-['Barlow_Condensed'] text-[28px] font-extrabold text-[#F8FAFC] leading-none truncate">
                                  {team.short}
                                </div>
                                <div className="font-['Space_Grotesk'] text-[13px] font-semibold text-slate-300 truncate mt-1">
                                  {team.name}
                                </div>
                              </div>
                              <div className="font-['Barlow_Condensed'] text-[30px] font-extrabold text-[#A3E635] tabular-nums whitespace-nowrap shrink-0">
                                {formatAuctionAmount(team.maxBidAllowed, auctionUnit)}
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  </IplSideHybridFrame>
                </motion.section>
              ) : null}

              {/* ZONE C — COMPACT DEBUT FOOTER STRIP (Never an oversized empty box) */}
              <motion.div
                {...motionProps(0.14)}
                className="shrink-0 flex items-center justify-between gap-4 px-6 py-4 bg-[#0B1648]/88 border border-blue-400/35"
                style={{ clipPath: SIDE_CHAMFER_SM }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <History className="h-5 w-5 text-[#A3E635] shrink-0" />
                  <span className="font-['Space_Grotesk'] text-[18px] font-bold uppercase tracking-[0.08em] text-slate-200 truncate">
                    Debut Auction Profile · No Prior Tournament Records
                  </span>
                </div>
                <span className="font-['Space_Grotesk'] text-[15px] font-extrabold uppercase tracking-[0.12em] text-[#A3E635] shrink-0">
                  Verified Lot
                </span>
              </motion.div>
            </main>
          )}

          {/* UNSOLD OVERLAY FOR IPL SIDE LED */}
          {isUnsold && currentPlayer && (
            <div className="pointer-events-none absolute inset-x-0 top-[108px] bottom-[88px] z-30 flex items-center justify-center bg-[#060B24]/82 px-[44px] backdrop-blur-sm">
              <IplSideHybridFrame className="w-full">
                <div
                  className="relative px-10 py-14 text-center overflow-hidden"
                  style={{
                    background:
                      "linear-gradient(135deg, rgba(50,14,28,0.82) 0%, rgba(8,13,44,0.92) 72%)",
                  }}
                >
                  <IplOrangeWave
                    variant="outcome-sweep"
                    className="absolute right-0 bottom-0 h-[150px] w-[72%] opacity-55 z-0"
                  />
                  <div className="relative z-10">
                    <div
                      className="inline-block px-6 py-2 bg-[#EF4444] text-white font-['Space_Grotesk'] text-[24px] font-extrabold uppercase tracking-[0.14em] mb-4"
                      style={{ clipPath: SIDE_CHAMFER_SM }}
                    >
                      UNSOLD · NO SALE
                    </div>
                    <div className="font-['Barlow_Condensed'] text-[64px] font-extrabold uppercase text-[#F8FAFC] leading-none">
                      {lastOutcome?.playerName ?? currentPlayer.name}
                    </div>
                    <div className="font-mono text-[30px] font-extrabold text-[#FCA5A5] mt-4">
                      Base Price {basePriceLabel} · Unmet
                    </div>
                  </div>
                </div>
              </IplSideHybridFrame>
            </div>
          )}

          {/* BOTTOM STATUS / BRAND FOOTER */}
          {sidePanelShowsStatusBadge(view) ? (
            <footer className="relative z-10 shrink-0 border-t-2 border-[#60A5FA]/45 bg-[#060B24]/94 px-[44px] py-4">
              <SideBreakBadge view={view} layout="flex" />
            </footer>
          ) : (
            <footer
              className="relative z-10 flex h-[88px] shrink-0 items-center justify-between px-[44px] border-t-2 border-[#60A5FA]/45 overflow-hidden"
              style={{
                background:
                  "linear-gradient(90deg, rgba(11, 20, 66, 0.97) 0%, rgba(6, 11, 36, 0.99) 50%, rgba(11, 20, 66, 0.97) 100%)",
              }}
            >
              <div className="flex items-center gap-3">
                <span className="h-6 w-[3px] rounded-full bg-[#F97316]" aria-hidden="true" />
                <span className="font-['Space_Grotesk'] text-[18px] font-extrabold uppercase tracking-[0.14em] text-[#A3E635]">
                  Player Intelligence
                </span>
              </div>
              <LedTopBrandMark />
              <span className="font-['Space_Grotesk'] text-[16px] font-bold uppercase tracking-[0.12em] text-slate-300/85">
                {branding?.poweredByText ?? "Powered by BidWar"}
              </span>
            </footer>
          )}
        </div>
      </SideStageFrame>
    </DisplayCanvas>
  );
});
