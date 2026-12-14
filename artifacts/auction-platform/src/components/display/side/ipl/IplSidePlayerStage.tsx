import { memo, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { Award, History, Sparkles, Trophy, User, UserRound } from "lucide-react";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import type { LedPlayer, LedView } from "@/lib/led-view/types";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { cldUrl } from "@/lib/cloudinary";
import { getGlobalCricketPlayerProfile, type GlobalCricketPlayerProfile } from "@/lib/scoring-api";
import {
  usePlayerAuctionHistory,
  type PlayerAuctionHistorySummary,
} from "@/components/player-auction-history";
import { IplOrangeWave } from "../../ipl/IplOrangeWave";
import { PortraitPlayerTagBadge, resolvePortraitPlayerTag } from "../../v1/portrait-player-tag";
import { IplSideSurfaceShell } from "./IplSideChrome";
import {
  resolveNonGenericRole,
  resolveSideAuctionHistoryRows,
  resolveSideCareerMetrics,
  resolveSideHighlights,
  resolveSidePlayerSpecs,
} from "./side-player-intelligence";

const CHAMFER_OUTER_CLIP =
  "polygon(36px 0, calc(100% - 36px) 0, 100% 36px, 100% calc(100% - 36px), calc(100% - 36px) 100%, 36px 100%, 0 calc(100% - 36px), 0 36px)";
const CHAMFER_INNER_CLIP =
  "polygon(32px 0, calc(100% - 32px) 0, 100% 32px, 100% calc(100% - 32px), calc(100% - 32px) 100%, 32px 100%, 0 calc(100% - 32px), 0 32px)";
const SIDE_CHAMFER_LG =
  "polygon(20px 0, 100% 0, 100% calc(100% - 20px), calc(100% - 20px) 100%, 0 100%, 0 20px)";
const SIDE_CHAMFER_SM =
  "polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)";

const PLAYER_NAME_GRADIENT = "linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 72%, #CBD5E1 100%)";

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
              "linear-gradient(165deg, rgba(12, 22, 72, 0.68) 0%, rgba(6, 11, 36, 0.84) 100%)",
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

function CornerBrackets({ color }: { color: string }) {
  const strokeStyle: CSSProperties = {
    position: "absolute",
    width: 30,
    height: 30,
    pointerEvents: "none",
    zIndex: 12,
    opacity: 0.88,
  };
  return (
    <>
      <svg style={{ ...strokeStyle, top: 18, left: 22 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M2 18V2H18" stroke={color} strokeWidth="2.8" />
      </svg>
      <svg style={{ ...strokeStyle, top: 18, right: 22 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M10 2H26V18" stroke={color} strokeWidth="2.8" />
      </svg>
      <svg style={{ ...strokeStyle, bottom: 18, left: 22 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M2 10V26H18" stroke={color} strokeWidth="2.8" />
      </svg>
      <svg style={{ ...strokeStyle, bottom: 18, right: 22 }} viewBox="0 0 28 28" fill="none" aria-hidden>
        <path d="M10 26H26V10" stroke={color} strokeWidth="2.8" />
      </svg>
    </>
  );
}

function SectionHeading({
  title,
  rightBadge,
  compact = false,
}: {
  title: string;
  rightBadge?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 shrink-0 ${compact ? "mb-2.5" : "mb-4"}`}>
      <div className="flex items-center gap-3.5 min-w-0">
        <IplOrangeWave
          variant="deck-accent"
          className={compact ? "w-[52px] h-[14px] shrink-0" : "w-[64px] h-[16px] shrink-0"}
        />
        <div
          role="heading"
          aria-level={2}
          className={`font-['Space_Grotesk'] font-black uppercase tracking-[0.14em] !text-[#F8FAFC] truncate ${
            compact ? "text-[22px]" : "text-[25px]"
          }`}
          style={{ color: "#F8FAFC" }}
        >
          {title}
        </div>
      </div>
      {rightBadge}
    </div>
  );
}

function resolveSpecValueFontSize(value: string, variant: "hero" | "compact"): number {
  const len = value.trim().length;
  if (variant === "compact") {
    if (len > 17) return 26;
    if (len > 13) return 29;
    return 33;
  }
  if (len > 17) return 29;
  if (len > 13) return 33;
  return 38;
}

function SideSpecsGrid({
  specs,
  variant,
}: {
  specs: ReturnType<typeof resolveSidePlayerSpecs>;
  variant: "hero" | "compact";
}) {
  const compact = variant === "compact";
  return (
    <IplSideHybridFrame>
      <div className={compact ? "px-[22px] py-[15px]" : "px-[26px] py-[20px]"}>
        <SectionHeading title="Player Specifications" compact={compact} />
        <div
          className={`grid ${compact ? "gap-2.5" : "gap-3.5"} ${
            specs.length === 1 ? "grid-cols-1" : "grid-cols-2"
          }`}
        >
          {specs.slice(0, 6).map((spec) => (
            <div
              key={spec.id}
              className={`${compact ? "px-4 py-2.5" : "px-5 py-3"} bg-[#060B24]/88 border border-blue-400/35 min-w-0`}
              style={{ clipPath: SIDE_CHAMFER_SM }}
            >
              <div
                className={`font-['Space_Grotesk'] font-bold uppercase tracking-[0.12em] text-slate-300 truncate ${
                  compact ? "text-[15px]" : "text-[17px]"
                }`}
              >
                {spec.label}
              </div>
              <div
                className="font-['Barlow_Condensed'] font-black uppercase leading-[1.08] mt-0.5 line-clamp-2"
                style={{
                  fontSize: resolveSpecValueFontSize(spec.value, variant),
                  color: "#F8FAFC",
                }}
              >
                {spec.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    </IplSideHybridFrame>
  );
}

function playerMonogram(name: string): string {
  const alphaWords = name
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z]/.test(w[0] ?? ""));
  if (alphaWords.length === 0) return "BW";
  if (alphaWords.length === 1) return alphaWords[0]!.slice(0, 2).toUpperCase();
  return `${alphaWords[0]![0] ?? ""}${alphaWords[alphaWords.length - 1]![0] ?? ""}`.toUpperCase();
}

function resolveStageEyebrow(view: LedView): {
  label: string;
  accentColor: string;
  pulse?: boolean;
} {
  if (view.derivedState === "sold") {
    return { label: "SOLD", accentColor: "#F5D77F" };
  }
  if (view.derivedState === "unsold") {
    return { label: "UNSOLD", accentColor: "#F87171" };
  }
  if (view.derivedState === "paused") {
    return { label: "AUCTION PAUSED", accentColor: "#FBBF24" };
  }
  if (view.manualBiddingStage === "bidding") {
    return { label: "LIVE FLOOR BIDDING", accentColor: "#A3E635", pulse: true };
  }
  if (view.manualBiddingStage === "closed") {
    return { label: "BIDDING CLOSED", accentColor: "#F59E0B" };
  }
  if (view.state.isBidding && view.derivedState === "bidding") {
    return { label: "LIVE BIDDING", accentColor: "#F87171", pulse: true };
  }
  if (view.currentPlayer) {
    return { label: "ON STAGE", accentColor: "#A3E635" };
  }
  return {
    label: view.auctionStatus === "active" ? "ON DECK" : "STANDBY",
    accentColor: "#A3E635",
  };
}

/**
 * Chamfered showcase portrait card sharing Main Live LED + Sponsor Side LED metallic/electric-blue bevels.
 * Requests full-resolution `sidePortrait` Cloudinary transform so images stay sharp on LED walls.
 */
function HeroPortraitShowcase({
  player,
  photoFailed,
  onPhotoError,
  width,
  height,
  accentColor,
  largeMonogram = false,
  lotBadgeSize = "lg",
}: {
  player: LedPlayer;
  photoFailed: boolean;
  onPhotoError: () => void;
  width: number;
  height: number;
  accentColor: string;
  largeMonogram?: boolean;
  lotBadgeSize?: "lg" | "md";
}) {
  const showPhoto = hasUsablePortrait(player.portrait) && !photoFailed;
  const portraitSrc = showPhoto ? cldUrl(player.portrait, "sidePortrait") || player.portrait : "";
  const FallbackIcon = player.gender === "female" ? UserRound : User;
  const playerTag = resolvePortraitPlayerTag(player.playerTag);

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        filter: `drop-shadow(0 28px 54px rgba(2, 1, 16, 0.84)) drop-shadow(0 0 34px rgba(56, 189, 248, 0.24))`,
      }}
    >
      {/* Metallic silver outer bevel */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          clipPath: CHAMFER_OUTER_CLIP,
          background:
            accentColor === "#F5D77F"
              ? "linear-gradient(135deg, #FEF9C3 0%, #F5D77F 24%, #FFFFFF 48%, #A3E635 74%, #F97316 100%)"
              : "linear-gradient(135deg, #F1F5F9 0%, #94A3B8 28%, #E2E8F0 52%, #475569 78%, #CBD5E1 100%)",
        }}
      />

      {/* Recessed electric-blue channel */}
      <div
        style={{
          position: "absolute",
          inset: 3,
          clipPath: CHAMFER_INNER_CLIP,
          background:
            accentColor === "#F5D77F"
              ? "linear-gradient(145deg, rgba(254, 240, 138, 0.88) 0%, rgba(163, 230, 53, 0.78) 50%, rgba(56, 189, 248, 0.78) 100%)"
              : "linear-gradient(145deg, rgba(56, 189, 248, 0.86) 0%, rgba(29, 78, 216, 0.92) 50%, rgba(56, 189, 248, 0.7) 100%)",
        }}
      />

      {/* Deep indigo studio interior */}
      <div
        style={{
          position: "absolute",
          inset: 6,
          clipPath: CHAMFER_INNER_CLIP,
          background:
            "radial-gradient(ellipse 88% 78% at 50% 38%, rgba(22, 46, 122, 0.88) 0%, rgba(9, 17, 52, 0.95) 68%, rgba(6, 11, 36, 0.98) 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <div className="broadcast-stage-gridlines" aria-hidden />
        <CornerBrackets color={accentColor} />

        {showPhoto ? (
          <>
            <img
              src={portraitSrc}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover scale-110 blur-2xl opacity-30"
            />
            <img
              src={portraitSrc}
              alt={player.name}
              onError={onPhotoError}
              decoding="async"
              className="relative z-[3] h-full w-full object-cover object-[center_12%]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[120px] z-[4]"
              style={{
                background:
                  "linear-gradient(180deg, transparent 0%, rgba(6, 11, 36, 0.72) 100%)",
              }}
            />
          </>
        ) : (
          <div className="relative z-[3] flex flex-col items-center justify-center gap-3 text-center px-6">
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                width: largeMonogram ? 420 : 300,
                height: largeMonogram ? 420 : 300,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle, rgba(163, 230, 53, 0.24) 0%, rgba(56, 189, 248, 0.14) 48%, transparent 72%)",
                pointerEvents: "none",
              }}
            />
            <FallbackIcon
              className={
                largeMonogram
                  ? "relative z-10 h-[170px] w-[170px] text-sky-200/35"
                  : "relative z-10 h-[126px] w-[126px] text-sky-200/35"
              }
              strokeWidth={1.25}
            />
            <div
              className={`relative z-10 font-['Barlow_Condensed'] font-black tracking-[0.06em] leading-none ${
                largeMonogram ? "text-[148px]" : "text-[104px]"
              }`}
              style={{
                color: "#A3E635",
                textShadow: "0 6px 26px rgba(2, 1, 16, 0.9)",
              }}
            >
              {playerMonogram(player.name)}
            </div>
          </div>
        )}

        <IplOrangeWave
          variant="outcome-sweep"
          className="absolute right-0 bottom-0 h-[155px] w-[70%] opacity-65 z-[5] pointer-events-none"
        />

        {/* Bold Top-Left LOT # Tag */}
        <div
          className={`absolute top-5 left-5 z-[14] bg-[#060B24]/92 border-l-[4px] font-mono font-black tabular-nums shadow-lg ${
            lotBadgeSize === "lg" ? "px-4 py-2 text-[25px]" : "px-3.5 py-1.5 text-[21px]"
          }`}
          style={{
            borderLeftColor: accentColor,
            color: accentColor,
            clipPath: SIDE_CHAMFER_SM,
          }}
        >
          LOT #{String(player.serialNo).padStart(3, "0")}
        </div>

        {/* Top-Right Player Tag Badge */}
        {playerTag && (
          <div className="absolute top-5 right-5 z-[14] scale-[1.2] origin-top-right">
            <PortraitPlayerTagBadge tag={playerTag} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Compact portrait card used inside the 3-zone Career Intelligence layout. */
function CompactPortraitCard({
  player,
  photoFailed,
  onPhotoError,
}: {
  player: LedPlayer;
  photoFailed: boolean;
  onPhotoError: () => void;
}) {
  const showPhoto = hasUsablePortrait(player.portrait) && !photoFailed;
  const portraitSrc = showPhoto ? cldUrl(player.portrait, "sidePortrait") || player.portrait : "";
  const FallbackIcon = player.gender === "female" ? UserRound : User;

  return (
    <div
      className="relative p-[2.5px] shrink-0 h-[304px] w-[252px]"
      style={{
        clipPath: SIDE_CHAMFER_SM,
        background: "linear-gradient(135deg, #ECFCCB 0%, #A3E635 45%, #38BDF8 100%)",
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
              src={portraitSrc}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover scale-110 blur-2xl opacity-30"
            />
            <img
              src={portraitSrc}
              alt={player.name}
              onError={onPhotoError}
              className="relative z-10 h-full w-full object-cover object-[center_12%]"
            />
          </>
        ) : (
          <div className="relative flex flex-col items-center justify-center gap-2 text-center px-4">
            <FallbackIcon className="h-[115px] w-[115px] text-sky-200/30" strokeWidth={1.2} />
            <div className="font-['Barlow_Condensed'] text-[78px] font-black tracking-[0.06em] text-[#A3E635] leading-none">
              {playerMonogram(player.name)}
            </div>
          </div>
        )}

        <div
          className="absolute top-3 left-3 z-20 px-3.5 py-1 bg-[#060B24]/92 border-l-[3px] font-mono text-[20px] font-black tabular-nums"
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

function IplSideIdleCard({ view }: { view: LedView }) {
  const { state, remaining, totalPlayers } = view;
  const isLive = view.auctionStatus === "active";

  return (
    <main className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-center px-[44px] py-[40px] overflow-hidden">
      {/* Top Status Eyebrow matching Sponsor Side LED */}
      <div className="flex items-center justify-center gap-6 w-full max-w-[956px] mb-8">
        <span
          className="flex-1 max-w-[200px] h-[3px]"
          style={{
            background: "linear-gradient(90deg, transparent 0%, #A3E635 100%)",
          }}
        />
        <span className="font-['Space_Grotesk'] text-[34px] font-black uppercase tracking-[0.2em] text-[#A3E635] whitespace-nowrap">
          {isLive ? "ON DECK · LIVE AUCTION" : "PLAYER STAGE"}
        </span>
        <span
          className="flex-1 max-w-[200px] h-[3px]"
          style={{
            background: "linear-gradient(90deg, #A3E635 0%, transparent 100%)",
          }}
        />
      </div>

      <IplSideHybridFrame className="w-full max-w-[956px]">
        <div className="relative px-[48px] py-[76px] text-center overflow-hidden">
          <IplOrangeWave
            variant="outcome-sweep"
            className="absolute right-0 bottom-0 h-[190px] w-[72%] opacity-65 z-0"
          />
          <div className="relative z-10 flex flex-col items-center">
            <div
              className="inline-flex items-center gap-3 px-7 py-2.5 font-['Space_Grotesk'] text-[24px] font-black uppercase tracking-[0.14em] mb-7"
              style={{
                backgroundColor: "#A3E635",
                color: "#060B24",
                clipPath: SIDE_CHAMFER_SM,
              }}
            >
              {isLive ? "AUCTION IN PROGRESS" : "AUCTION STANDBY"}
            </div>

            <div
              role="heading"
              aria-level={1}
              className="font-['Barlow_Condensed'] text-[92px] font-black uppercase tracking-[0.02em] !text-[#F8FAFC] leading-[0.96]"
              style={{ color: "#F8FAFC" }}
            >
              {isLive ? "Next Player Stepping Up" : "Awaiting Player Selection"}
            </div>

            <p className="font-['Space_Grotesk'] text-[28px] font-bold text-slate-200 mt-5 max-w-[780px]">
              {isLive
                ? "Player profile, specifications & stats will appear here"
                : "Tournament ready for live auction broadcast"}
            </p>

            {/* Lot Pool & Franchise Count only — zero team purse data */}
            <div className="grid grid-cols-2 gap-6 w-full max-w-[760px] mt-14">
              <div
                className="px-6 py-6 bg-[#060B24]/88 border-t-[3px]"
                style={{ borderTopColor: "#A3E635", clipPath: SIDE_CHAMFER_SM }}
              >
                <div className="font-['Barlow_Condensed'] text-[64px] font-black text-[#F8FAFC] tabular-nums leading-none">
                  {remaining} / {totalPlayers}
                </div>
                <div className="font-['Space_Grotesk'] text-[20px] font-extrabold uppercase tracking-[0.12em] text-slate-300 mt-2.5">
                  Remaining Lots
                </div>
              </div>
              <div
                className="px-6 py-6 bg-[#060B24]/88 border-t-[3px]"
                style={{ borderTopColor: "#38BDF8", clipPath: SIDE_CHAMFER_SM }}
              >
                <div className="font-['Barlow_Condensed'] text-[64px] font-black text-[#A3E635] tabular-nums leading-none">
                  {state.teams.length}
                </div>
                <div className="font-['Space_Grotesk'] text-[20px] font-extrabold uppercase tracking-[0.12em] text-slate-300 mt-2.5">
                  Franchises
                </div>
              </div>
            </div>
          </div>
        </div>
      </IplSideHybridFrame>
    </main>
  );
}

/**
 * IPL STYLE SIDE LED — PLAYER PROFILE & CAREER INTELLIGENCE (1080×1920).
 * Synced pixel-for-pixel with Main Live LED & Sponsor Side LED headers, footers,
 * Broadcast Texture C backdrop, chamfered bezels, and bold stadium-readable type.
 * Contains NO team purse tables and NO "Verified Lot" text.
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
  const shouldReduceMotion = useReducedMotion();

  const {
    currentPlayer,
    roleLabel,
    basePriceLabel,
    currentBidLabel,
    leadingTeam,
    lastOutcome,
    state,
    tournament,
    derivedState,
    hasTeamBid,
    manualBiddingStage,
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

  const eyebrow = resolveStageEyebrow(view);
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

  const renderAuctionCommandPlate = (size: "xl" | "lg" | "md") => {
    const labelSize = size === "xl" ? "text-[20px]" : size === "lg" ? "text-[18px]" : "text-[16px]";
    const valueSize = size === "xl" ? "text-[58px]" : size === "lg" ? "text-[50px]" : "text-[38px]";
    const padClass = size === "xl" ? "px-8 py-5" : size === "lg" ? "px-7 py-4" : "px-4 py-3";

    return (
      <div
        className={`grid grid-cols-2 gap-6 bg-[#060B24]/92 border border-blue-400/45 shadow-[0_14px_34px_rgba(2,1,16,0.72)] ${padClass}`}
        style={{
          borderLeft: `8px solid ${eyebrow.accentColor}`,
          clipPath: SIDE_CHAMFER_LG,
        }}
      >
        <div className="min-w-0 text-left">
          <div
            className={`font-['Space_Grotesk'] ${labelSize} font-extrabold uppercase tracking-[0.12em] text-slate-300`}
          >
            Base Price
          </div>
          <div
            className={`font-['Barlow_Condensed'] ${valueSize} font-black text-[#F8FAFC] tabular-nums leading-none mt-1.5 whitespace-nowrap`}
          >
            {basePriceLabel}
          </div>
        </div>

        <div className="min-w-0 border-l border-white/15 pl-6 text-left">
          {isSold && soldTeamName ? (
            <>
              <div
                className={`font-['Space_Grotesk'] ${labelSize} font-extrabold uppercase tracking-[0.12em] truncate`}
                style={{ color: soldTeamColor }}
              >
                Sold To · {soldTeamName}
              </div>
              <div
                className={`font-['Barlow_Condensed'] ${valueSize} font-black text-[#A3E635] tabular-nums leading-none mt-1.5 whitespace-nowrap`}
              >
                {soldAmountLabel}
              </div>
            </>
          ) : manualBiddingStage === "bidding" ? (
            <>
              <div
                className={`font-['Space_Grotesk'] ${labelSize} font-extrabold uppercase tracking-[0.12em] text-[#A3E635] truncate`}
              >
                Current Bid · Live Floor Bidding
              </div>
              <div
                key={state.currentBid}
                className={`font-['Barlow_Condensed'] ${valueSize} font-black text-[#A3E635] tabular-nums leading-none mt-1.5 whitespace-nowrap`}
              >
                {currentBidLabel}
              </div>
            </>
          ) : manualBiddingStage === "closed" ? (
            <>
              <div
                className={`font-['Space_Grotesk'] ${labelSize} font-extrabold uppercase tracking-[0.12em] text-amber-300 truncate`}
              >
                Current Bid · Bidding Closed
              </div>
              <div
                key={state.currentBid}
                className={`font-['Barlow_Condensed'] ${valueSize} font-black text-amber-300 tabular-nums leading-none mt-1.5 whitespace-nowrap`}
              >
                {currentBidLabel}
              </div>
            </>
          ) : hasTeamBid && leadingTeam && state.currentBid > 0 ? (
            <>
              <div
                className={`font-['Space_Grotesk'] ${labelSize} font-extrabold uppercase tracking-[0.12em] text-[#A3E635] truncate`}
              >
                Leading · {leadingTeam.short}
              </div>
              <div
                className={`font-['Barlow_Condensed'] ${valueSize} font-black text-[#A3E635] tabular-nums leading-none mt-1.5 whitespace-nowrap`}
              >
                {currentBidLabel}
              </div>
            </>
          ) : (
            <>
              <div
                className={`font-['Space_Grotesk'] ${labelSize} font-extrabold uppercase tracking-[0.12em] text-slate-300`}
              >
                Auction Status
              </div>
              <div
                className={`font-['Barlow_Condensed'] ${valueSize} font-black uppercase leading-none mt-1.5 truncate`}
                style={{ color: eyebrow.accentColor }}
              >
                {isUnsold
                  ? "Unsold"
                  : derivedState === "paused"
                    ? "Paused"
                    : state.isBidding
                      ? "Bidding Open"
                      : "On Stage"}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderUnsoldOverlay = () =>
    isUnsold && currentPlayer ? (
      <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#060B24]/84 px-[44px] backdrop-blur-sm">
        <IplSideHybridFrame className="w-full max-w-[956px]">
          <div
            className="relative px-12 py-16 text-center overflow-hidden"
            style={{
              background:
                "linear-gradient(135deg, rgba(50,14,28,0.84) 0%, rgba(8,13,44,0.94) 72%)",
            }}
          >
            <IplOrangeWave
              variant="outcome-sweep"
              className="absolute right-0 bottom-0 h-[170px] w-[72%] opacity-60 z-0"
            />
            <div className="relative z-10">
              <div
                className="inline-block px-7 py-2.5 bg-[#EF4444] text-white font-['Space_Grotesk'] text-[28px] font-black uppercase tracking-[0.16em] mb-5"
                style={{ clipPath: SIDE_CHAMFER_SM }}
              >
                UNSOLD · NO SALE
              </div>
              <div
                role="heading"
                aria-level={1}
                className="font-['Barlow_Condensed'] text-[84px] font-black uppercase !text-[#F8FAFC] leading-none"
                style={{ color: "#F8FAFC" }}
              >
                {lastOutcome?.playerName ?? currentPlayer.name}
              </div>
              <div className="font-mono text-[34px] font-black text-[#FCA5A5] mt-5">
                Base Price {basePriceLabel} · Unmet
              </div>
            </div>
          </div>
        </IplSideHybridFrame>
      </div>
    ) : null;

  return (
    <IplSideSurfaceShell view={view} frameVariant="viewport">
      {!currentPlayer ? (
        <IplSideIdleCard view={view} />
      ) : hasCareerIntelligence ? (
        /* ── FULL 3-ZONE CAREER PROFILE (Identity + Specs + Career Intelligence) ── */
        <main
          key={currentPlayer.id}
          className="relative z-10 flex flex-1 min-h-0 flex-col gap-[14px] px-[44px] py-[18px] overflow-hidden"
        >
          {/* ZONE A — PLAYER IDENTITY */}
          <motion.section {...motionProps(0)} className="shrink-0">
            <IplSideHybridFrame>
              <div className="relative grid grid-cols-[252px_1fr] gap-[22px] p-[18px] overflow-hidden">
                <IplOrangeWave
                  variant="nameplate-arc"
                  className="absolute right-0 bottom-0 h-[150px] w-[52%] opacity-75 z-0"
                />

                <CompactPortraitCard
                  player={currentPlayer}
                  photoFailed={photoFailed}
                  onPhotoError={() => setPhotoFailed(true)}
                />

                <div className="relative z-10 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span
                        className="inline-flex items-center gap-2 px-3 py-1 font-['Space_Grotesk'] text-[16px] font-black uppercase tracking-[0.1em]"
                        style={{
                          backgroundColor: eyebrow.accentColor,
                          color: "#060B24",
                          clipPath: SIDE_CHAMFER_SM,
                        }}
                      >
                        {eyebrow.label}
                      </span>
                      {currentPlayer.categoryName && (
                        <span
                          className="px-3 py-1 bg-[#13256B] border border-blue-300/45 text-[#F8FAFC] font-['Space_Grotesk'] text-[16px] font-extrabold uppercase tracking-[0.1em]"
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
                      className={`font-['Barlow_Condensed'] font-black uppercase tracking-[0.02em] leading-[0.94] line-clamp-2 ${
                        currentPlayer.name.length > 28
                          ? "text-[48px]"
                          : currentPlayer.name.length > 20
                            ? "text-[56px]"
                            : "text-[68px]"
                      }`}
                      style={{
                        color: "#FFFFFF",
                        backgroundImage: PLAYER_NAME_GRADIENT,
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                        filter: "drop-shadow(0 4px 14px rgba(2, 1, 16, 0.9))",
                      }}
                    >
                      {currentPlayer.name}
                    </div>

                    {(nonGenericRole || currentPlayer.city) && (
                      <p className="font-['Space_Grotesk'] text-[23px] font-extrabold uppercase tracking-[0.08em] text-[#7DD3FC] mt-2 truncate">
                        {[nonGenericRole, currentPlayer.city].filter(Boolean).join(" • ")}
                      </p>
                    )}
                  </div>

                  <div className="mt-3">{renderAuctionCommandPlate("md")}</div>
                </div>
              </div>
            </IplSideHybridFrame>
          </motion.section>

          {/* ZONE B — PLAYER SPECIFICATIONS */}
          {specs.length > 0 && (
            <motion.section {...motionProps(0.06)} className="shrink-0">
              <SideSpecsGrid specs={specs} variant="compact" />
            </motion.section>
          )}

          {/* ZONE C — CAREER INTELLIGENCE */}
          <motion.section {...motionProps(0.12)} className="min-h-0 flex-1 flex flex-col">
            <IplSideHybridFrame className="flex-1 min-h-0">
              <div className="flex h-full min-h-0 flex-col justify-between gap-3 px-[22px] py-[16px] overflow-hidden">
                <div className="min-h-0 flex-1 flex flex-col gap-3 overflow-hidden">
                  <SectionHeading
                    title="Career Intelligence"
                    compact
                    rightBadge={
                      cricketProfile && cricketProfile.tournaments.length > 0 ? (
                        <span
                          className="px-3.5 py-1 bg-[#13256B]/95 border border-[#A3E635]/50 font-mono text-[16px] font-black text-[#A3E635]"
                          style={{ clipPath: SIDE_CHAMFER_SM }}
                        >
                          {cricketProfile.tournaments.length}{" "}
                          {cricketProfile.tournaments.length === 1 ? "TOURNAMENT" : "TOURNAMENTS"}
                        </span>
                      ) : auctionHistory?.hasTop5Badge ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-3.5 py-1 bg-[#A3E635] text-[#060B24] font-['Space_Grotesk'] text-[15px] font-black uppercase tracking-[0.08em]"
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
                          className="px-3.5 py-2.5 bg-[#060B24]/88 border-t-[3px] min-w-0"
                          style={{
                            borderTopColor: metric.highlight ? "#A3E635" : "#38BDF8",
                            clipPath: SIDE_CHAMFER_SM,
                          }}
                        >
                          <div className="font-['Space_Grotesk'] text-[15px] font-bold uppercase tracking-[0.1em] text-slate-300 truncate">
                            {metric.label}
                          </div>
                          <div
                            className="font-['Barlow_Condensed'] text-[40px] font-black tabular-nums leading-none mt-1 whitespace-nowrap"
                            style={{ color: metric.highlight ? "#A3E635" : "#F8FAFC" }}
                          >
                            {metric.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {historyRows.length > 0 ? (
                    <div className="flex flex-col gap-2.5 min-h-0 overflow-hidden">
                      {historyRows.slice(0, careerMetrics ? 2 : 4).map((row) => (
                        <div
                          key={row.id}
                          className="grid grid-cols-[1fr_auto] items-center gap-4 px-4 py-2.5 bg-[#060B24]/86 border border-slate-400/20 shrink-0"
                          style={{
                            borderLeft: `5px solid ${row.teamColor ?? "#38BDF8"}`,
                            clipPath: SIDE_CHAMFER_SM,
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="font-['Barlow_Condensed'] text-[25px] font-black uppercase leading-[1.08] line-clamp-2"
                                style={{ color: "#F8FAFC" }}
                              >
                                {row.teamName}
                              </span>
                              {row.isTop5 && (
                                <span className="px-2 py-0.5 bg-[#F97316] text-white font-['Space_Grotesk'] text-[13px] font-black uppercase shrink-0">
                                  TOP 5
                                </span>
                              )}
                            </div>
                            <div className="font-['Space_Grotesk'] text-[16px] font-bold text-slate-300 truncate mt-0.5">
                              {row.tournamentName}
                            </div>
                          </div>
                          <div className="font-['Barlow_Condensed'] text-[36px] font-black text-[#A3E635] tabular-nums whitespace-nowrap">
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
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#060B24]/84 border border-blue-400/35 font-['Space_Grotesk'] text-[18px] font-extrabold text-[#F8FAFC]"
                          style={{ clipPath: SIDE_CHAMFER_SM }}
                        >
                          <History className="h-5 w-5 text-[#A3E635] shrink-0" />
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
                      <span className="font-['Space_Grotesk'] text-[18px] font-black uppercase tracking-[0.14em] text-[#F97316]">
                        Career Highlights
                      </span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {highlights.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-3 px-3.5 py-2 bg-[#060B24]/82 border-l-[3px] border-[#A3E635]"
                          style={{ clipPath: SIDE_CHAMFER_SM }}
                        >
                          <Sparkles className="h-4 w-4 text-[#A3E635] shrink-0" />
                          <span className="font-['Space_Grotesk'] text-[19px] font-bold text-slate-100 leading-tight truncate">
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

          {renderUnsoldOverlay()}
        </main>
      ) : (
        /* ── DIGITAL-LED HERO SHOWCASE (Syncs directly with Sponsor Side LED & Main LED) ── */
        <main
          key={currentPlayer.id}
          className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-center px-[44px] py-[24px] text-center overflow-hidden"
        >
          {/* Status Eyebrow with Expanding Hairlines matching Sponsor Side LED */}
          <motion.div
            {...motionProps(0)}
            className="flex items-center justify-center gap-6 w-full max-w-[956px] shrink-0"
            style={{ marginBottom: specs.length > 0 ? 18 : 28 }}
          >
            <span
              className="flex-1 max-w-[210px] h-[3px]"
              style={{
                background: `linear-gradient(90deg, transparent 0%, ${eyebrow.accentColor} 100%)`,
              }}
            />
            <span className="inline-flex items-center gap-3.5">
              {eyebrow.pulse && (
                <span
                  className="h-4 w-4 rounded-full animate-pulse shrink-0"
                  style={{ backgroundColor: eyebrow.accentColor }}
                />
              )}
              <span
                className="font-['Space_Grotesk'] font-black uppercase tracking-[0.2em] whitespace-nowrap"
                style={{
                  fontSize: specs.length > 0 ? 34 : 40,
                  lineHeight: 1,
                  color: eyebrow.accentColor,
                  textShadow: "0 2px 14px rgba(2, 1, 16, 0.92)",
                }}
              >
                {eyebrow.label}
              </span>
            </span>
            <span
              className="flex-1 max-w-[210px] h-[3px]"
              style={{
                background: `linear-gradient(90deg, ${eyebrow.accentColor} 0%, transparent 100%)`,
              }}
            />
          </motion.div>

          {/* Giant Chamfered Metallic + Electric-Blue Portrait Showcase Frame */}
          <motion.div {...motionProps(0.04)} className="shrink-0">
            <HeroPortraitShowcase
              player={currentPlayer}
              photoFailed={photoFailed}
              onPhotoError={() => setPhotoFailed(true)}
              width={specs.length === 0 ? 680 : specs.length <= 4 ? 480 : 420}
              height={specs.length === 0 ? 750 : specs.length <= 4 ? 510 : 440}
              accentColor={eyebrow.accentColor}
              largeMonogram={specs.length === 0}
              lotBadgeSize={specs.length === 0 ? "lg" : "md"}
            />
          </motion.div>

          {/* Oversized Bold Player Identity & Command Plate directly over Texture C */}
          <motion.div
            {...motionProps(0.08)}
            className="w-full max-w-[956px] shrink-0"
            style={{ marginTop: specs.length > 0 ? 22 : 34 }}
          >
            {currentPlayer.categoryName && (
              <div className="mb-3 flex items-center justify-center">
                <span
                  className="px-5 py-1.5 bg-[#A3E635] text-[#060B24] font-['Space_Grotesk'] text-[22px] font-black uppercase tracking-[0.14em]"
                  style={{ clipPath: SIDE_CHAMFER_SM }}
                >
                  {currentPlayer.categoryName}
                </span>
              </div>
            )}

            <div
              role="heading"
              aria-level={1}
              className="font-['Barlow_Condensed'] font-black uppercase tracking-[0.02em] leading-[0.95] line-clamp-2 px-2"
              style={{
                fontSize:
                  specs.length === 0
                    ? currentPlayer.name.length > 26
                      ? 78
                      : currentPlayer.name.length > 18
                        ? 96
                        : 114
                    : currentPlayer.name.length > 35
                      ? 46
                      : currentPlayer.name.length > 28
                        ? 56
                        : currentPlayer.name.length > 22
                          ? 68
                          : currentPlayer.name.length > 16
                            ? 78
                            : 90,
                color: "#FFFFFF",
                backgroundImage: PLAYER_NAME_GRADIENT,
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                filter: "drop-shadow(0 6px 18px rgba(2, 1, 16, 0.92))",
              }}
            >
              {currentPlayer.name}
            </div>

            {(nonGenericRole || currentPlayer.city) && (
              <p
                className={`font-['Space_Grotesk'] font-extrabold uppercase tracking-[0.1em] text-[#7DD3FC] truncate ${
                  specs.length === 0 ? "text-[30px] mt-3" : "text-[26px] mt-2"
                }`}
              >
                {[nonGenericRole, currentPlayer.city].filter(Boolean).join(" • ")}
              </p>
            )}

            <div style={{ marginTop: specs.length > 0 ? 20 : 30 }}>
              {renderAuctionCommandPlate(specs.length === 0 ? "xl" : "lg")}
            </div>
          </motion.div>

          {/* Bold Specifications Grid when real specs exist — zero team purse, zero Verified Lot */}
          {specs.length > 0 && (
            <motion.section
              {...motionProps(0.12)}
              className="w-full max-w-[956px] shrink-0 mt-5 text-left"
            >
              <SideSpecsGrid specs={specs} variant="hero" />
            </motion.section>
          )}

          {renderUnsoldOverlay()}
        </main>
      )}
    </IplSideSurfaceShell>
  );
});
