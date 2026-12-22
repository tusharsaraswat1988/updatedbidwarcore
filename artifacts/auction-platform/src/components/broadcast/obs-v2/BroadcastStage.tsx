import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BroadcastFrameProvider, useBroadcastDirector } from "./director";
import type { BroadcastFrame } from "./contracts";
import type { ObsV2BroadcastEvent } from "./obs-v2-events";
import {
  AssociateSponsorRail,
  BidWarLiveBrand,
  HeaderAccents,
  HeaderEnergy,
  HeaderFrame,
  TitleSponsor,
  TournamentBrand,
} from "./header/Header";
import {
  AuctionLiveBug,
  AuctionOutcomePatti,
  AuctionSponsorFade,
  HeaderSponsorSlot,
} from "./overlay/auction-chrome";
import { CricketScorebar } from "./lower/Cricket";
import {
  AuctionScene,
  BreakScene,
  PrizePlate,
  SoldScene,
  SummaryScene,
  TeamScene,
  Top5Scene,
  UnsoldScene,
  WaitingScene,
} from "./lower/Scenes";
import {
  ConnectionStatus,
  FooterBar,
  FooterStat,
  FooterStatus,
  SponsorTicker,
  TeamTicker,
} from "./footer/Footer";
import { splitBroadcastSponsors } from "./branding";
import { LiveStreamingPartnerBug } from "@/components/broadcast/obs/live-streaming-partner-bug";
import type {
  BannerVariant,
  GlobalBrandingPayload,
  SponsorPresentationMode,
} from "@/lib/presentation-context";
import { cldUrl } from "@/lib/cloudinary";
import {
  DefaultBidwarBanner,
  GlobalBrandingTakeover,
} from "@/components/display/GlobalBrandingTakeover";
import type { IplAuctionEventPayload } from "./ipl-event-queue";
import { IplEventGraphic } from "./overlay/IplEventGraphic";
import { IplSponsorPresentationOverlay } from "./overlay/IplSponsorPresentation";
import { IplLiveStreamingSponsorCard } from "./overlay/IplLiveStreamingSponsorCard";
import { resolveSponsorZoneVisibility } from "./overlay/sponsor-zone-controller";

export interface BroadcastStageProps {
  frame?: BroadcastFrame;
  activeEvent?: ObsV2BroadcastEvent | null;
  className?: string;
  hideLower?: boolean;
  hideFooter?: boolean;
  /** Replaces the thick lower third until the operator closes it. The scene underneath is kept. */
  prizePlate?: { line1: string; line2: string } | null;
  /** Independent OBS broadcast theme (`premium-dark` | `gold` | `crimson` | `ipl-style`). */
  obsTheme?: "premium-dark" | "gold" | "crimson" | "ipl-style";
  /** Explicit IPL sponsor presentation mode ("ticker" | "showcase" | "parade"). */
  sponsorMode?: SponsorPresentationMode;
  /** Real-event-driven IPL auction outcome graphic (SOLD / UNSOLD / DEFERRED). */
  iplEvent?: IplAuctionEventPayload | null;
  /** True only while the director's ephemeral SOLD/UNSOLD outcome hold is active. */
  outcomeActive?: boolean;
  /** Persistent 4-screen global sponsor / BidWar branding takeover. */
  globalBranding?: GlobalBrandingPayload | null;
  /** True when operator has activated the full-canvas banner takeover. */
  bannerActive?: boolean;
  /** Selected banner variant ("default" BidWar vs "custom" uploaded asset). */
  bannerVariant?: BannerVariant | null;
  /** Custom uploaded tournament banner URL. */
  bannerUrl?: string | null;
  /** Custom banner object-fit ("cover" | "contain"). */
  bannerFit?: string | null;
}

/**
 * 1920x1080 OBS canvas. Three zones:
 *   header   0–96
 *   CAMERA SAFE AREA 96–880 — intentionally no element rendered here
 *   lower third 880–1040, footer 1040–1080
 */
