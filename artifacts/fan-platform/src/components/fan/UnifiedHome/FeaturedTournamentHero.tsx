import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { Link } from 'wouter';
import {
  Trophy,
  Calendar,
  MapPin,
  ArrowRight,
  Radio,
  Gavel,
  Tv,
  ExternalLink,
  Shield,
  Activity,
  Crown,
  Clock,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { TournamentSummary } from '../../../lib/api/types';
import { WatchLiveModal } from '../watch-live-modal';
import { isTestStreamUrl } from '../../../lib/stream-utils';
import {
  parseSponsorLogos,
  getSponsorsByPriority,
  SponsorPriorityType,
  type PrioritizedSponsor,
} from '@workspace/api-base/sponsor-priority';
import { cldUrl } from '../../../lib/cloudinary';
import { cn } from '../../../lib/utils';
import { formatShortAuctionAmount, normalizeAuctionUnit } from '../../../lib/format';
import { AnimatedNumberDisplay, BroadcastCountdown, fanPublicAsset } from '../broadcast-primitives';

interface SingleFeaturedSlideProps {
  t: TournamentSummary;
  slideIndex?: number;
  totalSlides?: number;
  hasMultipleSlides?: boolean;
  theme?: 'dark' | 'light';
}

/**
 * Individual self-contained hero slide component.
 * Isolates SSE scoring events, sponsor rotation timer, and video modals per tournament.
 */
const SingleFeaturedHeroSlide: React.FC<SingleFeaturedSlideProps> = ({
  t,
  slideIndex = 0,
  totalSlides = 1,
  hasMultipleSlides = false,
  theme = 'dark',
}) => {
  const isLight = theme === 'light';
  // Local live score state updated via SSE when a live match is active
  const [liveScore, setLiveScore] = useState<string | null>(
    t.liveMatchSummary?.scoreSummary ?? null,
  );
  const [liveTarget, setLiveTarget] = useState<string | null>(
    t.liveMatchSummary?.targetSummary ?? null,
  );
  const [watchLiveOpen, setWatchLiveOpen] = useState(false);

  const sport = (t.sport || 'cricket').toLowerCase();
  const isBadminton = sport === 'badminton';

  // Determine current active mode
  const isMatchLive = Boolean(
    t.liveState?.isLive && (t.liveState?.primaryLiveType === 'match' || t.liveMatchSummary),
  );
  const isAuctionLive = Boolean(
    t.liveState?.isLive && (t.liveState?.primaryLiveType === 'auction' || t.liveAuctionSummary),
  );
  const hasValidStream = Boolean(
    t.streamInfo?.enabled &&
      t.streamInfo?.streamUrl &&
      !isTestStreamUrl(t.streamInfo.streamUrl),
  );
  const isCompleted = t.status === 'COMPLETED';
  const isUpcoming = t.status === 'UPCOMING' || t.status === 'TODAY';

  // Extract all featured tournament sponsors prioritized
  const allSponsors = useMemo(() => {
    if (!t.sponsorLogos) return [];
    try {
      const parsed = parseSponsorLogos(t.sponsorLogos);
      return getSponsorsByPriority(parsed);
    } catch {
      return [];
    }
  }, [t.sponsorLogos]);

  // Group sponsors into batches of 4 each
  const sponsorBatches = useMemo(() => {
    if (allSponsors.length === 0) return [];
    const batches: PrioritizedSponsor[][] = [];
    const batchSize = 4;
    for (let i = 0; i < allSponsors.length; i += batchSize) {
      batches.push(allSponsors.slice(i, i + batchSize));
    }
    return batches;
  }, [allSponsors]);

  // Dynamic 3-second sponsor rotation when > 4 sponsors exist
  const [activeBatchIndex, setActiveBatchIndex] = useState(0);
  const [isFading, setIsFading] = useState(false);

  useEffect(() => {
    if (sponsorBatches.length <= 1) return;

    const interval = setInterval(() => {
      setIsFading(true);
      setTimeout(() => {
        setActiveBatchIndex((prev) => (prev + 1) % sponsorBatches.length);
        setIsFading(false);
      }, 250);
    }, 3000);

    return () => clearInterval(interval);
  }, [sponsorBatches.length]);

  const currentBatchSponsors = sponsorBatches[activeBatchIndex] || [];

  // Score display helper: parse main score (e.g. "0/0") and overs (e.g. "(0 ov)") to prevent awkward 2-row breaks
  const fullScoreStr = liveScore || t.liveMatchSummary?.scoreSummary || (isBadminton ? 'Game On' : '0/0 (0 ov)');
  const parsedScore = useMemo(() => {
    const s = (fullScoreStr || '').trim();
    const m = s.match(/^([^\(]+)(\(.*?\))?$/);
    if (m) {
      return {
        main: m[1].trim(),
        overs: m[2] ? m[2].trim() : '',
      };
    }
    return { main: s, overs: '' };
  }, [fullScoreStr]);

  // Real-time SSE listener scoped strictly to this tournament's featured live match
  useEffect(() => {
    const matchId = t.liveMatchSummary?.matchId;
    if (!isMatchLive || !matchId || !t.id) return;

    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/tournaments/${t.id}/scoring/events`);
      const handleState = (event: MessageEvent) => {
        try {
          const payload = JSON.parse(event.data);
          const innings =
            payload?.state?.innings?.[0] || payload?.innings?.[0] || payload?.summary?.innings;
          if (innings && typeof innings.runs === 'number') {
            setLiveScore(`${innings.runs}/${innings.wickets ?? 0} (${innings.overs ?? 0} ov)`);
          } else if (payload?.summary?.currentScore) {
            setLiveScore(payload.summary.currentScore);
          }
        } catch {
          // ignore parse errors
        }
      };
      es.addEventListener('scoring_state', handleState);
      es.onmessage = handleState;
    } catch {
      // EventSource not supported
    }

    return () => {
      if (es) {
        es.close();
      }
    };
  }, [t.id, t.liveMatchSummary?.matchId, isMatchLive]);

  return (
    <div className="relative w-full overflow-hidden">
      {/* ── Background Layer: Adaptive Broadcast Stadium Backdrop ── */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        <img
          src={
            t.mainBannerUrl
              ? t.mainBannerUrl
              : isBadminton
              ? fanPublicAsset('assets/branding/arena-badminton-spotlight.jpg')
              : fanPublicAsset('assets/branding/stadium-cricket-floodlights.jpg')
          }
          alt=""
          aria-hidden="true"
          className={cn(
            'h-full w-full object-cover object-center transition-transform duration-700',
            t.mainBannerUrl
              ? isLight
                ? 'opacity-15'
                : 'opacity-28'
              : isLight
              ? 'opacity-[0.12]'
              : 'opacity-[0.32]',
          )}
        />
        <div
          className={cn(
            'absolute inset-0 bg-gradient-to-r',
            isLight
              ? 'from-white/96 via-white/90 to-amber-50/75'
              : 'from-[#080E1C]/96 via-[#080E1C]/86 to-[#080E1C]/72',
          )}
        />
        <div
          className={cn(
            'absolute inset-0 bg-gradient-to-t',
            isLight
              ? 'from-white/90 via-transparent to-white/40'
              : 'from-[#080E1C] via-transparent to-[#080E1C]/50',
          )}
        />
      </div>

      <div
        className={cn(
          'relative z-10 grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-12 lg:items-center',
          hasMultipleSlides
            ? 'p-4 sm:p-5 md:p-6 lg:p-7 sm:px-12 md:px-14 pb-12 sm:pb-14'
            : 'p-4 sm:p-5 md:p-6 lg:p-7',
        )}
      >
        {/* ── Left Column: Headline Tournament Identity ── */}
        <div className="lg:col-span-7 flex flex-col justify-between min-w-0">
          {/* Header pill / badge */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-[11px] font-black uppercase tracking-widest shadow-sm',
                isLight
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-800'
                  : 'border-amber-400/60 bg-gradient-to-r from-amber-500/25 via-yellow-400/20 to-amber-500/25 text-amber-300',
              )}
            >
              <Sparkles size={12} className={cn(isLight ? 'text-amber-600' : 'text-amber-300')} />
              <span>Featured Spotlight</span>
            </span>

            {isMatchLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/50 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 shadow-sm">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                </span>
                Live Match
              </span>
            ) : isAuctionLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/50 bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 shadow-sm">
                <Gavel size={13} className="animate-bounce" />
                Live Auction
              </span>
            ) : hasValidStream ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-300">
                <Tv size={13} />
                Broadcast Stream
              </span>
            ) : isCompleted ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                <Trophy size={13} />
                Tournament Results
              </span>
            ) : (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider',
                  isLight
                    ? 'border-slate-200 bg-slate-100 text-slate-700'
                    : 'border-white/10 bg-white/10 text-slate-300',
                )}
              >
                {t.status || 'Active'}
              </span>
            )}

            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest border',
                isLight
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white/15 text-white border-white/20',
              )}
            >
              {t.sport || 'Sports'}
            </span>
          </div>

          {/* Foreground Tournament Logo & Name */}
          <div className="mb-3.5 flex items-center gap-3.5 sm:gap-4">
            <div
              className={cn(
                'relative flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 p-1.5 sm:p-2 shadow-xl backdrop-blur-xl transition-transform hover:scale-105 duration-200',
                isLight
                  ? 'border-amber-500/60 bg-white ring-2 ring-amber-500/10'
                  : 'border-amber-400/70 bg-slate-900/90 ring-2 ring-amber-400/15',
              )}
            >
              {t.logoUrl ? (
                <img
                  src={t.logoUrl}
                  alt={t.name}
                  className="h-full w-full object-contain filter drop-shadow-md"
                />
              ) : (
                <Trophy size={32} className="text-amber-500 dark:text-amber-400" />
              )}
            </div>

            <div className="min-w-0">
              <h2
                className={cn(
                  'font-display text-xl sm:text-2xl md:text-3xl lg:text-4xl font-black leading-tight tracking-tight uppercase line-clamp-2',
                  isLight
                    ? 'text-slate-900'
                    : 'text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]',
                )}
              >
                {t.name}
              </h2>

              <div
                className={cn(
                  'mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs',
                  isLight ? 'text-slate-600' : 'text-slate-300',
                )}
              >
                {t.venue && (
                  <div className="flex items-center gap-1">
                    <MapPin size={13} className="text-amber-500 dark:text-amber-400 shrink-0" />
                    <span className={cn('font-medium', isLight ? 'text-slate-700' : 'text-slate-200')}>
                      {t.venue}
                      {t.city ? `, ${t.city}` : ''}
                    </span>
                  </div>
                )}
                {t.auctionDate && (
                  <div className="flex items-center gap-1">
                    <Calendar size={13} className="text-amber-500 dark:text-amber-400 shrink-0" />
                    <span className="font-medium">
                      {new Date(t.auctionDate).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                      {t.auctionTime ? ` · ${t.auctionTime} hrs` : ''}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Modules enabled */}
          <div className="mb-3.5 flex flex-wrap gap-1.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">
            {t.auctionEnabled && (
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 border',
                  isLight
                    ? 'bg-amber-500/15 text-amber-800 border-amber-500/30'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                )}
              >
                Player Auction
              </span>
            )}
            {t.scoringEnabled && (
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 border',
                  isLight
                    ? 'bg-sky-500/15 text-sky-800 border-sky-500/30'
                    : 'bg-sky-500/20 text-sky-300 border-sky-500/30',
                )}
              >
                Live Scoring
              </span>
            )}
            {hasValidStream && !isCompleted && (
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 border flex items-center gap-1',
                  isLight
                    ? 'bg-emerald-500/15 text-emerald-800 border-emerald-500/30'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                )}
              >
                <Radio size={11} className="animate-pulse" /> Live Stream
              </span>
            )}
          </div>

          {/* ── Dynamic 3-Second Rotating Featured Sponsor Bar (Zero Mobile Clipping) ── */}
          {allSponsors.length > 0 && (
            <div
              className={cn(
                'mb-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 py-2 px-3 rounded-xl border max-w-full backdrop-blur-xl shadow-sm',
                isLight
                  ? 'bg-white/90 border-slate-200/90'
                  : 'bg-slate-900/80 border-white/10',
              )}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="flex items-center gap-1 shrink-0">
                  <Shield size={12} className="text-amber-500 dark:text-amber-400 shrink-0" />
                  <span
                    className={cn(
                      'text-[10px] font-black uppercase tracking-wider',
                      isLight ? 'text-slate-600' : 'text-slate-300',
                    )}
                  >
                    Partners:
                  </span>
                </div>

                <div
                  className={cn(
                    'flex flex-wrap items-center gap-1.5 sm:gap-2 transition-all duration-300 min-w-0',
                    isFading ? 'opacity-0 scale-95' : 'opacity-100 scale-100',
                  )}
                >
                  {currentBatchSponsors.map((sp, idx) => {
                    const isTitle =
                      sp.priorityType === SponsorPriorityType.TITLE ||
                      (sp.type || '').toLowerCase().includes('title');
                    const isCo =
                      sp.priorityType === SponsorPriorityType.CO_SPONSOR ||
                      (sp.type || '').toLowerCase().includes('co');
                    return (
                      <div
                        key={`${sp.url}-${idx}`}
                        className="flex items-center group/sp cursor-pointer shrink-0"
                        title={`${sp.name || 'Sponsor'} (${sp.type || 'Partner'})`}
                      >
                        <div
                          className={cn(
                            'h-10 w-14 sm:h-11 sm:w-16 rounded-lg bg-white p-1.5 flex items-center justify-center shadow-sm transition-transform duration-200 group-hover/sp:scale-105 border',
                            isTitle
                              ? 'border-amber-400 border-b-2 shadow-amber-500/20'
                              : isCo
                              ? 'border-sky-400 border-b-2 shadow-sky-500/15'
                              : 'border-slate-200/90',
                          )}
                        >
                          <img
                            src={cldUrl(sp.url, 'teamLogo') || sp.url}
                            alt={`${sp.name || 'Sponsor'}${sp.type ? ` — ${sp.type}` : ''}`}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pagination Dots cleanly anchored outside logo track */}
              {sponsorBatches.length > 1 && (
                <div
                  className={cn(
                    'flex items-center gap-1 pl-2 border-l shrink-0',
                    isLight ? 'border-slate-200' : 'border-white/15',
                  )}
                >
                  {sponsorBatches.map((_, bIdx) => (
                    <span
                      key={bIdx}
                      className={cn(
                        'h-1.5 rounded-full transition-all duration-300',
                        bIdx === activeBatchIndex
                          ? 'w-3 bg-amber-500 dark:bg-amber-400'
                          : isLight
                          ? 'w-1.5 bg-slate-300'
                          : 'w-1.5 bg-white/20',
                      )}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/${t.slug}`}
              className="relative overflow-hidden broadcast-cta-sheen inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 px-5 sm:px-6 min-h-[44px] font-black text-slate-950 uppercase tracking-wider text-xs sm:text-sm shadow-xl shadow-amber-500/25 transition-all hover:shadow-amber-500/40 hover:scale-[1.02] cursor-pointer duration-200"
            >
              <span>
                {isMatchLive
                  ? isBadminton
                    ? 'Open Live Matches'
                    : 'Open Live Scorecard'
                  : isAuctionLive
                  ? 'Open Live Auction'
                  : isCompleted
                  ? 'Explore Season Archive'
                  : 'Enter Fan Arena'}
              </span>
              <ArrowRight size={16} />
            </Link>

            {hasValidStream && t.streamInfo?.streamUrl && !isCompleted && (
              <>
                <button
                  type="button"
                  onClick={() => setWatchLiveOpen(true)}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 min-h-[44px] font-semibold text-xs sm:text-sm backdrop-blur-sm transition-all cursor-pointer shadow-md',
                    isLight
                      ? 'border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-emerald-500/50 bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 hover:text-white shadow-emerald-500/10',
                  )}
                  aria-label="Watch live stream broadcast"
                >
                  <Tv size={15} />
                  <span>Watch Live</span>
                  <ExternalLink size={13} className="opacity-70" />
                </button>
                <WatchLiveModal
                  isOpen={watchLiveOpen}
                  onClose={() => setWatchLiveOpen(false)}
                  tournamentName={t.name}
                  streamUrl={t.streamInfo.streamUrl}
                  isLive={isMatchLive || isAuctionLive}
                />
              </>
            )}
          </div>
        </div>

        {/* ── Right Column: Dynamic Adaptive Primetime Arena Card ── */}
        <div className="lg:col-span-5 min-w-0">
          {/* 1. Live Match Head-to-Head Arena Card (Cricket / Badminton) */}
          {isMatchLive && t.liveMatchSummary && (
            <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-white/10 bg-gradient-to-b from-slate-900/90 via-slate-900/95 to-slate-950/95 p-3.5 sm:p-4.5 md:p-5 text-white shadow-2xl shadow-black/60 backdrop-blur-xl">
              {/* Top ambient highlight line */}
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-amber-500/60 via-yellow-400/80 to-amber-500/60" />

              {/* Arena Header */}
              <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <Activity size={14} className="animate-pulse" />
                  <span>
                    {t.liveMatchSummary.matchLabel || (isBadminton ? 'Court 1 Live' : 'Match Arena')}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                  </span>
                  Scoring Live
                </span>
              </div>

              {/* VS Battle Arena: Team 1 vs Team 2 */}
              <div className="my-3 flex items-center justify-between gap-1.5 sm:gap-2.5">
                {/* Team 1 (Home) */}
                <div className="flex flex-col items-center text-center shrink-0 w-16 sm:w-20">
                  <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-white p-1 shadow-md border border-slate-200 flex items-center justify-center overflow-hidden mb-1">
                    {t.liveMatchSummary.homeTeam.logoUrl ? (
                      <img
                        src={t.liveMatchSummary.homeTeam.logoUrl}
                        alt=""
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="font-display font-black text-slate-900 text-sm sm:text-base">
                        {t.liveMatchSummary.homeTeam.shortName || 'HOM'}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-[11px] sm:text-xs text-white line-clamp-2 leading-tight max-w-full">
                    {t.liveMatchSummary.homeTeam.name}
                  </span>
                </div>

                {/* Scoreboard Centerpiece */}
                <div className="flex-1 min-w-0 flex flex-col items-center text-center px-1">
                  <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-slate-400 mb-0.5">
                    LIVE SCORE
                  </span>
                  <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-950/90 border border-amber-400/50 shadow-inner shadow-black/80 w-full flex flex-col items-center justify-center">
                    <div className="flex items-baseline justify-center gap-1 sm:gap-1.5 whitespace-nowrap">
                      <AnimatedNumberDisplay
                        value={parsedScore.main}
                        className="font-display text-xl sm:text-2xl font-black text-amber-400 tracking-tight drop-shadow-[0_0_10px_rgba(245,158,11,0.5)] leading-none"
                      />
                      {parsedScore.overs && (
                        <span className="font-display font-bold text-xs sm:text-sm text-amber-300/85 leading-none tabular-nums">
                          {parsedScore.overs}
                        </span>
                      )}
                    </div>
                    {liveTarget ? (
                      <p className="text-[9px] sm:text-[10px] font-bold text-emerald-400 mt-0.5 truncate max-w-full">{liveTarget}</p>
                    ) : (
                      <span className="text-[8px] sm:text-[9px] font-bold text-slate-500 mt-0.5 uppercase tracking-widest">
                        Innings 1
                      </span>
                    )}
                  </div>
                </div>

                {/* Team 2 (Away) */}
                <div className="flex flex-col items-center text-center shrink-0 w-16 sm:w-20">
                  <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-white p-1 shadow-md border border-slate-200 flex items-center justify-center overflow-hidden mb-1">
                    {t.liveMatchSummary.awayTeam.logoUrl ? (
                      <img
                        src={t.liveMatchSummary.awayTeam.logoUrl}
                        alt=""
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="font-display font-black text-slate-900 text-sm sm:text-base">
                        {t.liveMatchSummary.awayTeam.shortName || 'AWY'}
                      </span>
                    )}
                  </div>
                  <span className="font-bold text-[11px] sm:text-xs text-white line-clamp-2 leading-tight max-w-full">
                    {t.liveMatchSummary.awayTeam.name}
                  </span>
                </div>
              </div>

              {/* Action Link */}
              <Link
                href={`/${t.slug}`}
                className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs font-black uppercase tracking-wider text-amber-400 hover:text-amber-300 transition-colors min-h-[40px] rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10"
              >
                <span>
                  {isBadminton
                    ? 'Open Live Matches & Courts'
                    : 'Open Live Scorecard & Ball-by-Ball'}
                </span>
                <ArrowRight size={13} />
              </Link>
            </div>
          )}

          {/* 2. Live Auction Hammer Card */}
          {isAuctionLive && t.liveAuctionSummary && !isMatchLive && (
            <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-amber-500/40 bg-gradient-to-b from-slate-900/90 via-slate-900/95 to-slate-950/95 p-3.5 sm:p-4.5 md:p-5 text-white shadow-[0_0_35px_rgba(245,158,11,0.18)] backdrop-blur-xl">
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500" />

              <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Gavel size={14} /> On The Hammer
                </span>
                <span className="text-[10px] font-bold uppercase text-slate-400 tabular-nums">
                  {t.liveAuctionSummary.soldCount} Sold · {t.liveAuctionSummary.unsoldCount} Unsold
                </span>
              </div>

              <div className="my-3 flex items-center gap-3 sm:gap-4">
                {t.liveAuctionSummary.currentPlayerPhotoUrl ? (
                  <img
                    src={t.liveAuctionSummary.currentPlayerPhotoUrl}
                    alt={t.liveAuctionSummary.currentPlayerName || 'Player'}
                    className="h-16 w-16 sm:h-18 sm:w-18 rounded-xl object-cover border-2 border-amber-400/50 shadow-md ring-2 ring-amber-400/20 shrink-0"
                  />
                ) : (
                  <div className="h-16 w-16 sm:h-18 sm:w-18 rounded-xl bg-amber-500/10 border-2 border-amber-400/50 flex items-center justify-center text-amber-400 font-display font-black text-xl shrink-0">
                    {t.liveAuctionSummary.currentPlayerName?.slice(0, 2).toUpperCase() || 'PL'}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <p className="font-display text-base sm:text-lg font-black text-white leading-tight break-words uppercase">
                    {t.liveAuctionSummary.currentPlayerName || 'Player on Deck'}
                  </p>
                  <p className="text-xs text-slate-400 font-medium leading-snug break-words">
                    {t.liveAuctionSummary.currentPlayerRole ||
                      t.liveAuctionSummary.currentPlayerCategory ||
                      'Auction Pool'}
                  </p>

                  <div className="mt-1.5">
                    <span className="text-[9px] uppercase font-bold text-slate-400">
                      Current Hammer Bid
                    </span>
                    <div className="font-display text-xl sm:text-2xl font-black text-amber-400 drop-shadow-[0_0_10px_rgba(245,158,11,0.5)] leading-tight">
                      <AnimatedNumberDisplay
                        value={
                          t.liveAuctionSummary.currentBid
                            ? formatShortAuctionAmount(
                                t.liveAuctionSummary.currentBid,
                                normalizeAuctionUnit(t.auctionUnit),
                              )
                            : 'Awaiting opening bid'
                        }
                      />
                    </div>
                    {t.liveAuctionSummary.currentBidTeamName && (
                      <p className="text-xs text-slate-300 font-semibold leading-snug break-words">
                        by {t.liveAuctionSummary.currentBidTeamName}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <Link
                href={`/${t.slug}`}
                className="mt-3 flex items-center justify-center min-h-[40px] text-center text-xs font-black uppercase tracking-wider text-amber-400 hover:text-amber-300 transition-colors rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10"
              >
                Open Live Auction Room →
              </Link>
            </div>
          )}

          {/* 3. Upcoming Tournament Countdown & Broadcast Hype Card */}
          {!isMatchLive && !isAuctionLive && isUpcoming && (
            <div
              className={cn(
                'rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-xl backdrop-blur-md',
                isLight
                  ? 'border-amber-500/25 bg-white/85 text-slate-900'
                  : 'border-white/10 bg-slate-900/75 text-white',
              )}
            >
              <div className="mb-3 flex items-center justify-between">
                <span
                  className={cn(
                    'flex items-center gap-2 text-xs font-black uppercase tracking-wider',
                    isLight ? 'text-amber-700' : 'text-amber-400',
                  )}
                >
                  <Clock size={15} className="animate-pulse" />
                  <span>Countdown to Arena</span>
                </span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                    isLight ? 'bg-amber-500/15 text-amber-800' : 'bg-white/10 text-slate-300',
                  )}
                >
                  {t.auctionEnabled && t.scoringEnabled
                    ? 'Auction + Matchday'
                    : t.auctionEnabled
                    ? 'Auction Night'
                    : 'Matchday'}
                </span>
              </div>

              {t.auctionDate ? (
                <BroadcastCountdown
                  targetDate={t.auctionDate}
                  targetTime={t.auctionTime}
                  variant={theme}
                />
              ) : (
                <div
                  className={cn(
                    'rounded-xl p-3 border',
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/[0.06]',
                  )}
                >
                  <p className="text-xs font-bold">Schedule Opening Soon</p>
                  <p className={cn('text-[11px] mt-0.5', isLight ? 'text-slate-500' : 'text-slate-400')}>
                    Teams & player rosters are open to preview inside the arena.
                  </p>
                </div>
              )}

              <div
                className={cn(
                  'mt-3 flex items-center justify-between rounded-xl px-3 py-2 text-xs border',
                  isLight ? 'bg-slate-50/90 border-slate-200/80' : 'bg-white/[0.03] border-white/[0.06]',
                )}
              >
                <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Arena Preview</span>
                <span className="font-bold">Teams · Purses · Schedule</span>
              </div>

              <Link
                href={`/${t.slug}`}
                className={cn(
                  'mt-3 flex items-center justify-center min-h-[40px] text-center text-xs font-black uppercase tracking-wider transition-colors rounded-xl border',
                  isLight
                    ? 'text-amber-700 hover:text-amber-800 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/25'
                    : 'text-amber-400 hover:text-amber-300 bg-white/[0.04] hover:bg-white/[0.08] border-white/10',
                )}
              >
                Preview Teams &amp; Rosters →
              </Link>
            </div>
          )}

          {/* 4. Concluded Tournament Card */}
          {!isMatchLive && !isAuctionLive && isCompleted && (
            <div
              className={cn(
                'rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-xl backdrop-blur-md',
                isLight
                  ? 'border-emerald-500/25 bg-white/85 text-slate-900'
                  : 'border-white/10 bg-slate-900/75 text-white',
              )}
            >
              <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <Trophy size={15} />
                <span>Season Wrap &amp; Champions Archive</span>
              </div>

              <div
                className={cn(
                  'rounded-xl p-3.5 border',
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.03] border-white/[0.06]',
                )}
              >
                <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                  Archive Ready
                </p>
                <p className="font-bold text-xs sm:text-sm mt-0.5">
                  Top Buys, Squads &amp; Final Scorecards
                </p>
                <p className={cn('text-xs mt-0.5', isLight ? 'text-slate-500' : 'text-slate-400')}>
                  Explore every hammer result and match summary from this season.
                </p>
              </div>

              <Link
                href={`/${t.slug}`}
                className={cn(
                  'mt-4 flex items-center justify-center min-h-[40px] text-center text-xs font-black uppercase tracking-wider transition-colors rounded-xl border',
                  isLight
                    ? 'text-amber-700 hover:text-amber-800 bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/25'
                    : 'text-amber-400 hover:text-amber-300 bg-white/[0.04] hover:bg-white/[0.08] border-white/10',
                )}
              >
                View Season Recap &amp; Squads →
              </Link>
            </div>
          )}

          {/* 5. Fallback Showcase Card */}
          {!isMatchLive && !isAuctionLive && !isUpcoming && !isCompleted && (
            <div
              className={cn(
                'rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-xl backdrop-blur-md',
                isLight
                  ? 'border-slate-200 bg-white/85 text-slate-900'
                  : 'border-white/10 bg-slate-900/75 text-white',
              )}
            >
              <div className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Shield size={15} className="text-amber-500" />
                <span>Tournament Showcase</span>
              </div>

              <div className="space-y-3">
                <div
                  className={cn(
                    'rounded-xl p-3 border',
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.03] border-white/[0.06]',
                  )}
                >
                  <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                    Location &amp; Ground
                  </p>
                  <p className="font-bold text-xs sm:text-sm mt-0.5">
                    {t.venue || 'Venue confirmed soon'}
                  </p>
                  {t.city && <p className="text-xs text-slate-400">{t.city}</p>}
                </div>
              </div>

              <div className="mt-4 border-t border-slate-200 dark:border-white/10 pt-3 flex items-center justify-between text-xs text-slate-400">
                <span>Verified Public Tournament</span>
                <span className="font-bold text-amber-500 dark:text-amber-400">BidWar Arena</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface FeaturedHeroProps {
  tournaments?: TournamentSummary[];
  t?: TournamentSummary;
  theme?: 'dark' | 'light';
}

/**
 * Featured tournament hero section with smooth auto-rotating carousel supporting up to 3 featured tournaments.
 * Smooth cross-slide animations, pause on hover/focus, swipe gestures, and desktop navigation controls.
 */
export const FeaturedTournamentHero: React.FC<FeaturedHeroProps> = ({
  tournaments,
  t,
  theme = 'dark',
}) => {
  const isLight = theme === 'light';
  // Cap at maximum 3 featured tournaments
  const items = useMemo(() => {
    if (tournaments && tournaments.length > 0) {
      return tournaments.slice(0, 3);
    }
    return t ? [t] : [];
  }, [tournaments, t]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  // Bounds check if items array dynamically changes
  useEffect(() => {
    if (currentIndex >= items.length && items.length > 0) {
      setCurrentIndex(0);
    }
  }, [items.length, currentIndex]);

  // Touch gesture support for mobile swiping
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);
  const minSwipeDistance = 45;

  const handlePrev = useCallback(() => {
    if (items.length <= 1) return;
    setCurrentIndex((prev) => (prev === 0 ? items.length - 1 : prev - 1));
  }, [items.length]);

  const handleNext = useCallback(() => {
    if (items.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % items.length);
  }, [items.length]);

  const goToSlide = useCallback((index: number) => {
    setCurrentIndex(index);
  }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    touchEndX.current = null;
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const onTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return;
    const distance = touchStartX.current - touchEndX.current;
    if (distance > minSwipeDistance) {
      handleNext();
    } else if (distance < -minSwipeDistance) {
      handlePrev();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  // Auto-slide interval: 7s per tournament, paused on hover or focus
  useEffect(() => {
    if (items.length <= 1 || isHovered) return;

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % items.length);
    }, 7000);

    return () => clearInterval(interval);
  }, [items.length, isHovered]);

  if (items.length === 0) {
    return null;
  }

  const hasMultiple = items.length > 1;

  return (
    <section
      aria-roledescription={hasMultiple ? 'carousel' : undefined}
      aria-label="Featured Tournaments Spotlight"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      className={cn(
        'group/carousel relative mb-6 sm:mb-8 overflow-hidden rounded-2xl sm:rounded-3xl border shadow-2xl transition-all',
        isLight
          ? 'border-amber-500/35 bg-gradient-to-br from-white via-slate-50 to-amber-50/70 text-slate-900 shadow-slate-200/70'
          : 'border-amber-500/35 bg-gradient-to-br from-[#080E1C] via-[#0E172E] to-[#0A1224] text-white dark:border-amber-400/30',
      )}
    >
      {/* ── Top subtle gold highlight ── */}
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400/80 to-transparent z-20 pointer-events-none" />

      {/* ── Traveling Star Sparkle Orbiting Along Border (Authentic 4-Point Concave Needle Diamond Sparkle Star) ── */}
      <div className="animate-border-sparkle -translate-x-1/2 -translate-y-1/2 pointer-events-none">
        <div className="relative flex items-center justify-center animate-spin [animation-duration:6s]">
          {/* Primary Sharp 4-Point Star with Curved Needle Points */}
          <svg
            viewBox="0 0 24 24"
            className="h-6 w-6 text-amber-200 fill-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.95)]"
          >
            <path d="M12 0C12 7.2 14.8 12 24 12C14.8 12 12 16.8 12 24C12 16.8 9.2 12 0 12C9.2 12 12 7.2 12 0Z" />
          </svg>
          {/* Secondary 4-Point Star Rotated at 45° for Brilliant 8-Point Diamond Twinkle */}
          <svg
            viewBox="0 0 24 24"
            className="absolute h-4 w-4 rotate-45 text-yellow-100 fill-white drop-shadow-[0_0_6px_rgba(255,255,255,1)] opacity-95"
          >
            <path d="M12 0C12 7.2 14.8 12 24 12C14.8 12 12 16.8 12 24C12 16.8 9.2 12 0 12C9.2 12 12 7.2 12 0Z" />
          </svg>
          {/* Brilliant Pinpoint Center Core */}
          <div className="absolute h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_6px_#fff]" />
        </div>
      </div>

      {/* ── Carousel Slide Track (Silky Smooth, Natural Ease-in-Out Glide) ── */}
      <div
        className="flex w-full transition-transform duration-700 ease-in-out will-change-transform"
        style={{ transform: `translateX(-${currentIndex * 100}%)` }}
      >
        {items.map((tournament, idx) => {
          const isCurrent = currentIndex === idx;
          return (
            <div
              key={tournament.id || idx}
              className={cn(
                'w-full shrink-0 flex-none relative transition-opacity duration-700 ease-in-out',
                hasMultiple && !isCurrent
                  ? 'opacity-40 pointer-events-none'
                  : 'opacity-100',
              )}
              aria-hidden={hasMultiple && !isCurrent}
            >
              <SingleFeaturedHeroSlide
                t={tournament}
                slideIndex={idx}
                totalSlides={items.length}
                hasMultipleSlides={hasMultiple}
                theme={theme}
              />
            </div>
          );
        })}
      </div>

      {/* ── Desktop Navigation Chevron Controls (Only rendered when > 1 slide) ── */}
      {hasMultiple && (
        <>
          {/* Previous Button */}
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous featured tournament"
            className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full bg-slate-950/75 border border-white/20 text-white shadow-xl backdrop-blur-md transition-all hover:bg-amber-400 hover:text-slate-950 hover:border-amber-400 hover:scale-105 active:scale-95 cursor-pointer opacity-80 group-hover/carousel:opacity-100 duration-200"
          >
            <ChevronLeft size={18} />
          </button>

          {/* Next Button */}
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next featured tournament"
            className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 h-9 w-9 items-center justify-center rounded-full bg-slate-950/75 border border-white/20 text-white shadow-xl backdrop-blur-md transition-all hover:bg-amber-400 hover:text-slate-950 hover:border-amber-400 hover:scale-105 active:scale-95 cursor-pointer opacity-80 group-hover/carousel:opacity-100 duration-200"
          >
            <ChevronRight size={18} />
          </button>

          {/* ── Bottom Carousel Indicators & Play/Pause State ── */}
          <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-950/80 border border-white/15 backdrop-blur-md shadow-lg">
            {items.map((tournament, i) => (
              <button
                key={tournament.id || i}
                type="button"
                onClick={() => goToSlide(i)}
                aria-label={`Go to slide ${i + 1} (${tournament.name})`}
                className={cn(
                  'h-2 rounded-full transition-all duration-700 ease-out cursor-pointer',
                  currentIndex === i
                    ? 'w-7 bg-gradient-to-r from-amber-400 to-yellow-400 shadow-xs shadow-amber-400/50'
                    : 'w-2 bg-white/30 hover:bg-white/60',
                )}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};
