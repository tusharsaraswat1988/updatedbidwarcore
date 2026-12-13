import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Link } from "wouter";
import { CityAutocomplete } from "@/components/city-autocomplete";
import {
  ShieldCheck, FileText, FileSpreadsheet, FileType, Printer, RefreshCw,
  Search, Users, TrendingUp, Wallet, Award, Phone, Trophy, Filter,
  ListChecks, BadgeCheck, X, ChevronDown,
  Crown, Sparkles, LayoutGrid, TableProperties, Shirt, ClipboardCheck,
  Calendar, MapPin, Layers, UserCog, ArrowUpRight, Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { IndianAmountHint } from "@/components/ui/indian-amount-hint";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { type AuctionUnit } from "@/lib/format";
import { jerseySizeLabel } from "@workspace/api-base/jersey-size";
import { lowerSizeLabel, LOWER_SIZE_VALUES } from "@workspace/api-base/lower-size";
import { formatPlayerGender } from "@workspace/api-base/player-gender";
import { playerTagLabel } from "@workspace/api-base";
import { TEAM_PLANNING_SHEET_ID, TeamPlanningWorkspace } from "@/pages/team-reports";
import { PostMortemDebrief } from "@/components/reports/post-mortem-debrief";
import {
  Top5ShowcasePoster,
  TeamSoldSquadShowcase,
  usePosterBranding,
  captureElementToBlob,
  captureAndDownloadElement,
  type ShowcaseReportData,
  type ReportColumn,
  type ReportSection,
} from "@/components/reports/showcase-posters";

export {
  Top5ShowcasePoster,
  TeamSoldSquadShowcase,
  usePosterBranding,
  captureElementToBlob,
  captureAndDownloadElement,
};

const API = "/api";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || `Request failed (${r.status})`);
  }
  return r.json();
}

export type UsageCategory =
  | "registration"
  | "logistics"
  | "directory"
  | "franchise"
  | "auction_audit"
  | "posters";

export type ReportType = {
  id: string;
  title: string;
  description: string;
  category: "pre" | "live" | "post" | "directory";
  usageCategory?: UsageCategory;
  modules?: ("auction" | "scoring" | "all")[];
};

export type ReportContext = {
  tournament: {
    id: number;
    name: string;
    sport: string;
    logoUrl?: string | null;
    season?: string | null;
    city?: string | null;
    auctionUnit?: "rupee" | "points";
    auctionEnabled?: boolean;
    scoringEnabled?: boolean;
    enableRegistrationPayment?: boolean;
    bidValueMode?: string;
    matchDates?: string | null;
    hasLowerSizeConfigured?: boolean;
  };
  teams: { id: number; name: string; shortCode: string; color: string | null }[];
  categories: { id: number; name: string; colorCode: string | null }[];
  roles: string[];
  cities: string[];
  genders?: string[];
  playerTags?: string[];
  jerseySizes: string[];
  jerseySizeOptions: string[];
  lowerSizes?: string[];
  lowerSizeOptions?: string[];
  playerCount: number;
};

export type Filters = {
  categoryIds?: number[];
  teamIds?: number[];
  statuses?: string[];
  roles?: string[];
  city?: string;
  jerseySizes?: string[];
  lowerSizes?: string[];
  genders?: string[];
  playerTags?: string[];
  paymentStatuses?: ("pending" | "approved" | "rejected" | "unsubmitted")[];
  nonPlayingFilter?: "all" | "playing_only" | "non_playing_only";
  includeLowerSize?: boolean;
  jerseyGroupBy?: "jerseySize" | "lowerSize" | "team" | "flat";
  search?: string;
  minPrice?: number;
  maxPrice?: number;
};

export type Column = ReportColumn;
export type Section = ReportSection;
export type ReportData = ShowcaseReportData;

const STATUSES = ["available", "sold", "unsold", "retained", "withdrawn"] as const;
const PAYMENT_STATUSES = [
  { id: "approved", label: "Approved" },
  { id: "pending", label: "Pending Verification" },
  { id: "rejected", label: "Rejected" },
  { id: "unsubmitted", label: "Unsubmitted" },
] as const;

const USAGE_CATEGORY_ORDER: UsageCategory[] = [
  "registration",
  "logistics",
  "directory",
  "franchise",
  "auction_audit",
  "posters",
];

const USAGE_CATEGORY_META: Record<UsageCategory, { label: string; icon: typeof FileText }> = {
  registration: { label: "Registration & Setup", icon: ClipboardCheck },
  logistics: { label: "Kit & Logistics", icon: Shirt },
  directory: { label: "Contacts & Staff", icon: Phone },
  franchise: { label: "Franchise Worksheets", icon: FileText },
  auction_audit: { label: "Auction & Finance", icon: Wallet },
  posters: { label: "Broadcast Posters", icon: Sparkles },
};

const PHASE_CATEGORY_META: Record<ReportType["category"], { label: string; icon: typeof FileText }> = {
  pre: { label: "Pre-Event / Setup", icon: ListChecks },
  live: { label: "Live Auction", icon: TrendingUp },
  post: { label: "Post-Auction", icon: Trophy },
  directory: { label: "Directory", icon: Phone },
};

