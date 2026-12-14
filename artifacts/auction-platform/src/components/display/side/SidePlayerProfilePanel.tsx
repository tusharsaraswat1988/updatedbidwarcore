import { memo, useEffect, useMemo, useState } from "react";
import { Flame, Trophy, User, UserRound } from "lucide-react";
import { formatAuctionAmount, normalizeAuctionUnit } from "@workspace/api-base/auction-unit";
import type { LedView } from "@/lib/led-view/types";
import type { PlayerGender } from "@/lib/led-view/player-gender";
import { hasUsablePortrait } from "@/lib/led-view/player-gender";
import { SIDE_LED_LAYOUT } from "@/lib/broadcast-canvas/constants";
import {
  resolveSmartPlayerStats,
  type SmartProfileStat,
} from "@/lib/led-view/portrait-footer-stats";
import { cldUrl } from "@/lib/cloudinary";
import { SideBroadcastHeader } from "../broadcast-canvas/SideBroadcastHeader";
import { SideDivider } from "../broadcast-canvas/SideDivider";
import { useAspectCompensation } from "../broadcast-canvas/use-aspect-compensation";
import { resolvePortraitPlayerTag } from "../v1/portrait-player-tag";
import {
  PortraitStageCornerBrackets,
  SidePlayerTagRibbon,
  resolveSideTagGlamour,
} from "./SidePlayerTagGlamour";

const CHAMFER_PORTRAIT_CLIP =
  "polygon(28px 0, calc(100% - 28px) 0, 100% 28px, 100% calc(100% - 28px), calc(100% - 28px) 100%, 28px 100%, 0 calc(100% - 28px), 0 28px)";
const CHAMFER_PORTRAIT_INNER_CLIP =
  "polygon(25px 0, calc(100% - 25px) 0, 100% 25px, 100% calc(100% - 25px), calc(100% - 25px) 100%, 25px 100%, 0 calc(100% - 25px), 0 25px)";
const CHAMFER_CONSOLE_CLIP =
  "polygon(20px 0, calc(100% - 20px) 0, 100% 20px, 100% calc(100% - 20px), calc(100% - 20px) 100%, 20px 100%, 0 calc(100% - 20px), 0 20px)";
const CHAMFER_SERIAL_CLIP =
  "polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)";