export function BroadcastStage({
  frame,
  activeEvent,
  className,
  hideLower = false,
  hideFooter = false,
  prizePlate = null,
  obsTheme,
  sponsorMode = "ticker",
  iplEvent = null,
  outcomeActive,
  globalBranding = null,
  bannerActive = false,
  bannerVariant = null,
  bannerUrl = null,
  bannerFit = null,
}: BroadcastStageProps = {}) {
  if (frame) {
    return (
      <BroadcastFrameProvider frame={frame}>
        <BroadcastStageInner
          activeEvent={activeEvent}
          className={className}
          hideLower={hideLower}
          hideFooter={hideFooter}
          prizePlate={prizePlate}
          obsTheme={obsTheme}
          sponsorMode={sponsorMode}
          iplEvent={iplEvent}
          outcomeActive={outcomeActive}
          globalBranding={globalBranding}
          bannerActive={bannerActive}
          bannerVariant={bannerVariant}
          bannerUrl={bannerUrl}
          bannerFit={bannerFit}
        />
      </BroadcastFrameProvider>
    );
  }
  return (
    <BroadcastStageInner
      activeEvent={activeEvent}
      className={className}
      hideLower={hideLower}
      hideFooter={hideFooter}
      prizePlate={prizePlate}
      obsTheme={obsTheme}
      sponsorMode={sponsorMode}
      iplEvent={iplEvent}
      outcomeActive={outcomeActive}
      globalBranding={globalBranding}
      bannerActive={bannerActive}
      bannerVariant={bannerVariant}
      bannerUrl={bannerUrl}
      bannerFit={bannerFit}
    />
  );
}