const REPORT_ICON: Record<string, typeof FileText> = {
  top_5_showcase: Crown,
  team_showcase: Sparkles,
  master_catalogue: Users,
  category_wise: Layers,
  city_wise: MapPin,
  registration_reconciliation: ClipboardCheck,
  availability_matrix: Calendar,
  jersey_sizing: Shirt,
  contact_directory: Phone,
  non_playing_directory: UserCog,
  sold_players: BadgeCheck,
  unsold_players: X,
  top_sold: Award,
  team_squad: Users,
  team_purse: Wallet,
  financial_summary: TrendingUp,
  moneyball_debrief: Trophy,
  team_planning_sheet: FileText,
};

export const MONEYBALL_DEBRIEF_REPORT_ID = "moneyball_debrief";

const TEAM_PLANNING_SHEET: ReportType = {
  id: TEAM_PLANNING_SHEET_ID,
  title: "Team planning sheet",
  description: "Franchise sheet with purse, access code, customizable columns (incl. lower size), and A4 print layout.",
  category: "pre",
  usageCategory: "franchise",
  modules: ["auction"],
};

const MONEYBALL_DEBRIEF_REPORT: ReportType = {
  id: MONEYBALL_DEBRIEF_REPORT_ID,
  title: "Moneyball & Auction Debrief",
  description: "Squad efficiency rankings, marquee steals, bidding wars & category market inflation.",
  category: "post",
  usageCategory: "auction_audit",
  modules: ["auction"],
};

function inferUsageCategory(r: ReportType): UsageCategory {
  if (r.usageCategory) return r.usageCategory;
  if (r.id === "jersey_sizing") return "logistics";
  if (r.id === "contact_directory" || r.id === "non_playing_directory") return "directory";
  if (r.id === "top_5_showcase" || r.id === "team_showcase") return "posters";
  if (r.id === TEAM_PLANNING_SHEET_ID) return "franchise";
  if (r.category === "pre") return "registration";
  return "auction_audit";
}

export interface ReportCenterProps {
  tournamentId?: number | null;
  tournaments?: { id: number; name: string; sport?: string }[];
  onSelectTournament?: (id: number) => void;
  hideTournamentSelector?: boolean;
  className?: string;
  initialReport?: string | null;
}

