import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Eye,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Tv,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePublicBranding } from "@/lib/initial-data/use-public-branding";
import { getBrandLogoAlt, getBrandWordmarkSrc, getPublicBrandLogoSrc } from "@/lib/brand-assets";
import { BrandLogoImage } from "@/components/brand-logo-image";
import {
  formatPoints,
  PLAYERS_QUEUE,
  TOURNAMENT_NAME,
  type SimulatorScreen,
} from "./simulator/simulator-data";
import { useSimulatorVoiceGuide } from "./simulator/useSimulatorVoiceGuide";
import { useAuctionSimulatorEngine } from "./simulator/useAuctionSimulatorEngine";
import { SimulatorLedView } from "./simulator/SimulatorLedView";
import { SimulatorObsView } from "./simulator/SimulatorObsView";
import { SimulatorTeamBidView } from "./simulator/SimulatorTeamBidView";
import { SimulatorOperatorDesk } from "./simulator/SimulatorOperatorDesk";

export function ActualBidwarLogo({ className = "h-6 w-auto object-contain" }: { className?: string }) {
  const { logos, iconVersion, brandName } = usePublicBranding();
  const adminWordmark = getBrandWordmarkSrc(logos, ["mainReverse", "main"]);
  const src =
    adminWordmark ||
    getPublicBrandLogoSrc(["mainReverse", "main"], iconVersion) ||
    "/assets/branding/bidwar-reverse-logo-official.png";

  return (
    <BrandLogoImage
      src={src}
      alt={getBrandLogoAlt(brandName || "BidWar")}
      className={className}
      width={120}
      height={32}
      loading="eager"
      fallback={
        <div className="font-display font-black text-sm text-yellow-400 flex items-center leading-none">
          bid<span className="text-white">WAR</span>
        </div>
      }
    />
  );
}

const SCREEN_CARDS: {
  key: SimulatorScreen;
  title: string;
  subtitle: string;
  badge: string;
  icon: typeof Tv;
  accent: string;
}[] = [
  {
    key: "led",
    title: "Live LED Screen",
    subtitle: "Venue big-screen with player card, giant bid, hammer timer & team purses.",
    badge: "Stage Display",
    icon: Tv,
    accent: "border-amber-400/40 bg-amber-500/10 text-amber-300",
  },
  {
    key: "obs",
    title: "OBS Live Streaming",
    subtitle: "YouTube & Facebook 1080p60 broadcast lower-thirds over your camera feed.",
    badge: "Broadcast Overlay",
    icon: Video,
    accent: "border-cyan-400/40 bg-cyan-500/10 text-cyan-300",
  },
  {
    key: "team",
    title: "Team Bid Screen",
    subtitle: "Team owner mobile/tablet console with real-time purse & max-bid guard.",
    badge: "Owner App",
    icon: Eye,
    accent: "border-emerald-400/40 bg-emerald-500/10 text-emerald-300",
  },
];