function fmtTimer(secs: number): string {
  const m = Math.floor(secs / 60).toString().padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function formatBidMultiplier(currentBid: number, basePrice: number): string | null {
  if (currentBid <= 0 || basePrice <= 0 || currentBid <= basePrice) return null;
  const ratio = currentBid / basePrice;
  if (ratio < 1.15) return null;
  return `${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}× BASE`;
}

/**
 * Broadcast-grade player profile for side LED (1080×1920 portrait canvas).
 */
export const SidePlayerProfilePanel = memo(function SidePlayerProfilePanel({
  view,
}: {
  view: LedView;
}) {
  const {
    currentPlayer,
    roleLabel,
    basePriceLabel,
    currentBidLabel,
    nextMinLabel,
    uniqueBidders,
    remaining,
    totalPlayers,
    leadingTeam,
    lastOutcome,
    state,
    tournament,
    branding,
    derivedState,
    timerCeiling,
    manualBiddingStage,
  } = view;

  const compensateX = useAspectCompensation();
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [currentPlayer?.id, currentPlayer?.portrait]);

  const isManualBidding = manualBiddingStage === "bidding";
  const isManualClosed = manualBiddingStage === "closed";
  const isManualMode = isManualBidding || isManualClosed;
  const sold = derivedState === "sold";
  const soldTeamColor = lastOutcome?.teamColor ?? leadingTeam?.color ?? "#22C55E";
  const soldTeamName = lastOutcome?.teamName ?? leadingTeam?.name ?? null;
  const soldTeamLogo = lastOutcome?.teamLogoUrl ?? leadingTeam?.logoUrl ?? null;
  const soldAmountLabel =
    lastOutcome?.amount != null && lastOutcome.amount > 0
      ? formatAuctionAmount(lastOutcome.amount, normalizeAuctionUnit(tournament.auctionUnit))
      : currentBidLabel;
  const live = state.isBidding && derivedState === "bidding" && !isManualMode;
  const teamBidGlow = !isManualMode && leadingTeam && state.currentBid > 0 ? leadingTeam.color : null;
  const countdown = state.countdown;
  const urgent = live && countdown <= 5 && countdown > 0;
  const ceiling = Math.max(1, timerCeiling);
  const pct = Math.max(0, Math.min(100, (countdown / ceiling) * 100));

  const smartStats = useMemo(() => {
    if (!currentPlayer) return [];
    return resolveSmartPlayerStats(currentPlayer, { basePriceLabel });
  }, [currentPlayer, basePriceLabel]);

  const footerWatermark = branding?.poweredByText ?? "Powered by BidWar";

  if (!currentPlayer) {
    const isAuctionLive = view.auctionStatus === "active";
    return (
      <div className="flex h-full w-full flex-col">
        <header
          className="relative shrink-0"
          style={{ height: SIDE_LED_LAYOUT.profileHeaderHeight + 4 }}
        >
          <SideBroadcastHeader
            tournamentName={tournament.name}
            variant="profile"
            isTrial={tournament.isTrial}
          />
          <SideDivider top={SIDE_LED_LAYOUT.profileHeaderHeight} ornament />
        </header>

        <div className="flex flex-1 flex-col items-center justify-center px-[60px] text-center">
          {isAuctionLive ? (
            <div
              className="mb-8 inline-flex items-center gap-3.5 px-7 py-2.5"
              style={{
                clipPath: CHAMFER_SERIAL_CLIP,
                background:
                  "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F5D77F) 86%, #ffffff) 0%, var(--accent, #F5D77F) 100%)",
                color: "var(--accent-on, #060B18)",
                boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
              }}
            >
              <span className="relative flex h-3.5 w-3.5 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-600 opacity-80" />
                <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-red-600" />
              </span>
              <span
                className="led-status uppercase tracking-[0.16em]"
                style={{ fontSize: 26, fontWeight: 900 }}
              >
                Auction Is Live
              </span>
            </div>
          ) : null}

          <div
            className="w-full max-w-[780px] p-[2.5px]"
            style={{
              clipPath: CHAMFER_CONSOLE_CLIP,
              background:
                "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F5D77F) 65%, white) 0%, rgba(255,255,255,0.18) 100%)",
            }}
          >
            <div
              className="px-10 py-14"
              style={{
                clipPath: CHAMFER_CONSOLE_CLIP,
                background:
                  "radial-gradient(ellipse 85% 75% at 50% 40%, rgba(22, 32, 56, 0.96) 0%, rgba(8, 12, 24, 0.98) 100%)",
              }}
            >
              <p
                className="broadcast-tournament-name"
                style={{
                  fontSize: 74,
                  color: isAuctionLive ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.5)",
                }}
              >
                {isAuctionLive ? "ON DECK" : "PLAYER STAGE"}
              </p>
              <p
                className="broadcast-kicker"
                style={{
                  marginTop: 14,
                  fontSize: 30,
                  color: "var(--accent, #F5D77F)",
                }}
              >
                {isAuctionLive ? "Next athlete stepping up shortly" : "Awaiting auction start"}
              </p>
              {totalPlayers > 0 ? (
                <p
                  className="mt-5 font-['Space_Grotesk'] text-[30px] font-bold uppercase tracking-[0.14em] text-white/70"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {remaining} of {totalPlayers} lots remaining
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <p
          className="led-label shrink-0 pb-[82px] text-center"
          style={{
            margin: 0,
            fontSize: 30,
            fontWeight: 700,
            letterSpacing: "0.16em",
            color: "rgba(255,255,255,0.68)",
          }}
        >
          {footerWatermark}
        </p>
      </div>
    );
  }

  const showPhoto = hasUsablePortrait(currentPlayer.portrait) && !photoFailed;
  const player = currentPlayer;
  const tag = resolvePortraitPlayerTag(player.playerTag);
  const glamour = resolveSideTagGlamour(player.playerTag, tag);

  const multiplierLabel = formatBidMultiplier(state.currentBid, player.basePrice);
  const auctionUnit = normalizeAuctionUnit(tournament.auctionUnit);
  const leadingMaxBidLabel =
    leadingTeam && leadingTeam.maxBidAllowed > 0
      ? formatAuctionAmount(leadingTeam.maxBidAllowed, auctionUnit)
      : null;

  const bidPopKey = `${state.currentBid}-${leadingTeam?.id ?? "none"}`;
  const bidRestGlow =
    live && teamBidGlow
      ? "broadcast-team-bid-glow 2.5s ease-in-out 0.85s infinite"
      : undefined;

  const frameBevel = glamour
    ? glamour.bevelGradient
    : "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F5D77F) 78%, white) 0%, rgba(255,255,255,0.22) 50%, color-mix(in srgb, var(--accent, #F5D77F) 65%, transparent) 100%)";

  const accentColor = glamour?.accentHex ?? "var(--accent, #F5D77F)";
  const photoInnerWidth = compensateX > 1 ? `${(100 / compensateX).toFixed(2)}%` : "100%";

  return (
    <div key={player.id} className="side-player-stack flex h-full w-full flex-col">
      {/* Top Broadcast Masthead */}
      <header
        className="relative shrink-0"
        style={{ height: SIDE_LED_LAYOUT.profileHeaderHeight + 4 }}
      >
        <SideBroadcastHeader
          tournamentName={tournament.name}
          variant="profile"
          isTrial={tournament.isTrial}
        />
        <SideDivider top={SIDE_LED_LAYOUT.profileHeaderHeight} ornament />
      </header>

      {/* Main Broadcast Content Inside 60px Left/Right Safe Zone */}
      <div className="flex min-h-0 flex-1 flex-col px-[60px] pt-[16px]">
        {/* Chamfered Two-Layer Portrait Stage */}
        <div
          className="relative min-h-0 flex-1"
          style={{
            filter: glamour
              ? `drop-shadow(0 24px 48px rgba(0, 0, 0, 0.72)) drop-shadow(0 0 28px ${glamour.glowSoft})`
              : "drop-shadow(0 22px 44px rgba(0, 0, 0, 0.7))",
          }}
        >
          {/* Outer Metallic Bevel Frame */}
          <div
            className="absolute inset-0 overflow-hidden"
            style={{
              clipPath: CHAMFER_PORTRAIT_CLIP,
              background: frameBevel,
            }}
          >
            {glamour ? <div className="broadcast-bevel-glint" aria-hidden /> : null}
          </div>

          {/* Inner Portrait Canvas */}
          <div
            className="absolute inset-[3px] overflow-hidden bg-[#060B18]"
            style={{ clipPath: CHAMFER_PORTRAIT_INNER_CLIP }}
          >
            {showPhoto ? (
              <img
                src={cldUrl(player.portrait, "sidePortrait")}
                alt={player.name}
                className="side-player-photo-reveal absolute top-0 h-full object-cover"
                style={{
                  left: "50%",
                  width: photoInnerWidth,
                  objectPosition: "center 18%",
                  transform:
                    compensateX !== 1
                      ? `translateX(-50%) scaleX(${compensateX})`
                      : "translateX(-50%)",
                }}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                onError={() => setPhotoFailed(true)}
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-[#111933] to-[#050812]">
                <div
                  style={{
                    transform: compensateX !== 1 ? `scaleX(${compensateX})` : undefined,
                  }}
                >
                  <GenderPortraitIcon gender={player.gender} />
                </div>
              </div>
            )}

            {/* Studio Spotlight + Edge Vignettes (tames busy background banners behind athlete) */}
            {glamour ? (
              <div
                className="pointer-events-none absolute inset-0"
                style={{ background: glamour.spotlightBg }}
                aria-hidden
              />
            ) : (
              <div className="side-player-portrait-spotlight" aria-hidden />
            )}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[28%]"
              style={{
                background:
                  "linear-gradient(to bottom, rgba(4, 7, 16, 0.72) 0%, rgba(4, 7, 16, 0.25) 55%, transparent 100%)",
              }}
              aria-hidden
            />
            <div className="side-player-photo-gradient pointer-events-none absolute inset-0" aria-hidden />

            {glamour ? <PortraitStageCornerBrackets color={glamour.accentHex} /> : null}

            {/* Top-Left VIP Tag Marquee Ribbon */}
            {tag && glamour ? (
              <div className="absolute left-0 top-[24px] z-10 max-w-[72%]">
                <SidePlayerTagRibbon
                  tag={tag}
                  glamour={glamour}
                  compensateX={compensateX}
                />
              </div>
            ) : null}

            {/* Top-Right Lot Serial Crest */}
            <div
              className="led-label absolute right-[24px] top-[24px] z-10 flex items-center justify-center px-5 py-2.5"
              style={{
                clipPath: CHAMFER_SERIAL_CLIP,
                background: glamour
                  ? glamour.ribbonBg
                  : "linear-gradient(135deg, color-mix(in srgb, var(--accent, #F5D77F) 90%, white) 0%, var(--accent, #D4AF37) 100%)",
                color: glamour ? glamour.ribbonText : "var(--accent-on, #060B18)",
                fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
                fontSize: 34,
                fontWeight: 900,
                letterSpacing: "0.06em",
                boxShadow: "0 10px 26px rgba(0,0,0,0.6)",
                transform: compensateX !== 1 ? `scaleX(${compensateX})` : undefined,
                transformOrigin: "right top",
              }}
            >
              LOT #{player.serialNo}
            </div>

            {/* Bottom Name & Division Lockup */}
            <div className="absolute bottom-0 left-0 right-0 z-10 px-7 pb-6">
              <p
                className="led-label flex flex-wrap items-center gap-x-3 gap-y-1"
                style={{
                  margin: 0,
                  fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
                  fontSize: 34,
                  fontWeight: 800,
                  letterSpacing: "0.09em",
                  textTransform: "uppercase",
                  lineHeight: 1.2,
                }}
              >
                <span style={{ color: accentColor }}>{roleLabel || player.roleRaw}</span>
                {player.categoryName ? (
                  <>
                    <span style={{ color: "rgba(255,255,255,0.4)" }}>•</span>
                    <span style={{ color: "rgba(255,255,255,0.92)" }}>{player.categoryName}</span>
                  </>
                ) : null}
                {tag ? (
                  <>
                    <span style={{ color: "rgba(255,255,255,0.4)" }}>•</span>
                    <span style={{ color: accentColor }}>{tag.label}</span>
                  </>
                ) : null}
              </p>

              <h2
                className="led-player side-player-name"
                style={{
                  margin: "10px 0 0",
                  fontFamily: '"Barlow Condensed", var(--led-font-display, "Bebas Neue"), sans-serif',
                  fontSize: player.name.length > 22 ? 78 : player.name.length > 15 ? 92 : 106,
                  fontWeight: 800,
                  letterSpacing: "0.03em",
                  lineHeight: 0.94,
                  ...(glamour
                    ? {
                        color: "#FFFFFF",
                        backgroundImage: glamour.nameGradient,
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                        filter: "drop-shadow(0 4px 18px rgba(0, 0, 0, 0.95))",
                      }
                    : {
                        color: "#FFFFFF",
                        textShadow: "0 4px 24px rgba(0, 0, 0, 0.95)",
                      }),
                }}
              >
                {player.name}
              </h2>
            </div>
          </div>
        </div>

        {/* Data Intelligence & Profile Specs Band */}
        <div className="mt-[16px] shrink-0 space-y-2.5">
          <SidePlayerStatsGrid
            stats={smartStats}
            serialNo={player.serialNo}
            categoryName={player.categoryName}
            accentColor={accentColor}
          />

          {player.achievements ? (
            <div
              className="flex items-center gap-4 px-5 py-3"
              style={{
                clipPath: CHAMFER_SERIAL_CLIP,
                background:
                  "linear-gradient(90deg, rgba(245, 215, 127, 0.16) 0%, rgba(12, 18, 34, 0.92) 100%)",
                borderLeft: `5px solid ${accentColor}`,
              }}
              title={player.achievements}
            >
              <Trophy
                className="h-7 w-7 shrink-0"
                style={{ color: accentColor }}
                aria-hidden
              />
              <div className="min-w-0 flex-1 leading-snug">
                <span
                  className="mr-3 font-['Space_Grotesk'] text-[24px] font-extrabold uppercase tracking-[0.12em]"
                  style={{ color: accentColor }}
                >
                  Highlights
                </span>
                <span className="font-['Space_Grotesk'] text-[29px] font-bold uppercase tracking-[0.03em] text-white/95">
                  {player.achievements}
                </span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Broadcast Bid Intelligence Console */}
        <footer
          className="mt-[14px] shrink-0 overflow-hidden"
          style={{
            clipPath: CHAMFER_CONSOLE_CLIP,
            background:
              "linear-gradient(180deg, rgba(14, 21, 38, 0.94) 0%, rgba(6, 10, 20, 0.98) 100%)",
            borderTop: `3px solid ${sold ? soldTeamColor : accentColor}`,
            boxShadow: "0 20px 44px rgba(0, 0, 0, 0.65)",
          }}
        >
          {/* Telemetry Bar: Base Price, Next Bid, Multiplier, Bidding War, Lot Pacing */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-6 py-3">
            <div
              className="flex flex-wrap items-center gap-x-6 gap-y-1 font-['Space_Grotesk'] text-[28px] font-bold uppercase tracking-[0.06em]"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              <span className="text-white/75">
                Base <strong className="text-white">{basePriceLabel}</strong>
              </span>
              {live && nextMinLabel && nextMinLabel !== "—" ? (
                <span className="text-white/75">
                  Next <strong style={{ color: accentColor }}>{nextMinLabel}</strong>
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-3">
              {multiplierLabel ? (
                <span
                  className="px-3 py-0.5 font-['Space_Grotesk'] text-[24px] font-extrabold uppercase tracking-[0.08em]"
                  style={{
                    background: "rgba(245, 215, 127, 0.16)",
                    color: "#F5D77F",
                    border: "1px solid rgba(245, 215, 127, 0.45)",
                    borderRadius: 6,
                  }}
                >
                  {multiplierLabel}
                </span>
              ) : null}
              {uniqueBidders >= 2 && !sold ? (
                <span
                  className="inline-flex items-center gap-2 px-3 py-0.5 font-['Space_Grotesk'] text-[24px] font-extrabold uppercase tracking-[0.06em]"
                  style={{
                    background: "rgba(239, 68, 68, 0.18)",
                    color: "#FCA5A5",
                    border: "1px solid rgba(239, 68, 68, 0.45)",
                    borderRadius: 6,
                  }}
                >
                  <Flame className="h-5 w-5 text-red-400" aria-hidden />
                  {uniqueBidders} Teams Bidding
                </span>
              ) : totalPlayers > 0 ? (
                <span
                  className="font-['Space_Grotesk'] text-[26px] font-bold uppercase tracking-[0.1em] text-white/70"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {remaining}/{totalPlayers} Left
                </span>
              ) : null}
            </div>
          </div>

          {/* Main Bid Stage / Sold Stamp */}
          {sold ? (
            <div className="flex items-center justify-between gap-6 px-7 py-5">
              <div className="min-w-0 flex-1">
                <span
                  className="led-label block text-[30px] uppercase tracking-[0.14em]"
                  style={{ color: soldTeamColor }}
                >
                  Hammer Down · Sold
                </span>
                <p
                  className="broadcast-bid-amount mt-1"
                  style={{
                    margin: 0,
                    fontSize: 112,
                    lineHeight: 0.9,
                    color: "#FFFFFF",
                    ["--bid-team-glow" as string]: soldTeamColor,
                    animation:
                      "auction-sold-slam 0.7s cubic-bezier(0.34, 1.56, 0.64, 1) both",
                  }}
                >
                  {soldAmountLabel}
                </p>
              </div>
              {soldTeamName ? (
                <div className="flex max-w-[46%] flex-col items-end text-right">
                  {soldTeamLogo ? (
                    <img
                      src={soldTeamLogo}
                      alt=""
                      className="mb-1.5 h-16 w-16 object-contain"
                      style={{
                        transform: compensateX !== 1 ? `scaleX(${compensateX})` : undefined,
                      }}
                    />
                  ) : null}
                  <span
                    className="font-['Barlow_Condensed'] text-[44px] font-extrabold uppercase leading-none tracking-[0.04em]"
                    style={{ color: soldTeamColor }}
                  >
                    {soldTeamName}
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-6 px-7 py-4">
              {/* Bid Hero Column (dedicated flex space — never collides with timer) */}
              <div
                key={bidPopKey}
                className={`min-w-0 flex-1 ${live ? "text-left" : "flex flex-col items-center text-center"}`}
              >
                <p
                  className="led-label"
                  style={{
                    margin: "0 0 4px",
                    fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
                    fontSize: 34,
                    fontWeight: 800,
                    letterSpacing: "0.14em",
                    color: accentColor,
                  }}
                >
                  {isManualMode || state.currentBid > 0 ? "Current Bid" : "Bid Starts At"}
                </p>
                <p
                  className="led-hero broadcast-bid-amount side-player-bid-amount"
                  style={{
                    margin: 0,
                    fontFamily: 'var(--led-font-display, "Bebas Neue", sans-serif)',
                    fontSize: live ? 128 : 140,
                    fontWeight: 800,
                    letterSpacing: "-0.01em",
                    color: "#FFFFFF",
                    ...(teamBidGlow ? { "--bid-team-glow": teamBidGlow } : {}),
                    animation: [
                      "side-player-bid-pop 0.65s cubic-bezier(0.22, 1.35, 0.36, 1) both",
                      bidRestGlow,
                    ]
                      .filter(Boolean)
                      .join(", "),
                  }}
                >
                  {currentBidLabel}
                </p>

                {isManualBidding ? (
                  <p
                    className="led-status mt-2 font-['Space_Grotesk'] text-[22px] font-black uppercase tracking-[0.16em] text-emerald-300"
                    style={{ margin: "8px 0 0" }}
                  >
                    ● LIVE
                  </p>
                ) : isManualClosed ? (
                  <p
                    className="led-status mt-2 font-['Space_Grotesk'] text-[22px] font-black uppercase tracking-[0.16em] text-amber-300"
                    style={{ margin: "8px 0 0" }}
                  >
                    CLOSED
                  </p>
                ) : leadingTeam && state.currentBid > 0 ? (
                  <div
                    className={`mt-2.5 flex items-center gap-3.5 ${
                      live ? "justify-start" : "justify-center"
                    }`}
                  >
                    {leadingTeam.logoUrl ? (
                      <img
                        src={leadingTeam.logoUrl}
                        alt=""
                        className="h-14 w-14 shrink-0 object-contain"
                        style={{
                          transform: compensateX !== 1 ? `scaleX(${compensateX})` : undefined,
                        }}
                      />
                    ) : null}
                    <span
                      className="led-team truncate font-['Barlow_Condensed'] text-[44px] font-extrabold uppercase leading-none tracking-[0.04em]"
                      style={{ color: leadingTeam.color }}
                    >
                      {leadingTeam.name}
                    </span>
                    {leadingMaxBidLabel ? (
                      <span className="shrink-0 rounded bg-white/10 px-3 py-1 font-['Space_Grotesk'] text-[24px] font-bold uppercase tracking-[0.06em] text-white/85">
                        Max {leadingMaxBidLabel}
                      </span>
                    ) : null}
                  </div>
                ) : live ? (
                  <p
                    className="led-status mt-2 font-['Space_Grotesk'] text-[30px] font-bold uppercase tracking-[0.08em] text-white/70"
                    style={{ margin: "8px 0 0" }}
                  >
                    Waiting for opening bid
                  </p>
                ) : null}
              </div>

              {/* Dedicated Hammer Time Column */}
              {live ? (
                <div className="flex w-[224px] shrink-0 flex-col items-end border-l border-white/10 pl-6">
                  <span
                    className="led-label"
                    style={{
                      marginBottom: 4,
                      fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
                      fontSize: 28,
                      fontWeight: 800,
                      letterSpacing: "0.1em",
                      color: "rgba(255,255,255,0.78)",
                    }}
                  >
                    Hammer Time
                  </span>
                  <span
                    className="led-timer"
                    style={{
                      fontFamily: 'var(--led-font-mono, "JetBrains Mono", monospace)',
                      fontSize: 70,
                      fontWeight: 800,
                      lineHeight: 1,
                      letterSpacing: "-0.02em",
                      color: urgent ? "#ef4444" : accentColor,
                      animation: urgent ? "auction-urgency-pulse 0.8s ease-in-out infinite" : undefined,
                    }}
                  >
                    {fmtTimer(countdown)}
                  </span>
                  <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full transition-all duration-1000 ease-linear"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: urgent ? "#ef4444" : accentColor,
                      }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </footer>
      </div>

      {/* Bottom Safe-Area Watermark (Matches Sponsor Screen) */}
      <p
        className="led-label shrink-0 pt-[12px] pb-[78px] text-center"
        style={{
          margin: 0,
          fontFamily: 'var(--led-font-label, "Space Grotesk", sans-serif)',
          fontSize: 30,
          fontWeight: 700,
          letterSpacing: "0.16em",
          color: "rgba(255, 255, 255, 0.68)",
        }}
      >
        {footerWatermark}
      </p>
    </div>
  );
});

function SidePlayerStatsGrid({
  stats,
  serialNo,
  categoryName,
  accentColor,
}: {
  stats: SmartProfileStat[];
  serialNo: number;
  categoryName: string | null;
  accentColor: string;
}) {
  if (stats.length === 0) {
    return (
      <div className="side-player-stat-plate flex w-full items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span
            className="px-4 py-1.5 font-['Space_Grotesk'] text-[30px] font-black shadow"
            style={{
              clipPath: CHAMFER_SERIAL_CLIP,
              backgroundColor: accentColor,
              color: "var(--accent-on, #060B18)",
            }}
          >
            #{serialNo}
          </span>
          <div className="flex flex-col">
            <span className="font-['Space_Grotesk'] text-[24px] font-bold uppercase tracking-wider text-white/70">
              ATHLETE DIVISION
            </span>
            <span className="font-['Barlow_Condensed'] text-[38px] font-extrabold uppercase leading-tight tracking-wide text-white">
              {categoryName ? `${categoryName} GRADE` : "OFFICIAL DRAFT ENTRY"}
            </span>
          </div>
        </div>
        <span
          className="shrink-0 rounded-md border px-4 py-2 font-['Space_Grotesk'] text-[24px] font-extrabold uppercase tracking-widest"
          style={{
            backgroundColor: "rgba(245, 215, 127, 0.14)",
            color: accentColor,
            borderColor: "rgba(245, 215, 127, 0.4)",
          }}
        >
          DRAFT READY
        </span>
      </div>
    );
  }

  const isDense = stats.length > 4;
  const isHero = stats.length <= 2;

  return (
    <div className={`grid w-full grid-cols-2 ${isHero ? "gap-4" : isDense ? "gap-2.5" : "gap-3"}`}>
      {stats.map((stat) => (
        <div
          key={stat.id}
          className={`side-player-stat-card flex min-w-0 flex-col justify-center ${
            isHero
              ? "side-player-stat-card--hero"
              : isDense
                ? "side-player-stat-card--dense"
                : "side-player-stat-card--quad"
          }`}
        >
          <span
            className="side-player-stat-card-label font-['Space_Grotesk'] font-bold uppercase leading-tight tracking-[0.1em]"
            style={{
              fontSize: isHero ? 28 : isDense ? 24 : 26,
              color: stat.accent ? accentColor : "rgba(255, 255, 255, 0.72)",
            }}
          >
            {stat.shortLabel}
          </span>
          <span
            className="side-player-stat-card-value mt-0.5 truncate font-['Barlow_Condensed'] font-extrabold uppercase leading-none text-white"
            style={{
              fontSize: isHero ? 56 : isDense ? 38 : 44,
              letterSpacing: "0.02em",
            }}
            title={stat.value}
          >
            {stat.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function GenderPortraitIcon({ gender }: { gender: PlayerGender }) {
  const size = 120;
  const className = "text-white/20";
  if (gender === "female") {
    return <UserRound width={size} height={size} className={className} strokeWidth={1.15} aria-hidden />;
  }
  return <User width={size} height={size} className={className} strokeWidth={1.15} aria-hidden />;
}