export function ReportCenter({
  tournamentId: propTournamentId,
  tournaments = [],
  onSelectTournament,
  hideTournamentSelector = true,
  className = "",
  initialReport = null,
}: ReportCenterProps) {
  const [internalTournamentId, setInternalTournamentId] = useState<number | null>(propTournamentId ?? null);
  const activeTournamentId = propTournamentId !== undefined ? propTournamentId : internalTournamentId;

  const [reportTypes, setReportTypes] = useState<ReportType[]>([]);
  const [activeReport, setActiveReport] = useState<string | null>(null);
  const [groupMode, setGroupMode] = useState<"usage" | "phase">("usage");
  const [viewMode, setViewMode] = useState<"visual" | "table">("visual");
  const [ctx, setCtx] = useState<ReportContext | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [data, setData] = useState<ReportData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | "csv" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const printAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (propTournamentId !== undefined) {
      setInternalTournamentId(propTournamentId);
    }
  }, [propTournamentId]);

  useEffect(() => {
    if (initialReport) setActiveReport(initialReport);
  }, [initialReport]);

  useEffect(() => {
    let cancel = false;
    async function loadTypes() {
      try {
        const types = await api<{ reports: ReportType[] }>("/auth/admin/reports/types");
        if (cancel) return;
        setReportTypes(types.reports);
      } catch (e) {
        if (!cancel) setError(e instanceof Error ? e.message : "Failed to load report types");
      }
    }
    loadTypes();
    return () => { cancel = true; };
  }, []);

  useEffect(() => {
    if (!activeTournamentId) {
      setCtx(null);
      setData(null);
      return;
    }
    let cancel = false;
    async function loadContext() {
      try {
        const c = await api<ReportContext>(`/auth/admin/reports/${activeTournamentId}/context`);
        if (cancel) return;
        setCtx(c);
        setError(null);
      } catch (e) {
        if (!cancel) {
          setCtx(null);
          setError(e instanceof Error ? e.message : "Failed to load tournament context");
        }
      }
    }
    loadContext();
    return () => { cancel = true; };
  }, [activeTournamentId]);

  useEffect(() => {
    if (activeReport === "top_5_showcase" || activeReport === "team_showcase") {
      setViewMode("visual");
    } else {
      setViewMode("table");
    }
  }, [activeReport]);

  const loadPreview = useCallback(async (reportId: string, currentFilters: Filters) => {
    if (!activeTournamentId) return;
    setLoadingPreview(true);
    setError(null);
    try {
      const res = await api<ReportData>(`/auth/admin/reports/${activeTournamentId}/preview`, {
        method: "POST",
        body: JSON.stringify({ type: reportId, filters: currentFilters }),
      });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate report preview");
      setData(null);
    } finally {
      setLoadingPreview(false);
    }
  }, [activeTournamentId]);

  // Debounced auto-preview when active report, tournament, or filters change
  useEffect(() => {
    if (
      !activeTournamentId ||
      !activeReport ||
      activeReport === TEAM_PLANNING_SHEET_ID ||
      activeReport === MONEYBALL_DEBRIEF_REPORT_ID
    ) {
      return;
    }
    const timer = setTimeout(() => {
      void loadPreview(activeReport, filters);
    }, 150);
    return () => clearTimeout(timer);
  }, [activeTournamentId, activeReport, filters, loadPreview]);

  const handleSelectReport = (reportId: string) => {
    setActiveReport(reportId);
    setFilters({});
  };

  const allCatalogueReports = useMemo(() => {
    const auctionEnabled = ctx?.tournament.auctionEnabled !== false;
    const raw: ReportType[] = [
      TEAM_PLANNING_SHEET,
      ...reportTypes,
      MONEYBALL_DEBRIEF_REPORT,
    ];
    return raw.filter((r) => {
      const mods = r.modules ?? ["all"];
      if (mods.includes("all")) return true;
      if (!auctionEnabled && mods.every((m) => m === "auction")) return false;
      return true;
    });
  }, [reportTypes, ctx?.tournament.auctionEnabled]);

  useEffect(() => {
    if (!ctx || !activeReport || allCatalogueReports.length === 0) return;
    if (!allCatalogueReports.some((r) => r.id === activeReport)) {
      setActiveReport("master_catalogue");
    }
  }, [ctx, activeReport, allCatalogueReports]);

  const filteredTypes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q
      ? allCatalogueReports.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            r.description.toLowerCase().includes(q),
        )
      : allCatalogueReports;
  }, [allCatalogueReports, search]);

  const groupedByUsage = useMemo(() => {
    const groups: Record<UsageCategory, ReportType[]> = {
      registration: [],
      logistics: [],
      directory: [],
      franchise: [],
      auction_audit: [],
      posters: [],
    };
    for (const r of filteredTypes) {
      groups[inferUsageCategory(r)].push(r);
    }
    return groups;
  }, [filteredTypes]);

  const groupedByPhase = useMemo(() => {
    const groups: Record<ReportType["category"], ReportType[]> = { pre: [], live: [], post: [], directory: [] };
    for (const r of filteredTypes) {
      if (groups[r.category]) groups[r.category].push(r);
    }
    return groups;
  }, [filteredTypes]);

  const activeReportMeta = useMemo(
    () => allCatalogueReports.find((r) => r.id === activeReport) ?? null,
    [allCatalogueReports, activeReport],
  );

  const handleExport = async (format: "pdf" | "xlsx" | "csv") => {
    if (!activeTournamentId || !activeReport) return;
    setExporting(format);
    setError(null);
    try {
      const res = await fetch(`${API}/auth/admin/reports/${activeTournamentId}/export`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: activeReport, format, filters }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const contentDisp = res.headers.get("Content-Disposition") || "";
      const match = contentDisp.match(/filename="?([^"]+)"?/);
      const filename = match ? match[1] : `report.${format}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const scoringReportsHref = useMemo(() => {
    if (!activeTournamentId || !ctx?.tournament.scoringEnabled) return null;
    const sport = ctx.tournament.sport?.toLowerCase();
    if (sport === "badminton") return `/tournament/${activeTournamentId}/badminton/summary`;
    return `/tournament/${activeTournamentId}/score/reports`;
  }, [activeTournamentId, ctx?.tournament.scoringEnabled, ctx?.tournament.sport]);

  const effectiveIncludeLowerSize =
    filters.includeLowerSize !== undefined
      ? filters.includeLowerSize
      : Boolean(ctx?.tournament.hasLowerSizeConfigured);

  return (
    <div className={`report-center-root space-y-4 ${className}`}>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .report-printable-area, .report-printable-area * { visibility: visible; }
          .report-printable-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100% !important;
            max-width: 100% !important;
            padding: 20px !important;
            background: white !important;
            color: black !important;
          }
          .no-print { display: none !important; }
          .print-table {
            width: 100%;
            border-collapse: collapse;
          }
          .print-table th, .print-table td {
            border: 1px solid #ddd;
            padding: 6px 8px;
            font-size: 10pt;
            color: black !important;
          }
          .print-table th {
            background-color: #f2f2f2 !important;
            font-weight: bold;
          }
        }
      `}</style>

      <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden flex flex-col lg:flex-row lg:min-h-[700px]">
        {/* Left Sidebar: Catalogue */}
        <aside className="no-print w-full lg:w-80 flex-shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-slate-50/60 flex flex-col">
          <div className="p-4 border-b border-border/70 space-y-3 bg-white">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-amber-600" />
                <h3 className="font-display font-bold text-sm tracking-tight text-slate-900">Report Catalogue</h3>
              </div>
              <Badge variant="secondary" className="text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200">
                {allCatalogueReports.length} Active
              </Badge>
            </div>

            {!hideTournamentSelector && (
              <div className="space-y-1">
                <Label className="text-xs text-slate-600 font-semibold">Select Tournament</Label>
                <Select
                  value={activeTournamentId ? String(activeTournamentId) : ""}
                  onValueChange={v => {
                    const id = Number(v);
                    setInternalTournamentId(id);
                    setFilters({});
                    setData(null);
                    onSelectTournament?.(id);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-white border-border">
                    <SelectValue placeholder="-- Pick a tournament --" />
                  </SelectTrigger>
                  <SelectContent>
                    {tournaments.map(t => (
                      <SelectItem key={t.id} value={String(t.id)} className="text-xs">
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search reports..."
                className="h-8 pl-8 text-xs bg-white border-border"
              />
            </div>

            {/* Grouping toggle: By Usage vs By Phase */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setGroupMode("usage")}
                className={`flex-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  groupMode === "usage"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                By Usage
              </button>
              <button
                type="button"
                onClick={() => setGroupMode("phase")}
                className={`flex-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  groupMode === "phase"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                By Auction Phase
              </button>
            </div>
          </div>

          <div className="p-3 space-y-4 lg:flex-1 lg:overflow-y-auto lg:max-h-[620px]">
            {!activeTournamentId ? (
              <div className="text-center py-10 px-3 text-slate-500 text-xs">
                <Trophy className="w-8 h-8 mx-auto mb-2 text-amber-500" />
                Please select a tournament above to unlock reports.
              </div>
            ) : (
              <>
                {(groupMode === "usage"
                  ? USAGE_CATEGORY_ORDER.map((key) => ({
                      key,
                      label: USAGE_CATEGORY_META[key].label,
                      Icon: USAGE_CATEGORY_META[key].icon,
                      list: groupedByUsage[key],
                    }))
                  : (Object.keys(groupedByPhase) as ReportType["category"][]).map((key) => ({
                      key,
                      label: PHASE_CATEGORY_META[key].label,
                      Icon: PHASE_CATEGORY_META[key].icon,
                      list: groupedByPhase[key],
                    }))
                ).map(({ key, label, Icon: CatIcon, list }) => {
                  if (list.length === 0) return null;
                  return (
                    <div key={key} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5 px-2 py-1">
                        <span className="flex items-center gap-1.5">
                          <CatIcon className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                            {label}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{list.length}</span>
                      </div>

                      <div className="space-y-1">
                        {list.map(r => {
                          const isSelected = activeReport === r.id;
                          const Icon = REPORT_ICON[r.id] || FileText;
                          const isVisual = r.id === "top_5_showcase" || r.id === "team_showcase";

                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => handleSelectReport(r.id)}
                              className={`w-full text-left px-3 py-2.5 rounded-xl border transition flex items-start gap-2.5 ${
                                isSelected
                                  ? "bg-amber-50/90 border-amber-400 text-slate-900 shadow-xs ring-1 ring-amber-400/30"
                                  : "border-border/70 bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 shadow-xs"
                              }`}
                            >
                              <div className={`p-1.5 rounded-lg flex-shrink-0 ${isSelected ? "bg-amber-400 text-slate-950 font-bold" : "bg-slate-100 text-slate-600"}`}>
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <p className={`text-xs font-semibold truncate ${isSelected ? "text-slate-950 font-bold" : "text-slate-900"}`}>
                                    {r.title}
                                  </p>
                                  {isVisual && (
                                    <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 bg-amber-50 text-amber-800 border-amber-300 font-bold">
                                      Poster
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                                  {r.description}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {scoringReportsHref && (
                  <div className="pt-2 border-t border-border/70">
                    <div className="px-2 py-1 flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 text-slate-500" />
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        Scoring Operations
                      </span>
                    </div>
                    <Link
                      href={scoringReportsHref}
                      className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition shadow-xs"
                    >
                      <span className="truncate">
                        {ctx?.tournament.sport?.toLowerCase() === "badminton"
                          ? "Badminton Summary & Awards"
                          : "Cricket Standings, Awards & Match Reports"}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>

        {/* Right Content Area */}
        <main className="flex-1 flex flex-col min-w-0 bg-background/50">
          {!activeTournamentId ? (
            <NoTournamentState />
          ) : !activeReport ? (
            <EmptyState />
          ) : activeReport === TEAM_PLANNING_SHEET_ID ? (
            <div className="min-h-0 flex-1 overflow-hidden">
              <TeamPlanningWorkspace tournamentId={activeTournamentId} embedded />
            </div>
          ) : activeReport === MONEYBALL_DEBRIEF_REPORT_ID ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <PostMortemDebrief tournamentId={activeTournamentId} embedded />
            </div>
          ) : (
            <>
              <div className="no-print p-3 sm:p-4 border-b border-border/60 bg-card/40 flex flex-wrap items-center justify-between gap-3 flex-shrink-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="text-[10px] font-mono px-2 py-0.5 text-primary border-primary/30 bg-primary/5">
                      {activeReportMeta ? USAGE_CATEGORY_META[inferUsageCategory(activeReportMeta)].label.toUpperCase() : "REPORT"}
                    </Badge>
                    <h2 className="text-sm sm:text-base font-bold text-foreground truncate">
                      {activeReportMeta?.title ?? activeReport}
                    </h2>
                  </div>
                  {data && (
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Generated on {new Date(data.generatedAt).toLocaleString("en-IN")} · {ctx?.tournament.name}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  {(activeReport === "top_5_showcase" || activeReport === "team_showcase") && (
                    <div className="flex items-center bg-muted/80 p-0.5 rounded-lg border border-border/60 mr-1">
                      <Button
                        size="sm"
                        variant={viewMode === "visual" ? "default" : "ghost"}
                        className="h-7 px-2 text-xs font-semibold gap-1 rounded-md"
                        onClick={() => setViewMode("visual")}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" /> Poster Visual
                      </Button>
                      <Button
                        size="sm"
                        variant={viewMode === "table" ? "default" : "ghost"}
                        className="h-7 px-2 text-xs font-semibold gap-1 rounded-md"
                        onClick={() => setViewMode("table")}
                      >
                        <TableProperties className="w-3.5 h-3.5" /> Data Table
                      </Button>
                    </div>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs font-semibold"
                    onClick={handlePrint}
                    disabled={loadingPreview || !data}
                  >
                    <Printer className="w-3.5 h-3.5 text-primary" /> Print
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs font-semibold"
                    onClick={() => handleExport("pdf")}
                    disabled={exporting !== null || loadingPreview || !data}
                  >
                    {exporting === "pdf" ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" /> : <FileType className="w-3.5 h-3.5 text-red-500" />}
                    PDF
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs font-semibold"
                    onClick={() => handleExport("xlsx")}
                    disabled={exporting !== null || loadingPreview || !data}
                  >
                    {exporting === "xlsx" ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" /> : <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />}
                    Excel
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs font-semibold"
                    onClick={() => handleExport("csv")}
                    disabled={exporting !== null || loadingPreview || !data}
                  >
                    {exporting === "csv" ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" /> : <FileText className="w-3.5 h-3.5 text-blue-500" />}
                    CSV
                  </Button>
                </div>
              </div>

              {/* Jersey Sizing Report Options Strip */}
              {activeReport === "jersey_sizing" && (
                <div className="no-print px-4 sm:px-5 py-2 border-b border-border/40 bg-slate-50/70 flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <Checkbox
                      checked={effectiveIncludeLowerSize}
                      onCheckedChange={(checked) =>
                        setFilters((prev) => ({
                          ...prev,
                          includeLowerSize: checked === true,
                        }))
                      }
                    />
                    <span>Include Lower Size Column (24–44)</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-slate-600 font-medium">Group By</Label>
                    <Select
                      value={filters.jerseyGroupBy ?? "jerseySize"}
                      onValueChange={(val) =>
                        setFilters((prev) => ({
                          ...prev,
                          jerseyGroupBy: val as Filters["jerseyGroupBy"],
                        }))
                      }
                    >
                      <SelectTrigger className="h-7 w-44 text-xs bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="jerseySize" className="text-xs">Jersey Size (XXS–5XL)</SelectItem>
                        <SelectItem value="lowerSize" className="text-xs">Lower Size (24–44)</SelectItem>
                        <SelectItem value="team" className="text-xs">Team</SelectItem>
                        <SelectItem value="flat" className="text-xs">Flat Kit Sheet</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <FilterBar
                ctx={ctx}
                filters={filters}
                setFilters={setFilters}
                onRun={() => activeReport && loadPreview(activeReport, filters)}
                loading={loadingPreview}
              />

              <div className="p-4 sm:p-6 space-y-6 lg:flex-1 lg:overflow-y-auto">
                {error && (
                  <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-600 text-xs flex items-center justify-between gap-2">
                    <span>{error}</span>
                    <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => activeReport && loadPreview(activeReport, filters)}>
                      Retry
                    </Button>
                  </div>
                )}

                {loadingPreview ? (
                  <div className="space-y-4 py-8 max-w-4xl mx-auto">
                    <Skeleton className="h-10 w-3/4 rounded-xl" />
                    <Skeleton className="h-48 w-full rounded-2xl" />
                    <Skeleton className="h-64 w-full rounded-2xl" />
                  </div>
                ) : !data ? (
                  <div className="text-center py-16 text-muted-foreground text-sm">
                    No preview data generated yet. Click Refresh Preview.
                  </div>
                ) : (
                  <div ref={printAreaRef} className="report-printable-area space-y-6 max-w-5xl mx-auto">
                    <ReportBrandingHeader data={data} />

                    {data.summary && data.summary.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 no-print">
                        {data.summary.map((item, idx) => (
                          <div key={idx} className="p-3 bg-white border border-border rounded-xl shadow-xs">
                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{item.label}</p>
                            <p className="text-base font-bold text-slate-900 mt-0.5">{item.value}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {viewMode === "visual" && activeReport === "top_5_showcase" ? (
                      <div className="poster-capture-canvas">
                        <Top5ShowcasePoster data={data} tournament={ctx?.tournament || null} />
                      </div>
                    ) : viewMode === "visual" && activeReport === "team_showcase" ? (
                      <div className="poster-capture-canvas">
                        <TeamSoldSquadShowcase data={data} />
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {data.sections.map((section, idx) => (
                          <SectionTable key={idx} section={section} unit={data.auctionUnit ?? ctx?.tournament?.auctionUnit ?? "points"} />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function ReportBrandingHeader({ data }: { data: ReportData }) {
  const { logoSrc, brandName } = usePosterBranding();
  return (
    <div className="border-b border-border/70 pb-4 flex items-start justify-between gap-4">
      <div className="flex items-center gap-3">
        {logoSrc && (
          <img
            src={logoSrc}
            alt={brandName}
            className="h-10 sm:h-12 w-auto max-w-[150px] object-contain"
            crossOrigin="anonymous"
          />
        )}
        <div className="h-8 w-[1px] bg-border/80" />
        <div>
          <span className="text-[10px] font-black uppercase tracking-wider text-primary">
            {data.tournamentSport} · Official Tournament Report
          </span>
          <h1 className="text-lg sm:text-xl font-black font-display text-foreground leading-tight">
            {data.reportTitle}
          </h1>
          <p className="text-xs font-semibold text-muted-foreground">
            Tournament: <span className="text-foreground">{data.tournamentName}</span>
          </p>
        </div>
      </div>
      <div className="text-right text-[11px] text-muted-foreground flex-shrink-0">
        <Badge variant="outline" className="font-mono text-[9px] uppercase border-border/80">
          Verified by BidWar
        </Badge>
        <p className="mt-1 font-mono text-[10px]">
          {new Date(data.generatedAt).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </p>
      </div>
    </div>
  );
}

function NoTournamentState() {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center max-w-md">
        <Trophy className="w-14 h-14 text-amber-500 mx-auto mb-3" />
        <h2 className="font-display font-bold text-xl mb-1 text-slate-900">Select a Tournament</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Please select a tournament to view its detailed report catalogue.
        </p>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center max-w-md">
        <ShieldCheck className="w-14 h-14 text-amber-500 mx-auto mb-3" />
        <h2 className="font-display font-bold text-xl mb-1 text-slate-900">Select a Report</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Choose a report from the catalogue on the left to view data, apply filters, print sheets, or export to PDF, Excel, and CSV.
        </p>
      </div>
    </div>
  );
}

export function SectionTable({ section, unit = "points" }: { section: Section; unit?: AuctionUnit }) {
  if (!section.rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-6 text-center space-y-1.5">
        <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto">
          <BadgeCheck className="w-4 h-4" />
        </div>
        <p className="font-semibold text-xs text-foreground">
          {section.heading ? `${section.heading}: No matching records` : "No records to display"}
        </p>
        <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
          There are currently no rows matching the selected filters.
        </p>
      </div>
    );
  }

  const hasSerialNo = section.columns.some(c => c.key === "serialNo");

  return (
    <div className="space-y-2">
      {section.heading && (
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-4 bg-amber-500 rounded-sm print:hidden" />
          <p className="font-display font-bold text-sm text-slate-900">{section.heading}</p>
        </div>
      )}
      <div className="border border-border rounded-lg overflow-hidden bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs print-table">
            <thead className="bg-slate-50 border-b border-border">
              <tr>
                {!hasSerialNo && (
                  <th className="text-left px-3 py-2.5 font-bold text-slate-700 uppercase tracking-wider text-[11px] w-10">#</th>
                )}
                {section.columns.map(c => (
                  <th key={c.key} className="text-left px-3 py-2.5 font-bold text-slate-700 uppercase tracking-wider text-[11px] whitespace-nowrap">{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.rows.slice(0, 300).map((row, i) => (
                <tr key={i} className={`border-b border-border/70 transition hover:bg-slate-50 ${i % 2 === 0 ? "bg-white" : "bg-slate-50/40"}`}>
                  {!hasSerialNo && (
                    <td className="px-3 py-2.5 text-slate-500 font-mono text-[11px]">{i + 1}</td>
                  )}
                  {section.columns.map(c => (
                    <td key={c.key} className="px-3 py-2.5 whitespace-nowrap text-slate-900">{renderCell(row, c.key, unit)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {section.rows.length > 300 && (
          <div className="no-print text-[11px] text-slate-600 bg-slate-50 px-3 py-2 border-t border-border flex items-center justify-between">
            <span>Showing first 300 of {section.rows.length} rows.</span>
            <span>Download PDF/Excel to view full dataset.</span>
          </div>
        )}
      </div>
    </div>
  );
}

const MONEY_KEYS = new Set([
  "basePrice",
  "soldPrice",
  "retainedPrice",
  "acquisitionPrice",
  "purse",
  "boosterAmount",
  "effectivePurse",
  "purseUsed",
  "purseRemaining",
]);

function renderCell(row: Record<string, unknown>, key: string, unit: AuctionUnit = "points") {
  const v = row[key];
  if (v === null || v === undefined || v === "") return <span className="text-slate-400">-</span>;
  if (typeof v === "number") {
    if (MONEY_KEYS.has(key)) {
      return <span className="font-semibold text-slate-900">{formatReportAmount(v, unit)}</span>;
    }
    if (key === "utilization") return <span className="font-semibold text-slate-900">{v.toFixed(1)}%</span>;
    return String(v);
  }
  if (key === "jerseySize") {
    return <span className="font-medium text-slate-800">{jerseySizeLabel(String(v)) || String(v)}</span>;
  }
  if (key === "lowerSize") {
    return <span className="font-medium text-slate-800">{lowerSizeLabel(String(v)) || String(v)}</span>;
  }
  if (key === "status") {
    const s = String(v).toLowerCase();
    const cls =
      s === "sold" ? "bg-emerald-50 text-emerald-800 border-emerald-300"
      : s === "unsold" ? "bg-rose-50 text-rose-800 border-rose-300"
      : s === "retained" ? "bg-blue-50 text-blue-800 border-blue-300"
      : s === "withdrawn" ? "bg-slate-200 text-slate-700 border-slate-300"
      : "bg-slate-100 text-slate-700 border-slate-300";
    return <Badge className={`text-[9px] uppercase font-bold px-1.5 py-0 border ${cls}`}>{s}</Badge>;
  }
  return String(v);
}

function formatReportAmount(n: number, unit: AuctionUnit = "points"): string {
  if (unit === "rupee") {
    if (n >= 10000000) return `₹${(n / 10000000).toFixed(2)} Cr`;
    if (n >= 100000) return `₹${(n / 100000).toFixed(2)} L`;
    if (n >= 1000) return `₹${(n / 1000).toFixed(1)} K`;
    return `₹${n}`;
  }
  if (n >= 10000000) return `${(n / 10000000).toFixed(2)} Cr Pt.`;
  if (n >= 100000) return `${(n / 100000).toFixed(2)} L Pt.`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)} K Pt.`;
  return `${n} Pt.`;
}

export function FilterBar({
  ctx, filters, setFilters, onRun, loading,
}: {
  ctx: ReportContext | null; filters: Filters;
  setFilters: (f: Filters | ((prev: Filters) => Filters)) => void;
  onRun: () => void; loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!ctx) {
    return (
      <div className="px-5 py-3 border-b border-border/40 flex-shrink-0">
        <Skeleton className="h-8 w-64" />
      </div>
    );
  }
  function toggle<T>(key: keyof Filters, value: T, current: T[] | undefined) {
    const list = current ?? [];
    const next = list.includes(value) ? list.filter(x => x !== value) : [...list, value];
    setFilters(prev => ({ ...prev, [key]: next.length ? next : undefined }));
  }

  const jerseyOptions = (ctx.jerseySizeOptions?.length ? ctx.jerseySizeOptions : ctx.jerseySizes)
    .map(s => ({ id: s, label: jerseySizeLabel(s) }));
  const lowerOptions = (ctx.lowerSizeOptions?.length ? ctx.lowerSizeOptions : [...LOWER_SIZE_VALUES])
    .map(s => ({ id: s, label: lowerSizeLabel(s) || s }));

  const activeCount = (
    (filters.categoryIds?.length ?? 0) +
    (filters.teamIds?.length ?? 0) +
    (filters.statuses?.length ?? 0) +
    (filters.roles?.length ?? 0) +
    (filters.city ? 1 : 0) +
    (filters.jerseySizes?.length ?? 0) +
    (filters.lowerSizes?.length ?? 0) +
    (filters.genders?.length ?? 0) +
    (filters.playerTags?.length ?? 0) +
    (filters.paymentStatuses?.length ?? 0) +
    (filters.nonPlayingFilter && filters.nonPlayingFilter !== "all" ? 1 : 0) +
    (filters.search ? 1 : 0) +
    (filters.minPrice !== undefined ? 1 : 0) +
    (filters.maxPrice !== undefined ? 1 : 0)
  );

  return (
    <div className="border-b border-border/40 flex-shrink-0 bg-card/30">
      <div className="px-4 sm:px-5 py-2.5 flex items-center gap-2 flex-wrap">
        <Button size="sm" variant="outline" className={`h-8 gap-1.5 text-xs ${open ? "bg-muted border-primary/50" : ""}`} onClick={() => setOpen(o => !o)}>
          <Filter className="w-3.5 h-3.5" /> Filters
          {activeCount > 0 && <Badge className="ml-1 h-4 px-1.5 text-[10px] bg-primary/20 text-primary">{activeCount}</Badge>}
          <ChevronDown className={`w-3 h-3 ml-0.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input
            value={filters.search ?? ""}
            onChange={e => setFilters(p => ({ ...p, search: e.target.value || undefined }))}
            placeholder="Search player name..."
            className="h-8 w-44 sm:w-56 pl-8 text-xs bg-background"
          />
        </div>

        {/* Inline quick drop menus for Jersey Size & Lower Size */}
        <FilterDropdownMulti
          label="Jersey Size"
          options={jerseyOptions}
          selected={filters.jerseySizes ?? []}
          onToggle={s => toggle("jerseySizes", s, filters.jerseySizes)}
          onClear={() => setFilters(p => ({ ...p, jerseySizes: undefined }))}
        />
        <FilterDropdownMulti
          label="Lower Size"
          options={lowerOptions}
          selected={filters.lowerSizes ?? []}
          onToggle={s => toggle("lowerSizes", s, filters.lowerSizes)}
          onClear={() => setFilters(p => ({ ...p, lowerSizes: undefined }))}
        />

        {activeCount > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={() =>
              setFilters((prev) => ({
                includeLowerSize: prev.includeLowerSize,
                jerseyGroupBy: prev.jerseyGroupBy,
              }))
            }
          >
            <X className="w-3.5 h-3.5" /> Clear
          </Button>
        )}

        <Button size="sm" variant="secondary" className="h-8 gap-1.5 ml-auto text-xs" onClick={onRun} disabled={loading}>
          {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Refresh Preview
        </Button>
      </div>

      {open && (
        <div className="px-4 sm:px-5 pb-3.5 pt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-t border-border/30 bg-muted/10">
          <FilterDropdownField
            label="Categories"
            options={ctx.categories.map(c => ({ id: String(c.id), label: c.name }))}
            selected={(filters.categoryIds ?? []).map(String)}
            onToggle={id => toggle("categoryIds", Number(id), filters.categoryIds)}
            onClear={() => setFilters(p => ({ ...p, categoryIds: undefined }))}
          />
          <FilterDropdownField
            label="Teams"
            options={ctx.teams.map(t => ({ id: String(t.id), label: t.name }))}
            selected={(filters.teamIds ?? []).map(String)}
            onToggle={id => toggle("teamIds", Number(id), filters.teamIds)}
            onClear={() => setFilters(p => ({ ...p, teamIds: undefined }))}
          />
          <FilterDropdownField
            label="Status"
            options={STATUSES.map(s => ({ id: s, label: s.toUpperCase() }))}
            selected={filters.statuses ?? []}
            onToggle={s => toggle("statuses", s, filters.statuses)}
            onClear={() => setFilters(p => ({ ...p, statuses: undefined }))}
          />
          <FilterDropdownField
            label="Role"
            options={ctx.roles.map(r => ({ id: r, label: r.replace(/_/g, " ") }))}
            selected={filters.roles ?? []}
            onToggle={r => toggle("roles", r, filters.roles)}
            onClear={() => setFilters(p => ({ ...p, roles: undefined }))}
          />
          {(ctx.genders?.length ?? 0) > 0 && (
            <FilterDropdownField
              label="Gender"
              options={(ctx.genders ?? []).map(g => ({ id: g, label: formatPlayerGender(g) ?? g }))}
              selected={filters.genders ?? []}
              onToggle={g => toggle("genders", g, filters.genders)}
              onClear={() => setFilters(p => ({ ...p, genders: undefined }))}
            />
          )}
          {(ctx.playerTags?.length ?? 0) > 0 && (
            <FilterDropdownField
              label="Player Tag"
              options={(ctx.playerTags ?? []).map(t => ({ id: t, label: playerTagLabel(t) ?? t }))}
              selected={filters.playerTags ?? []}
              onToggle={t => toggle("playerTags", t, filters.playerTags)}
              onClear={() => setFilters(p => ({ ...p, playerTags: undefined }))}
            />
          )}
          {ctx.tournament.enableRegistrationPayment && (
            <FilterDropdownField
              label="Fee Status"
              options={PAYMENT_STATUSES.map(p => ({ id: p.id, label: p.label }))}
              selected={filters.paymentStatuses ?? []}
              onToggle={s => toggle("paymentStatuses", s as "pending" | "approved" | "rejected" | "unsubmitted", filters.paymentStatuses)}
              onClear={() => setFilters(p => ({ ...p, paymentStatuses: undefined }))}
            />
          )}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Squad Membership</Label>
            <Select
              value={filters.nonPlayingFilter ?? "all"}
              onValueChange={v =>
                setFilters(p => ({
                  ...p,
                  nonPlayingFilter: v === "all" ? undefined : (v as "playing_only" | "non_playing_only"),
                }))
              }
            >
              <SelectTrigger className="h-8 text-xs bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Members</SelectItem>
                <SelectItem value="playing_only" className="text-xs">Playing Squad Only</SelectItem>
                <SelectItem value="non_playing_only" className="text-xs">Non-Playing Staff Only</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">City contains</Label>
            <CityAutocomplete
              value={filters.city ?? ""}
              onChange={v => setFilters(p => ({ ...p, city: v || undefined }))}
              className="h-8 text-xs"
              showHint={false}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Min price ({ctx.tournament.auctionUnit === "rupee" ? "₹" : "Pt."})</Label>
            <Input
              type="number"
              value={filters.minPrice ?? ""}
              onChange={e => setFilters(p => ({ ...p, minPrice: e.target.value ? Number(e.target.value) : undefined }))}
              className="h-8 text-xs bg-white"
            />
            <IndianAmountHint value={filters.minPrice} className="text-[10px]" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Max price ({ctx.tournament.auctionUnit === "rupee" ? "₹" : "Pt."})</Label>
            <Input
              type="number"
              value={filters.maxPrice ?? ""}
              onChange={e => setFilters(p => ({ ...p, maxPrice: e.target.value ? Number(e.target.value) : undefined }))}
              className="h-8 text-xs bg-white"
            />
            <IndianAmountHint value={filters.maxPrice} className="text-[10px]" />
          </div>
        </div>
      )}
    </div>
  );
}

function FilterDropdownMulti({
  label,
  options,
  selected,
  onToggle,
  onClear,
}: {
  label: string;
  options: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={`h-8 gap-1.5 text-xs ${selected.length > 0 ? "border-primary/60 bg-primary/5 text-slate-900 font-semibold" : "bg-background"}`}
        >
          <span>{label}</span>
          {selected.length > 0 && (
            <Badge className="h-4 px-1.5 text-[10px] bg-primary/20 text-primary">
              {selected.length}
            </Badge>
          )}
          <ChevronDown className="w-3 h-3 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-2 space-y-1.5">
        <div className="flex items-center justify-between px-1 pb-1 border-b border-border/60">
          <span className="text-[11px] font-bold text-slate-700">{label}</span>
          {selected.length > 0 && (
            <button type="button" onClick={onClear} className="text-[11px] text-primary hover:underline font-medium">
              Reset
            </button>
          )}
        </div>
        <div className="max-h-56 overflow-y-auto space-y-0.5">
          {options.length === 0 ? (
            <p className="text-xs text-muted-foreground px-2 py-2">No options available</p>
          ) : (
            options.map((o) => {
              const checked = selected.includes(o.id);
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onToggle(o.id)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-left hover:bg-slate-100 transition"
                >
                  <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${checked ? "bg-primary border-primary text-white" : "border-slate-300 bg-white"}`}>
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <span className="truncate text-slate-800">{o.label}</span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FilterDropdownField({
  label,
  options,
  selected,
  onToggle,
  onClear,
}: {
  label: string;
  options: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  const summaryText =
    selected.length === 0
      ? `All ${label}`
      : selected.length === 1
        ? options.find((o) => o.id === selected[0])?.label ?? selected[0]
        : `${selected.length} selected`;

  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="w-full h-8 justify-between px-2.5 text-xs font-normal bg-white"
          >
            <span className="truncate text-slate-800">{summaryText}</span>
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0 ml-1" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60 p-2 space-y-1.5">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-border/60">
            <span className="text-[11px] font-bold text-slate-700">{label}</span>
            {selected.length > 0 && (
              <button type="button" onClick={onClear} className="text-[11px] text-primary hover:underline font-medium">
                Reset
              </button>
            )}
          </div>
          <div className="max-h-52 overflow-y-auto space-y-0.5">
            {options.length === 0 ? (
              <p className="text-xs text-muted-foreground px-2 py-2">None</p>
            ) : (
              options.map((o) => {
                const checked = selected.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onToggle(o.id)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-left hover:bg-slate-100 transition"
                  >
                    <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${checked ? "bg-primary border-primary text-white" : "border-slate-300 bg-white"}`}>
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="truncate text-slate-800">{o.label}</span>
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
