import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { apiClient } from '../lib/api/client';
import { TournamentSummary, FanDiscoveryResponse } from '../lib/api/types';
import { ActivityTicker } from '../components/ActivityTicker';
import { Header } from '../components/Header';
import { FeaturedTournamentHero } from '../components/fan/UnifiedHome/FeaturedTournamentHero';
import { TournamentSection } from '../components/fan/UnifiedHome/TournamentSection';
import { TrialTournamentCard } from '../components/fan/UnifiedHome/TrialTournamentCard';
import { BrandLogoImage } from '../components/brand-logo-image';
import { fanPublicAsset } from '../components/fan/broadcast-primitives';
import { useBranding } from '../hooks/use-branding';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import {
  Search,
  Loader2,
  Trophy,
  Radio,
  Calendar,
  Filter,
  X,
  RefreshCw,
  Sparkles,
  MapPin,
  Shield,
  SlidersHorizontal,
  Check,
  RotateCcw,
} from 'lucide-react';

const SPORTS = [
  { label: 'All Sports', value: 'All' },
  { label: 'Cricket', value: 'Cricket' },
  { label: 'Badminton', value: 'Badminton' },
] as const;

const STATUS_TABS = ['All', 'Live', 'Upcoming', 'Completed'] as const;
type StatusTab = (typeof STATUS_TABS)[number];

const MODULE_OPTIONS = [
  { label: 'All Modules', value: 'All' },
  { label: 'Auction', value: 'Auction' },
  { label: 'Scoring', value: 'Scoring' },
  { label: 'Both', value: 'Both' },
] as const;
type ModuleOption = (typeof MODULE_OPTIONS)[number]['value'];

/** Parses URL query parameters into validated filter states */
function parseInitialFilters() {
  if (typeof window === 'undefined') {
    return {
      search: '',
      city: '',
      status: 'All' as StatusTab,
      sport: 'All',
      module: 'All' as ModuleOption,
    };
  }

  const sp = new URLSearchParams(window.location.search);
  const qSearch = sp.get('search') || '';
  const qCity = sp.get('city') || '';

  const qStatusRaw = (sp.get('status') || '').toLowerCase();
  const qStatus: StatusTab =
    qStatusRaw === 'live'
      ? 'Live'
      : qStatusRaw === 'upcoming'
      ? 'Upcoming'
      : qStatusRaw === 'completed'
      ? 'Completed'
      : 'All';

  const qSportRaw = (sp.get('sport') || '').toLowerCase();
  const qSport =
    qSportRaw === 'cricket'
      ? 'Cricket'
      : qSportRaw === 'badminton'
      ? 'Badminton'
      : 'All';

  const qModuleRaw = (sp.get('module') || '').toLowerCase();
  const qModule: ModuleOption =
    qModuleRaw === 'auction'
      ? 'Auction'
      : qModuleRaw === 'scoring'
      ? 'Scoring'
      : qModuleRaw === 'both'
      ? 'Both'
      : 'All';

  return {
    search: qSearch,
    city: qCity,
    status: qStatus,
    sport: qSport,
    module: qModule,
  };
}