export function AuctionExperienceSimulator({ onStartTrial }: { onStartTrial?: () => void }) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  const voice = useSimulatorVoiceGuide(isModalOpen);
  const engine = useAuctionSimulatorEngine({
    isActiveModal: isModalOpen,
    onStepTrigger: voice.triggerBrief,
  });

  const openSimulator = (initialTab: SimulatorScreen = "led") => {
    engine.selectScreen(initialTab);
    setIsModalOpen(true);
    setTimeout(() => {
      voice.triggerBrief(
        initialTab === "obs" ? "tab_obs" : initialTab === "team" ? "tab_team" : "welcome_led",
        true,
      );
    }, 120);
  };

  const closeSimulator = () => {
    voice.stopSpeech();
    setIsModalOpen(false);
  };

  useEffect(() => {
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSimulator();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isModalOpen]);

  const previewPlayer = PLAYERS_QUEUE[0];

  return (
    <>
      {/* ─── COMPACT HOMEPAGE TEASER CARD (FITS IN ONE GLANCE) ─── */}
      <div
        className="relative rounded-xl border border-white/10 bg-[#080d1a] p-4 sm:p-5 text-white select-none"
        style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
      >
        {/* Mobile summary preview (preserves homepage mobile chrome contract) */}
        <div
          data-mobile-auction-preview=""
          className="md:hidden mb-4 rounded-xl border border-amber-400/25 bg-[#0c1324] p-3 flex items-center gap-3"
        >
          <img
            src={previewPlayer.photoUrl}
            alt={previewPlayer.name}
            className="w-12 h-14 rounded-lg object-cover object-top border border-amber-400/40 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-mono uppercase text-amber-300 font-bold">
              {TOURNAMENT_NAME}
            </div>
            <div className="text-sm font-black uppercase truncate">{previewPlayer.name}</div>
            <div className="text-xs font-mono text-emerald-300 font-bold">
              {formatPoints(previewPlayer.basePrice)} · Delhi Devils Leading
            </div>
          </div>
        </div>

        {/* Desktop Compact Preview + 3 Screen Launchers */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Left: Live Lot Snapshot + Launch CTA */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-3 rounded-xl border border-amber-400/25 bg-gradient-to-br from-[#0e1629] to-[#070b14] p-4">
            <div className="flex items-center justify-between gap-2">
              <ActualBidwarLogo className="h-5 w-auto object-contain" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300 uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Audio-Guided Demo
              </span>
            </div>

            <div className="hidden md:block">
              <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/40 p-3">
                <img
                  src={previewPlayer.photoUrl}
                  alt={previewPlayer.name}
                  className="w-14 h-16 rounded-lg object-cover object-top border border-amber-400/40 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-mono uppercase text-amber-400 font-bold">
                    Lot #1 · {previewPlayer.role}
                  </div>
                  <div className="text-base font-black uppercase tracking-wide text-white truncate">
                    {previewPlayer.name}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-sm font-black font-mono text-emerald-300">
                      {formatPoints(previewPlayer.basePrice)}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      · 3 Teams · 10L Purse
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openSimulator("led")}
              className="w-full min-h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all cursor-pointer active:scale-[0.99]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Launch Live Auction Simulator</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <p className="text-[11px] text-slate-400 text-center">
              Opens full-screen interactive room with voice guide &amp; live Operator Desk
            </p>
          </div>

          {/* Right: 3 Real Screen Cards */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SCREEN_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => openSimulator(card.key)}
                  className="group text-left rounded-xl border border-white/10 hover:border-amber-400/50 bg-[#0d1426] hover:bg-[#121b33] p-3.5 flex flex-col justify-between gap-3 transition-all cursor-pointer min-h-11"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[9px] font-mono font-bold uppercase ${card.accent}`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{card.badge}</span>
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-white group-hover:text-amber-300 transition-colors">
                      {card.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      {card.subtitle}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] font-mono font-bold text-amber-300">
                    <span>Preview Screen</span>
                    <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ─── FULL-SCREEN SIMULATOR POPUP (SINGLE SCREEN, ZERO SCROLL) ─── */}
      {isModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="BidWar Live Auction Simulator"
            className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
            style={{ fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
          >
            <div className="w-full max-w-[1440px] h-full max-h-[92vh] rounded-2xl border border-white/15 bg-[#060913] text-white shadow-2xl flex flex-col overflow-hidden">
              {/* Top Control Bar */}
              <div className="px-3 sm:px-4 py-2.5 bg-[#0b101e] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
                {/* Screen Switcher (3 Real Screens — Live Viewer Removed) */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mr-1 hidden sm:inline">
                    Screen:
                  </span>
                  {SCREEN_CARDS.map((tab) => {
                    const Icon = tab.icon;
                    const active = engine.activeScreen === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => engine.selectScreen(tab.key)}
                        className={`min-h-10 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
                          active
                            ? "bg-amber-400 text-black shadow"
                            : "bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.title}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Audio Brief Mute, SFX Mute, Reset, Close */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={voice.toggleVoice}
                    className={`min-h-10 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      voice.voiceEnabled
                        ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                        : "bg-white/5 border-white/10 text-slate-400"
                    }`}
                    title="Toggle step-by-step voice explanation"
                  >
                    {voice.voiceEnabled ? (
                      <Mic className={`h-3.5 w-3.5 ${voice.isSpeaking ? "animate-pulse" : ""}`} />
                    ) : (
                      <MicOff className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {voice.voiceEnabled ? "Voice On" : "Voice Muted"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => engine.setSfxMuted((m) => !m)}
                    className={`min-h-10 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      !engine.sfxMuted
                        ? "bg-amber-400/15 border-amber-400/40 text-amber-300"
                        : "bg-white/5 border-white/10 text-slate-400"
                    }`}
                    title="Toggle auction sound effects"
                  >
                    {!engine.sfxMuted ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden md:inline">
                      {!engine.sfxMuted ? "SFX On" : "SFX Muted"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      engine.handleReset();
                      voice.resetVoiceGuide();
                      voice.triggerBrief("welcome_led", true);
                    }}
                    className="min-h-10 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-slate-200 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={closeSimulator}
                    aria-label="Close simulator"
                    className="min-h-10 px-2.5 py-1.5 rounded-lg border border-red-400/30 bg-red-500/15 hover:bg-red-500/30 text-red-200 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                    <span className="hidden sm:inline">Close</span>
                  </button>
                </div>
              </div>

              {/* 1-Line Guided Subtitle Bar */}
              <div className="px-4 py-1.5 bg-[#0e1629] border-b border-amber-400/20 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/40 text-[10px] font-mono font-bold uppercase text-amber-300 shrink-0">
                    {voice.activeBrief.label}
                  </span>
                  <p className="text-xs text-slate-200 truncate">{voice.activeBrief.text}</p>
                </div>
                {onStartTrial && (
                  <button
                    type="button"
                    onClick={() => {
                      closeSimulator();
                      onStartTrial();
                    }}
                    className="hidden lg:inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-300 hover:text-amber-200 shrink-0 cursor-pointer"
                  >
                    <span>Start Free Trial</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Main Single-Screen Two-Column Workspace */}
              <div className="flex-1 min-h-0 p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-y-auto lg:overflow-hidden">
                <div className="lg:col-span-8 min-h-0 h-full flex flex-col">
                  {engine.activeScreen === "led" && (
                    <SimulatorLedView
                      player={engine.currentPlayer}
                      bid={engine.currentBid}
                      leadingTeam={engine.leadingTeam}
                      teams={engine.teams}
                      hasTeamBid={engine.hasTeamBid}
                      status={engine.status}
                      timer={engine.timerSeconds}
                      remainingLots={engine.remainingLots}
                      totalLots={engine.totalLots}
                      ledSubView={engine.ledSubView}
                      soldRecords={engine.soldRecords}
                      bidLadder={engine.bidLadder}
                      randomPlayerReveal={engine.randomPlayerReveal}
                    />
                  )}

                  {engine.activeScreen === "obs" && (
                    <SimulatorObsView
                      player={engine.currentPlayer}
                      bid={engine.currentBid}
                      leadingTeam={engine.leadingTeam}
                      teams={engine.teams}
                      hasTeamBid={engine.hasTeamBid}
                      status={engine.status}
                      timer={engine.timerSeconds}
                      bidLadder={engine.bidLadder}
                    />
                  )}

                  {engine.activeScreen === "team" && (
                    <SimulatorTeamBidView
                      player={engine.currentPlayer}
                      bid={engine.currentBid}
                      leadingTeam={engine.leadingTeam}
                      userTeam={engine.userTeam}
                      teams={engine.teams}
                      hasTeamBid={engine.hasTeamBid}
                      status={engine.status}
                      timer={engine.timerSeconds}
                      soldRecords={engine.soldRecords}
                      onQuickBid={engine.handleTeamBid}
                    />
                  )}
                </div>

                <div className="lg:col-span-4 min-h-0 h-full">
                  <SimulatorOperatorDesk
                    player={engine.currentPlayer}
                    bid={engine.currentBid}
                    status={engine.status}
                    teams={engine.teams}
                    leadingTeam={engine.leadingTeam}
                    hasTeamBid={engine.hasTeamBid}
                    timer={engine.timerSeconds}
                    soldCount={engine.soldCount}
                    remainingLots={engine.remainingLots}
                    activeScreen={engine.activeScreen}
                    ledSubView={engine.ledSubView}
                    rivalAutoBidNote={engine.rivalAutoBidNote}
                    onSetLedSubView={engine.setLedSubView}
                    onSold={engine.handleSold}
                    onUnsold={engine.handleUnsold}
                    onNext={engine.handleNextPlayer}
                    onRaiseBid={engine.handleRaiseBid}
                  />
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