function BroadcastStageInner({
  activeEvent,
  className,
  hideLower = false,
  hideFooter = false,
  prizePlate = null,
  obsTheme = "premium-dark",
  sponsorMode = "ticker",
  iplEvent = null,
  outcomeActive,
  globalBranding = null,
  bannerActive = false,
  bannerVariant = null,
  bannerUrl = null,
  bannerFit = null,
}: {
  activeEvent?: ObsV2BroadcastEvent | null;
  className?: string;
  hideLower?: boolean;
  hideFooter?: boolean;
  prizePlate?: { line1: string; line2: string } | null;
  obsTheme?: "premium-dark" | "gold" | "crimson" | "ipl-style";
  sponsorMode?: SponsorPresentationMode;
  iplEvent?: IplAuctionEventPayload | null;
  outcomeActive?: boolean;
  globalBranding?: GlobalBrandingPayload | null;
  bannerActive?: boolean;
  bannerVariant?: BannerVariant | null;
  bannerUrl?: string | null;
  bannerFit?: string | null;
}) {
  const frame = useBroadcastDirector();
  const auction = frame.scene !== "CRICKET";
  const showPrize = auction && Boolean(prizePlate?.line1 && prizePlate?.line2);
  const isIpl = obsTheme === "ipl-style";
  const { liveStreamingPartners, title, associates } = splitBroadcastSponsors(frame.sponsors);
  const sponsorZones = resolveSponsorZoneVisibility(sponsorMode, {
    showTicker: true,
    hasLiveStreamingSponsors: liveStreamingPartners.length > 0,
  });
  const showIplSponsorPresentation =
    isIpl && auction && (sponsorZones.expandedShowcase || sponsorZones.expandedParade);
  const showIplEvent = isIpl && auction && !showPrize && Boolean(iplEvent);
  const isDirectorOutcomeActive =
    outcomeActive ?? (frame.scene === "SOLD" || frame.scene === "UNSOLD");
  const isOutcomeActive =
    auction && !showPrize && (isDirectorOutcomeActive || showIplEvent);
  const showObsGlobalBranding = auction && !isOutcomeActive && Boolean(globalBranding);
  const showObsBanner =
    auction && !isOutcomeActive && !showObsGlobalBranding && Boolean(bannerActive);
  const useDefaultObsBanner = bannerVariant === "default" || !bannerUrl;
  const hideTickerForSponsorMode = isIpl ? !sponsorZones.footerTicker : false;
  const showFloatingRightSponsor = isIpl ? sponsorZones.floatingRightCard : true;
  const showLeftLiveSponsor = isIpl && auction && sponsorZones.leftLiveSponsorCard;
  const lastOutcomeRef = React.useRef<{
    kind: "SOLD" | "UNSOLD" | "DEFERRED";
    playerName: string;
    photoUrl?: string;
    amount?: number | null;
    teamName?: string;
  } | null>(null);

  if (iplEvent) {
    lastOutcomeRef.current = {
      kind: iplEvent.kind,
      playerName: iplEvent.playerName,
      photoUrl: iplEvent.playerPhotoUrl,
      amount: iplEvent.amount,
      teamName: iplEvent.teamName,
    };
  } else if (frame.scene === "AUCTION") {
    lastOutcomeRef.current = null;
  }

  return (
    <div
      className={`bw-stage ${className ?? ""}`}
      data-perf={frame.settings.performanceMode ? "on" : "off"}
      data-broadcast-scene={frame.scene}
      data-obs-theme={obsTheme}
      data-sponsor-mode={isIpl ? sponsorMode : undefined}
      data-sponsor-state={isIpl ? sponsorZones.state : undefined}
    >
      <HeaderFrame className={auction ? "bw-header-zones" : undefined}>
        <HeaderEnergy />
        <HeaderAccents />
        <TournamentBrand branding={frame.branding} />
        <BidWarLiveBrand feed={frame.feed.status} showLive={!auction} />
        {auction ? (
          <HeaderSponsorSlot sponsors={frame.sponsors} />
        ) : (
          <>
            <AssociateSponsorRail sponsors={associates} />
            <TitleSponsor sponsor={title} />
          </>
        )}
      </HeaderFrame>

      {auction ? (
        <>
          <AuctionLiveBug
            feed={frame.feed.status}
            manualBiddingStage={
              frame.scene === "AUCTION" ? (frame.model.manualBiddingStage ?? null) : null
            }
          />
          {showFloatingRightSponsor ? <AuctionSponsorFade sponsors={frame.sponsors} /> : null}
          {showLeftLiveSponsor ? (
            <IplLiveStreamingSponsorCard
              sponsors={liveStreamingPartners}
              active={sponsorZones.leftLiveSponsorCard}
              performanceMode={frame.settings.performanceMode}
            />
          ) : null}
        </>
      ) : (
        <LiveStreamingPartnerBug
          sponsors={liveStreamingPartners.map((s) => ({ name: s.name, logoUrl: s.logoUrl }))}
          style={{ left: 72, bottom: 216 }}
        />
      )}


      {!hideLower && (
        <section className="bw-lower">
          <AnimatePresence mode="wait">
            <motion.div
              key={showPrize ? "prize" : frame.scene}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="bw-scene-enter"
              style={{ width: "100%", height: "100%" }}
            >
              {showPrize && prizePlate ? (
                <PrizePlate line1={prizePlate.line1} line2={prizePlate.line2} />
              ) : (
                <SceneSwitch
                  frame={frame}
                  skipSoldBanner={isIpl}
                  lastOutcome={lastOutcomeRef.current}
                />
              )}
            </motion.div>
          </AnimatePresence>
          {showIplEvent ? (
            <IplEventGraphic
              event={iplEvent}
              performanceMode={frame.settings.performanceMode}
              auctionUnit={frame.settings.auctionUnit ?? "rupee"}
            />
          ) : null}
        </section>
      )}

      {showIplSponsorPresentation ? (
        <IplSponsorPresentationOverlay
          mode={sponsorMode}
          sponsors={frame.sponsors}
          performanceMode={frame.settings.performanceMode}
        />
      ) : null}

      {!hideFooter &&
        (auction ? (
          <FooterBar
            center={hideTickerForSponsorMode ? null : <AuctionOutcomePatti frame={frame} />}
            right={<FooterRight frame={frame} />}
          />
        ) : (
          <FooterBar
            left={<FooterLeft frame={frame} />}
            center={frame.settings.showTicker ? <FooterTicker frame={frame} /> : null}
            right={<FooterRight frame={frame} />}
          />
        ))}

      {showObsGlobalBranding && globalBranding ? (
        <div
          data-obs-takeover="global-branding"
          style={{
            position: "absolute",
            inset: 0,
            width: "1920px",
            height: "1080px",
            zIndex: 45,
          }}
        >
          <GlobalBrandingTakeover
            globalBranding={globalBranding}
            tournamentName={frame.branding.tournamentName}
            tournamentLogoUrl={frame.branding.tournamentLogoUrl}
            variant="obs"
          />
        </div>
      ) : null}

      {showObsBanner ? (
        <div
          data-obs-takeover="banner"
          data-banner-variant={useDefaultObsBanner ? "default" : "custom"}
          style={{
            position: "absolute",
            inset: 0,
            width: "1920px",
            height: "1080px",
            zIndex: 40,
            backgroundColor: "#000",
          }}
        >
          {useDefaultObsBanner ? (
            <DefaultBidwarBanner
              tournamentName={frame.branding.tournamentName}
              tournamentLogoUrl={frame.branding.tournamentLogoUrl}
            />
          ) : (
            <img
              src={cldUrl(bannerUrl!, "banner")}
              alt="Tournament Banner"
              className="w-full h-full"
              style={{ objectFit: bannerFit === "contain" ? "contain" : "cover" }}
              draggable={false}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Scene selection is purely a render of frame.scene — BidWar controls transitions. */
function SceneSwitch({
  frame,
  skipSoldBanner = false,
  lastOutcome = null,
}: {
  frame: BroadcastFrame;
  skipSoldBanner?: boolean;
  lastOutcome?: {
    kind: "SOLD" | "UNSOLD" | "DEFERRED";
    playerName: string;
    photoUrl?: string;
    amount?: number | null;
    teamName?: string;
  } | null;
}) {
  switch (frame.scene) {
    case "CRICKET":
      return <CricketScorebar model={frame.model} />;
    case "WAITING":
      return (
        <WaitingScene
          model={frame.model}
          lastOutcome={lastOutcome}
          auctionUnit={frame.settings?.auctionUnit ?? "rupee"}
        />
      );
    case "AUCTION":
      return (
        <AuctionScene
          model={frame.model}
          teams={frame.teams}
          auctionUnit={frame.settings?.auctionUnit ?? "rupee"}
          tournamentId={frame.settings?.tournamentId}
          features={frame.settings?.features}
        />
      );
    case "SOLD":
      return (
        <SoldScene
          model={frame.model}
          teams={frame.teams}
          auctionUnit={frame.settings?.auctionUnit ?? "rupee"}
          skipSoldBanner={skipSoldBanner}
        />
      );
    case "UNSOLD":
      return (
        <UnsoldScene
          model={frame.model}
          teams={frame.teams}
          auctionUnit={frame.settings?.auctionUnit ?? "rupee"}
          skipUnsoldBanner={skipSoldBanner}
        />
      );
    case "BREAK":
      return <BreakScene model={frame.model} sponsor={frame.sponsors.find((s) => s.tier === "title")} />;
    case "SUMMARY":
      return <SummaryScene model={frame.model} auctionUnit={frame.settings?.auctionUnit ?? "rupee"} />;
    case "TOP5":
      return <Top5Scene model={frame.model} auctionUnit={frame.settings?.auctionUnit ?? "rupee"} />;
    case "TEAM":
      return <TeamScene model={frame.model} teams={frame.teams} auctionUnit={frame.settings?.auctionUnit ?? "rupee"} />;
  }
}

const SCENE_CHIP: Record<BroadcastFrame["scene"], string> = {
  CRICKET: "LIVE",
  WAITING: "STANDBY",
  AUCTION: "AUCTION",
  SOLD: "SOLD",
  UNSOLD: "UNSOLD",
  BREAK: "BREAK",
  SUMMARY: "SUMMARY",
  TOP5: "TOP 5",
  TEAM: "TEAM",
};

function FooterLeft({ frame }: { frame: BroadcastFrame }) {
  if (frame.scene === "CRICKET") {
    return <FooterStatus chip={frame.model.status.chip} text={frame.model.status.text} />;
  }
  const subtitle = frame.branding.tournamentAccent
    ? `${frame.branding.tournamentName} ${frame.branding.tournamentAccent}`
    : frame.branding.tournamentName;
  return <FooterStatus chip={SCENE_CHIP[frame.scene]} text={subtitle} />;
}

function FooterTicker({ frame }: { frame: BroadcastFrame }) {
  const auctionish = ["AUCTION", "SOLD", "UNSOLD", "TEAM", "WAITING"].includes(frame.scene);
  return auctionish && frame.teams.length ? (
    <TeamTicker teams={frame.teams} auctionUnit={frame.settings?.auctionUnit ?? "rupee"} />
  ) : (
    <SponsorTicker sponsors={frame.sponsors} />
  );
}

function FooterRight({ frame }: { frame: BroadcastFrame }) {
  return (
    <>
      <ConnectionStatus status={frame.feed.status} seconds={frame.feed.secondsSinceUpdate} />
      {frame.scene === "CRICKET" && <FooterStat label="CRR" value={frame.model.crr.toFixed(2)} />}
    </>
  );
}