export const HomePage = ({
  toggleTheme,
  theme,
}: {
  toggleTheme: () => void;
  theme: 'dark' | 'light';
}) => {
  const { logos, brandName } = useBranding();

  // High contrast brand logo for footer matching header logic
  const footerBrandSrc =
    theme === 'light'
      ? logos.main || '/assets/branding/bidwar-primary-logo-official.png'
      : logos.mainReverse || '/assets/branding/bidwar-reverse-logo-official.png';

  const initial = useMemo(() => parseInitialFilters(), []);

  const [data, setData] = useState<FanDiscoveryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filter states initialized from URL query params
  const [search, setSearch] = useState(initial.search);
  const [debouncedSearch, setDebouncedSearch] = useState(initial.search);
  const [city, setCity] = useState(initial.city);
  const [debouncedCity, setDebouncedCity] = useState(initial.city);
  const [statusTab, setStatusTab] = useState<StatusTab>(initial.status);
  const [sportFilter, setSportFilter] = useState(initial.sport);
  const [moduleFilter, setModuleFilter] = useState<ModuleOption>(initial.module);
  const [page, setPage] = useState(1);

  // Mobile Filter Drawer modal state
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Synchronize filter state into browser URL query parameters
  const updateUrl = useCallback(
    (
      newSearch: string,
      newCity: string,
      newStatus: StatusTab,
      newSport: string,
      newModule: ModuleOption,
      mode: 'push' | 'replace' = 'replace',
    ) => {
      if (typeof window === 'undefined') return;

      const sp = new URLSearchParams(window.location.search);
      if (newSearch.trim()) sp.set('search', newSearch.trim());
      else sp.delete('search');

      if (newCity.trim()) sp.set('city', newCity.trim());
      else sp.delete('city');

      if (newStatus !== 'All') sp.set('status', newStatus.toLowerCase());
      else sp.delete('status');

      if (newSport !== 'All') sp.set('sport', newSport.toLowerCase());
      else sp.delete('sport');

      if (newModule !== 'All') sp.set('module', newModule.toLowerCase());
      else sp.delete('module');

      const qs = sp.toString();
      const currentQuery = window.location.search.replace(/^\?/, '');
      const newPath = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;

      if (qs !== currentQuery) {
        if (mode === 'push') {
          window.history.pushState({}, '', newPath);
        } else {
          window.history.replaceState({}, '', newPath);
        }
      }
    },
    [],
  );

  // Listen to browser Back / Forward (popstate) to restore previous filter state
  useEffect(() => {
    const handlePopState = () => {
      const current = parseInitialFilters();
      setSearch(current.search);
      setDebouncedSearch(current.search);
      setCity(current.city);
      setDebouncedCity(current.city);
      setStatusTab(current.status);
      setSportFilter(current.sport);
      setModuleFilter(current.module);
      setPage(1);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Debounce search input (300ms) with replaceState to prevent history clutter
  const isSearchFirst = useRef(true);
  useEffect(() => {
    if (isSearchFirst.current) {
      isSearchFirst.current = false;
      return;
    }
    const t = setTimeout(() => {
      const trimmed = search.trim();
      setDebouncedSearch(trimmed);
      setPage(1);
      updateUrl(trimmed, debouncedCity, statusTab, sportFilter, moduleFilter, 'replace');
    }, 300);
    return () => clearTimeout(t);
  }, [search, debouncedCity, statusTab, sportFilter, moduleFilter, updateUrl]);

  // Debounce city input (300ms) with replaceState
  const isCityFirst = useRef(true);
  useEffect(() => {
    if (isCityFirst.current) {
      isCityFirst.current = false;
      return;
    }
    const t = setTimeout(() => {
      const trimmed = city.trim();
      setDebouncedCity(trimmed);
      setPage(1);
      updateUrl(debouncedSearch, trimmed, statusTab, sportFilter, moduleFilter, 'replace');
    }, 300);
    return () => clearTimeout(t);
  }, [city, debouncedSearch, statusTab, sportFilter, moduleFilter, updateUrl]);

  // Discrete filter changes (pushState creates navigable history entries)
  const handleStatusChange = (tab: StatusTab) => {
    setStatusTab(tab);
    setPage(1);
    updateUrl(debouncedSearch, debouncedCity, tab, sportFilter, moduleFilter, 'push');
  };

  const handleSportChange = (sport: string) => {
    setSportFilter(sport);
    setPage(1);
    updateUrl(debouncedSearch, debouncedCity, statusTab, sport, moduleFilter, 'push');
  };

  const handleModuleChange = (mod: ModuleOption) => {
    setModuleFilter(mod);
    setPage(1);
    updateUrl(debouncedSearch, debouncedCity, statusTab, sportFilter, mod, 'push');
  };

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCity('');
    setDebouncedCity('');
    setStatusTab('All');
    setSportFilter('All');
    setModuleFilter('All');
    setPage(1);
    updateUrl('', '', 'All', 'All', 'All', 'push');
  };

  // Fetch tournaments using active unified filters
  useEffect(() => {
    setLoading(true);
    setError(null);

    apiClient
      .getTournaments({
        search: debouncedSearch || undefined,
        city: debouncedCity || undefined,
        sport: sportFilter !== 'All' ? sportFilter.toLowerCase() : undefined,
        status: statusTab !== 'All' ? statusTab.toLowerCase() : undefined,
        module: moduleFilter !== 'All' ? moduleFilter.toLowerCase() : undefined,
        page: 1,
        limit: 50,
      })
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => {
        setError('Unable to load tournaments right now. Please refresh.');
        setLoading(false);
      });
  }, [debouncedSearch, debouncedCity, statusTab, sportFilter, moduleFilter]);

  // Load more pagination handler
  const handleLoadMore = () => {
    if (!data || loadingMore || data.pagination.page >= data.pagination.pages) return;
    setLoadingMore(true);
    const nextPage = data.pagination.page + 1;

    apiClient
      .getTournaments({
        search: debouncedSearch || undefined,
        city: debouncedCity || undefined,
        sport: sportFilter !== 'All' ? sportFilter.toLowerCase() : undefined,
        status: statusTab !== 'All' ? statusTab.toLowerCase() : undefined,
        module: moduleFilter !== 'All' ? moduleFilter.toLowerCase() : undefined,
        page: nextPage,
        limit: 50,
      })
      .then((res) => {
        setData((prev) =>
          prev
            ? {
                ...res,
                items: [...prev.items, ...res.items],
              }
            : res,
        );
        setPage(nextPage);
        setLoadingMore(false);
      })
      .catch(() => {
        setLoadingMore(false);
      });
  };

  const items = data?.items ?? [];
  const summary = data?.summary ?? {
    live: 0,
    upcoming: 0,
    today: 0,
    completed: 0,
    total: 0,
    modules: { all: 0, auction: 0, scoring: 0, both: 0 },
  };
  const organizerTrials = data?.organizerTrials ?? [];

  // Active filter computation
  const activeFilterCount =
    (statusTab !== 'All' ? 1 : 0) +
    (sportFilter !== 'All' ? 1 : 0) +
    (moduleFilter !== 'All' ? 1 : 0) +
    (debouncedSearch ? 1 : 0) +
    (debouncedCity ? 1 : 0);

  const isFiltered = activeFilterCount > 0;

  // Up to 3 featured tournaments (sorted by highest featuredPriority, then Live status); fallback to first live tournament
  const featuredTournaments = useMemo(() => {
    // Optional demo query parameter for QA verification of multi-tournament carousel
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const demoCount = sp.get('demo_featured');
      if (demoCount && items.length > 0) {
        const count = Math.min(3, parseInt(demoCount, 10) || 2);
        return items.slice(0, count).map((t, idx) => ({
          ...t,
          featured: true,
          featuredPriority: 10 - idx,
        }));
      }
    }

    const featuredItems = items.filter((t) => t.featured);
    if (featuredItems.length > 0) {
      return [...featuredItems]
        .sort((a, b) => {
          const prioDiff = (b.featuredPriority ?? 0) - (a.featuredPriority ?? 0);
          if (prioDiff !== 0) return prioDiff;
          if (a.liveState?.isLive && !b.liveState?.isLive) return -1;
          if (!a.liveState?.isLive && b.liveState?.isLive) return 1;
          return 0;
        })
        .slice(0, 3);
    }
    const firstLive = items.find((t) => t.liveState?.isLive);
    return firstLive ? [firstLive] : [];
  }, [items]);

  // True state classifications
  const live = useMemo(
    () => items.filter((t) => (t.status === 'LIVE' || t.liveState?.isLive) && t.status !== 'COMPLETED'),
    [items],
  );
  const upcoming = useMemo(
    () => items.filter((t) => (t.status === 'UPCOMING' || t.status === 'TODAY') && !t.liveState?.isLive),
    [items],
  );
  const completed = useMemo(
    () => items.filter((t) => t.status === 'COMPLETED' && !t.liveState?.isLive),
    [items],
  );

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900 transition-colors duration-300 dark:bg-[#0B101B] dark:text-slate-100 flex flex-col justify-between">
      <div>
        {/* 1. Compact BidWar Header */}
        <Header toggleTheme={toggleTheme} theme={theme} />

        {/* 2. Live Activity Ticker (Snug transition beneath header) */}
        <div className="mx-auto max-w-7xl px-4 pt-1 sm:pt-1.5 sm:px-6">
          <ActivityTicker tournaments={items} />
        </div>

        <main className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
          {/* 3. Broadcast Fan Arena Hero & Integrated Search (Light & Dark Parity) */}
          <section
            className={`relative mb-4 sm:mb-5 overflow-hidden rounded-2xl sm:rounded-3xl border p-3.5 sm:p-5 shadow-xl transition-colors ${
              theme === 'light'
                ? 'border-amber-500/30 bg-gradient-to-br from-white via-slate-50 to-amber-50/70 text-slate-900 shadow-slate-200/70'
                : 'border-amber-500/30 bg-[#070D1A] text-white shadow-black/30'
            }`}
          >
            {/* Atmospheric Stadium Backdrop */}
            <img
              src={fanPublicAsset('assets/branding/stadium-cricket-floodlights.jpg')}
              alt=""
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-center ${
                theme === 'light' ? 'opacity-[0.07]' : 'opacity-[0.24]'
              }`}
            />
            <div
              className={`pointer-events-none absolute inset-0 ${
                theme === 'light'
                  ? 'bg-gradient-to-r from-white/95 via-white/85 to-amber-50/80'
                  : 'bg-gradient-to-r from-[#070D1A]/95 via-[#070D1A]/80 to-[#0A1224]/88'
              }`}
            />
            <div className="pointer-events-none absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-amber-400/50 to-transparent" />

            <div className="relative z-10 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              {/* Headline & Identity */}
              <div className="max-w-2xl min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.15em] shadow-xs ${
                      theme === 'light'
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-800'
                        : 'border-amber-400/40 bg-amber-400/10 text-amber-400'
                    }`}
                  >
                    <Sparkles size={11} className="text-amber-500 dark:text-amber-400" />
                    Fan Arena
                  </span>

                  {summary.live > 0 ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 shadow-xs">
                      <span className="relative flex h-1.5 w-1.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      </span>
                      {summary.live} Live Now
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        theme === 'light'
                          ? 'border-slate-200 bg-white/80 text-slate-700'
                          : 'border-white/10 bg-white/5 text-slate-300'
                      }`}
                    >
                      Matchday &amp; Auction Hub
                    </span>
                  )}
                </div>

                <h1
                  className={`mt-1.5 font-display text-xl sm:text-2xl lg:text-[28px] font-black uppercase tracking-tight leading-tight ${
                    theme === 'light' ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  Live Auctions &amp;{' '}
                  <span className="bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 bg-clip-text text-transparent">
                    Match Center
                  </span>
                </h1>
                <p
                  className={`mt-0.5 text-xs font-normal max-w-xl ${
                    theme === 'light' ? 'text-slate-600' : 'text-slate-300/85'
                  }`}
                >
                  Follow real-time player bidding wars, ball-by-ball cricket scorecards, and live badminton courts across India.
                </p>
              </div>

              {/* Compact Metrics Strip (Visible on Mobile & Desktop) */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] tabular-nums ${
                    theme === 'light'
                      ? 'border-slate-200 bg-white/90 text-slate-700 shadow-2xs'
                      : 'border-white/10 bg-white/[0.04] text-slate-300'
                  }`}
                >
                  <Radio size={12} className={summary.live > 0 ? 'text-emerald-500 animate-pulse' : 'text-slate-400'} />
                  <span className={theme === 'light' ? 'text-slate-900 font-black' : 'text-white font-black'}>{summary.live}</span> Live
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] tabular-nums ${
                    theme === 'light'
                      ? 'border-slate-200 bg-white/90 text-slate-700 shadow-2xs'
                      : 'border-white/10 bg-white/[0.04] text-slate-300'
                  }`}
                >
                  <Calendar size={12} className="text-amber-500 dark:text-amber-400" />
                  <span className={theme === 'light' ? 'text-slate-900 font-black' : 'text-white font-black'}>{summary.upcoming + summary.today}</span> Soon
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] tabular-nums ${
                    theme === 'light'
                      ? 'border-slate-200 bg-white/90 text-slate-700 shadow-2xs'
                      : 'border-white/10 bg-white/[0.04] text-slate-300'
                  }`}
                >
                  <Trophy size={12} className="text-sky-500 dark:text-sky-400" />
                  <span className={theme === 'light' ? 'text-slate-900 font-black' : 'text-white font-black'}>{summary.total}</span> Arenas
                </span>
              </div>
            </div>

            {/* Integrated Streamlined Search Bar (z-10 icons above input) */}
            <div
              className={`relative z-10 mt-3 pt-2.5 border-t grid gap-2 sm:grid-cols-[1fr_200px] ${
                theme === 'light' ? 'border-slate-200/80' : 'border-white/10'
              }`}
            >
              <div className="relative">
                <Search
                  size={15}
                  className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 z-10 ${
                    theme === 'light' ? 'text-slate-500' : 'text-slate-300'
                  }`}
                />
                <input
                  id="hero-search-input"
                  className={`w-full min-h-[44px] rounded-xl border py-2 pl-9 pr-9 text-xs sm:text-sm shadow-inner transition focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                    theme === 'light'
                      ? 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400'
                      : 'border-white/15 bg-white/10 text-white placeholder:text-slate-400 focus:bg-white/15'
                  }`}
                  placeholder="Search tournament name, venue, or team..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-10 rounded-full p-1.5 text-slate-400 hover:text-amber-500 cursor-pointer"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="relative">
                <MapPin
                  size={14}
                  className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 z-10 ${
                    theme === 'light' ? 'text-slate-500' : 'text-slate-300'
                  }`}
                />
                <input
                  className={`w-full min-h-[44px] rounded-xl border py-2 pl-8 pr-8 text-xs sm:text-sm shadow-inner transition focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                    theme === 'light'
                      ? 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400'
                      : 'border-white/15 bg-white/10 text-white placeholder:text-slate-400 focus:bg-white/15'
                  }`}
                  placeholder="Filter by city..."
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
                {city && (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-10 rounded-full p-1.5 text-slate-400 hover:text-amber-500 cursor-pointer"
                    onClick={() => setCity('')}
                    aria-label="Clear city"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Loading Spinner */}
          {loading && (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={36} className="animate-spin text-amber-500" />
            </div>
          )}

          {/* Error Notice */}
          {error && !loading && (
            <div className="my-8 rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center text-red-600 dark:text-red-400">
              <p className="font-bold">{error}</p>
              <button
                onClick={() => window.location.reload()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-red-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-600 cursor-pointer"
              >
                <RefreshCw size={14} /> Refresh Page
              </button>
            </div>
          )}

          {/* Main Content Sections */}
          {!loading && !error && (
            <>
              {/* 4. Featured Tournament Spotlight Carousel (up to 3 tournaments) */}
              {!isFiltered && featuredTournaments.length > 0 && (
                <FeaturedTournamentHero tournaments={featuredTournaments} theme={theme} />
              )}

              {/* 5. Live Now (High priority live tournament action) */}
              {!isFiltered && live.length > 0 && (
                <TournamentSection
                  title="Live Now"
                  icon={Radio}
                  tournaments={live}
                  emptyMessage="No tournaments currently live."
                />
              )}

              {/* 6. Discover Tournaments Section with Unified Filter Toolbar */}
              <div id="discover-section" className="mb-6 pt-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-3.5">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                      Discover Tournaments
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Browse verified community sports tournaments across all formats and modules
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Mobile Filter Drawer Trigger Button */}
                    <button
                      type="button"
                      onClick={() => setMobileFilterOpen(true)}
                      className="md:hidden inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 min-h-[44px] text-xs font-bold text-slate-800 shadow-xs hover:border-amber-500 dark:border-white/10 dark:bg-[#131B2E] dark:text-slate-200 cursor-pointer"
                    >
                      <SlidersHorizontal size={14} className="text-amber-500" />
                      <span>More Filters</span>
                      {activeFilterCount > 0 && (
                        <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-black text-slate-950">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>

                    {isFiltered && (
                      <button
                        type="button"
                        onClick={clearFilters}
                        className="inline-flex items-center gap-1 min-h-[40px] px-2 text-xs font-bold text-amber-600 hover:text-amber-500 dark:text-amber-400 cursor-pointer"
                      >
                        <RotateCcw size={13} />
                        <span>Reset filters</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Desktop Fan-Intent Filter Toolbar (Single clean row: Status + Sport + Optional Format) */}
                <div className="hidden md:flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/85 p-3 shadow-xs dark:border-white/[0.07] dark:bg-[#11192B]/85 backdrop-blur-md">
                  {/* Status Filter Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {STATUS_TABS.map((tab) => {
                      const count =
                        tab === 'Live'
                          ? summary.live
                          : tab === 'Upcoming'
                          ? summary.upcoming + summary.today
                          : tab === 'Completed'
                          ? summary.completed
                          : summary.total;
                      const label = tab === 'Completed' ? 'Results' : tab;

                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => handleStatusChange(tab)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[38px] text-xs font-bold transition-all cursor-pointer ${
                            statusTab === tab
                              ? 'bg-slate-900 text-white shadow-xs dark:bg-amber-500 dark:text-slate-950 dark:font-black'
                              : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10'
                          }`}
                        >
                          <span>{label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10px] font-black tabular-nums ${
                              statusTab === tab
                                ? 'bg-amber-400 text-slate-950 dark:bg-slate-950 dark:text-amber-400'
                                : 'bg-white text-slate-600 dark:bg-white/10 dark:text-slate-400'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Sport Discovery Pills + Compact Format Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {SPORTS.map((sport) => (
                        <button
                          key={sport.value}
                          type="button"
                          onClick={() => handleSportChange(sport.value)}
                          className={`rounded-full border px-3.5 min-h-[38px] text-xs font-semibold transition-all cursor-pointer ${
                            sportFilter === sport.value
                              ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold'
                              : 'border-slate-200 bg-white/60 text-slate-600 hover:bg-white dark:border-white/10 dark:bg-white/5 dark:text-slate-400 dark:hover:bg-white/10'
                          }`}
                        >
                          {sport.label}
                        </button>
                      ))}
                    </div>

                    {isFiltered && (
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 pl-2 border-l border-slate-200 dark:border-white/10">
                        {items.length} found
                      </span>
                    )}
                  </div>
                </div>

                {/* Mobile Quick Status & Sport Scroller (44px touch targets, hidden native scrollbar) */}
                <div className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 scrollbar-none">
                  {STATUS_TABS.map((tab) => {
                    const count =
                      tab === 'Live'
                        ? summary.live
                        : tab === 'Upcoming'
                        ? summary.upcoming + summary.today
                        : tab === 'Completed'
                        ? summary.completed
                        : summary.total;
                    const label = tab === 'Completed' ? 'Results' : tab;

                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => handleStatusChange(tab)}
                        className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-full px-3.5 min-h-[44px] text-xs font-bold transition-all cursor-pointer ${
                          statusTab === tab
                            ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 dark:font-black'
                            : 'bg-white text-slate-600 border border-slate-200/80 dark:bg-white/5 dark:text-slate-300 dark:border-white/10'
                        }`}
                      >
                        <span>{label}</span>
                        <span className="text-[10px] font-black opacity-80 tabular-nums">({count})</span>
                      </button>
                    );
                  })}
                  <span className="h-5 w-px bg-slate-200 dark:bg-white/10 shrink-0 mx-0.5" aria-hidden="true" />
                  {SPORTS.filter((s) => s.value !== 'All').map((sport) => (
                    <button
                      key={sport.value}
                      type="button"
                      onClick={() => handleSportChange(sportFilter === sport.value ? 'All' : sport.value)}
                      className={`shrink-0 whitespace-nowrap inline-flex items-center rounded-full px-3.5 min-h-[44px] text-xs font-bold border transition-all cursor-pointer ${
                        sportFilter === sport.value
                          ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200/80 bg-white text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
                      }`}
                    >
                      {sport.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filtered View Results */}
              {isFiltered && (
                <TournamentSection
                  title="Search & Filter Results"
                  icon={Filter}
                  tournaments={items}
                  emptyMessage="No tournaments matched your criteria. Try adjusting your search, sport, or module filters."
                />
              )}

              {/* 7. Upcoming & Recently Completed Sections (Unfiltered) */}
              {!isFiltered && (
                <>
                  <TournamentSection
                    title="Upcoming Tournaments"
                    icon={Calendar}
                    tournaments={upcoming}
                    emptyMessage="No upcoming tournaments scheduled."
                  />
                  <TournamentSection
                    title="Recent Results & Archive"
                    icon={Trophy}
                    tournaments={completed}
                    emptyMessage="No completed tournaments yet."
                  />
                </>
              )}

              {/* 8. BIDWAR Trial Tournaments Area */}
              {organizerTrials.length > 0 && !isFiltered && (
                <section className="mt-12 rounded-3xl border border-amber-500/20 bg-gradient-to-b from-amber-500/[0.04] via-amber-500/[0.02] to-transparent p-5 sm:p-6 dark:border-amber-400/15 dark:from-amber-400/[0.03] dark:to-transparent">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 text-slate-950 shadow-md shadow-amber-500/20">
                        <Sparkles size={20} className="stroke-[2.5]" />
                      </div>
                      <div className="flex items-center gap-2.5">
                        <h3 className="font-display text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                          BIDWAR Trial Tournaments
                        </h3>
                        <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                          {organizerTrials.length}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {organizerTrials.map((trial) => (
                      <TrialTournamentCard key={trial.id} trial={trial} />
                    ))}
                  </div>
                </section>
              )}

              {/* Zero Tournaments Global State */}
              {items.length === 0 && !isFiltered && (
                <div className="rounded-3xl border border-dashed border-slate-200 dark:border-white/10 py-20 text-center">
                  <Trophy size={44} className="mx-auto text-slate-400 opacity-40 mb-3" />
                  <h3 className="font-display text-lg font-bold text-slate-700 dark:text-slate-300">
                    No public tournaments found
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Tournaments will appear here once published by organizers.
                  </p>
                </div>
              )}

              {/* Pagination / Load More Button */}
              {data && data.pagination.page < data.pagination.pages && (
                <div className="mt-8 text-center">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-8 py-3 text-sm font-bold text-slate-800 shadow-sm transition hover:border-amber-500 hover:text-amber-600 dark:border-white/10 dark:bg-[#131B2E] dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-400 cursor-pointer"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Loading more...
                      </>
                    ) : (
                      <>
                        Load More Tournaments ({items.length} of {data.pagination.total})
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* ── Mobile Filter Bottom Sheet / Drawer ── */}
      <Dialog open={mobileFilterOpen} onOpenChange={setMobileFilterOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-[#131B2E] text-slate-900 dark:text-white border-slate-200 dark:border-white/10 rounded-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between pr-4">
              <DialogTitle className="flex items-center gap-2 font-display text-lg font-black">
                <SlidersHorizontal size={18} className="text-amber-500" />
                <span>Filter Tournaments</span>
              </DialogTitle>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-slate-950">
                  {activeFilterCount} active
                </span>
              )}
            </div>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Status Filter */}
            <div>
              <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                Status
              </label>
              <div className="grid grid-cols-2 gap-2">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => handleStatusChange(tab)}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                      statusTab === tab
                        ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                        : 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300'
                    }`}
                  >
                    <span>{tab}</span>
                    {statusTab === tab && <Check size={14} />}
                  </button>
                ))}
              </div>
            </div>

            {/* Sport Filter */}
            <div>
              <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                Sport
              </label>
              <div className="grid grid-cols-3 gap-2">
                {SPORTS.map((sport) => (
                  <button
                    key={sport.value}
                    type="button"
                    onClick={() => handleSportChange(sport.value)}
                    className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                      sportFilter === sport.value
                        ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                        : 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300'
                    }`}
                  >
                    <span>{sport.label}</span>
                    {sportFilter === sport.value && <Check size={13} />}
                  </button>
                ))}
              </div>
            </div>

            {/* Module Filter */}
            <div>
              <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                Module Capability
              </label>
              <div className="grid grid-cols-2 gap-2">
                {MODULE_OPTIONS.map((mod) => (
                  <button
                    key={mod.value}
                    type="button"
                    onClick={() => handleModuleChange(mod.value)}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                      moduleFilter === mod.value
                        ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-xs'
                        : 'bg-slate-100 text-slate-700 dark:bg-white/5 dark:text-slate-300'
                    }`}
                  >
                    <span>{mod.label}</span>
                    {moduleFilter === mod.value && <Check size={14} />}
                  </button>
                ))}
              </div>
            </div>

            {/* City Filter */}
            <div>
              <label className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
                Location / City
              </label>
              <div className="relative">
                <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-8 pr-8 text-xs text-slate-900 placeholder:text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-white"
                  placeholder="Filter by city..."
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
                {city && (
                  <button
                    type="button"
                    onClick={() => setCity('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/5 mt-2">
            <button
              type="button"
              onClick={() => {
                clearFilters();
                setMobileFilterOpen(false);
              }}
              className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5 cursor-pointer"
            >
              Reset All
            </button>
            <button
              type="button"
              onClick={() => setMobileFilterOpen(false)}
              className="flex-1 rounded-xl bg-amber-500 py-2.5 text-xs font-black text-slate-950 shadow-xs hover:bg-amber-400 cursor-pointer"
            >
              Apply Filters
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 9. Sleek Fan Arena Footer */}
      <footer className="mt-16 border-t border-slate-200/80 bg-white/70 py-8 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0B101B]/80 text-xs text-slate-500 dark:text-slate-400">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BrandLogoImage
              theme={theme}
              src={footerBrandSrc}
              alt={brandName || 'BidWar'}
              className="h-6 w-auto object-contain"
            />
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <span className="font-bold tracking-tight text-slate-700 dark:text-slate-300">
              Fan Arena
            </span>
          </div>
          <p className="text-center sm:text-right text-[11px] text-slate-400">
            Real-time community sports auctions and scoring powered by{' '}
            <span className="font-bold text-amber-500">{brandName || 'BidWar'}</span>.
          </p>
        </div>
      </footer>
    </div>
  );
};
