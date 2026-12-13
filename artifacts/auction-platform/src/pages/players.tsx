import { Fragment, useEffect, useMemo, useRef, useState, useCallback, type Dispatch, type SetStateAction } from "react";
import { useCricketConfig, getCapabilityDefaultsForRole } from "@/hooks/use-cricket-config";
import { CricketClassificationFields, type CricketCapabilityKey } from "@/components/cricket/cricket-classification-fields";
import { ImageEditorDialog } from "@/components/image-editor-dialog";
import { ImagePreviewModal } from "@/components/ui/image-preview-modal";
import { OrganizerIdentityReportsSection } from "@/components/identity/organizer-identity-reports-section";
import {
  PLAYER_PHOTO_ASPECT,
  PLAYER_PHOTO_EXPORT_MAX_MB,
  PLAYER_PHOTO_WIDTH,
} from "@/lib/player-photo";
import { useRoute } from "wouter";
import {
  useListPlayers,
  useListCategories,
  useListTeams,
  useGetTournament,
  useGetRegistrationStatus,
  useCreatePlayer,
  useUpdatePlayer,
  useDeletePlayer,
  useBulkCreatePlayers,
  useApproveRegistrationPayment,
  useRejectRegistrationPayment,
  useResetRegistrationPaymentPending,
  useSearchGlobalPlayers,
  getSearchGlobalPlayersQueryKey,
  useListImportSources,
  getListImportSourcesQueryKey,
  useListImportCandidates,
  getListImportCandidatesQueryKey,
  useImportPlayersFromTournament,
  getListPlayersQueryKey,
  getListCategoriesQueryKey,
  getListTeamsQueryKey,
  getGetTeamPursesQueryKey,
  getGetTournamentQueryKey,
  getGetRegistrationStatusQueryKey,
  type SearchGlobalPlayersParams,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { playerRegistrationShareUrl } from "@workspace/api-base/registration-url";
import { AppLayout } from "@/components/layout";
import { OrganizerFormDialogHeader, OrganizerSectionHeader } from "@/components/organizer-page-chrome";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { RegistrationPaymentReview } from "@/components/registration-payment/registration-payment-review";
import { PaymentStatusBadge } from "@/components/registration-payment/payment-status-badge";
import type { RegistrationPaymentStatus } from "@workspace/api-base/registration-payment";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, Pencil, Trash2, User, UserRound, Upload, Download, ExternalLink, X, ArrowLeft, Sparkles, Loader2, AlertTriangle, Users, CalendarDays, ChevronDown, MoreHorizontal, Copy, Check, ArrowUp, ArrowDown, ArrowUpDown, Filter, SlidersHorizontal, Search, CalendarX, Lock, CheckCircle2, MessageCircle, MessageSquare, ListOrdered, Shirt, Coins, Trophy, FileText, FileSpreadsheet, AlertCircle, XCircle } from "lucide-react";
import { formatIndianRupee, normalizeAuctionUnit, type AuctionUnit } from "@/lib/format";
import { IndianAmountHint } from "@/components/ui/indian-amount-hint";
import { cldUrl } from "@/lib/cloudinary";
import {
  buildCsvTemplateExampleRow,
  buildCsvTemplateHeaders,
  fetchSportSpecCatalog,
  parsePlayerCsv,
  parsePlayerFile,
  type ParsedBulkPlayer,
  type SportSpecCatalog,
} from "@/lib/csv-player-import";
import { getTagTheme, TAG_PULSE_ANIMATION, TAG_PULSE_KEYFRAMES, PLAYER_TAG_OPTIONS, playerTagLabel } from "@/lib/tag-theme";
import { filterPlayerTagOptions, getSportCapabilities } from "@/lib/sport-capabilities";
import { Skeleton } from "@/components/ui/skeleton";
import { useRoleSpecMap } from "@/hooks/use-role-spec-groups";
import { buildPlayerRoleSelectOptions, playerRoleUpdateValue } from "@/lib/player-role-options";
import { parseIndianMobile, sanitizeMobileInput, mobilesMatch } from "@workspace/api-base/mobile";
import { parseOptionalEmail } from "@workspace/api-base/email";
import { OptionalEmailField } from "@/components/optional-email-field";
import { CityAutocomplete } from "@/components/city-autocomplete";
import { JerseySizeSelect } from "@/components/jersey-size-select";
import { LowerSizeSelect } from "@/components/lower-size-select";
import type { JerseySize } from "@workspace/api-base/jersey-size";
import { jerseySizeLabel, normalizeJerseySize } from "@workspace/api-base/jersey-size";
import { lowerSizeLabel, normalizeLowerSize, type LowerSize } from "@workspace/api-base/lower-size";
import { useToast } from "@/hooks/use-toast";
import {
  applySpecificationsToSelections,
  buildSpecificationsPayload,
} from "@/lib/player-specifications";
import { PlayerGenderSelect, formatPlayerGender } from "@/components/player-gender-select";
import { mapStoredGenderToPortrait, resolvePlayerGenderFilterKey } from "@workspace/api-base/player-gender";
import { settingsPath } from "@/lib/settings-navigation";
import { cn } from "@/lib/utils";
import {
  canEditPlayerBidValue,
  getOrganizerBidOptions,
  shouldShowPlayerBidValueSelector,
} from "@workspace/api-base/bid-value";
import { resolvePlayerAuctionDisplay } from "@/lib/player-auction-display";
import {
  reinstateTournamentPlayer,
  withdrawTournamentPlayer,
  compactTournamentPlayerSerialNumbers,
} from "@/lib/registration-api";
import { exportPlayersToExcel } from "@/lib/export-players-excel";
import { exportPlayersToCsv } from "@/lib/export-players-csv";
import { useGoogleSheetsExport } from "@/hooks/use-google-sheets-export";
import { GoogleSheetsReconnectBanner, PlayersExportMenu } from "@/components/players-export-menu";
import { PlayerCategorySelect, type PlayerCategoryOption } from "@/components/player-category-select";
import {
  parseRegistrationFieldsConfig,
  buildRegistrationFieldVisibility,
  buildRegistrationFieldRequirements,
  type RegistrationCustomQuestion,
  type RegistrationFieldsConfig,
} from "@workspace/api-base";
import {
  PlayerAuctionHistorySection,
  usePlayerAuctionHistory,
} from "@/components/player-auction-history";

// ─── Global Player Search Autocomplete ────────────────────────────────────────

type SuggestionProfile = {
  id: number;
  name: string;
  mobileNumber?: string | null;
  email?: string | null;
  city?: string | null;
  age?: number | null;
  gender?: string | null;
  role?: string | null;
  photoUrl?: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  specialization?: string | null;
  achievements?: string | null;
  jerseyNumber?: string | null;
  jerseySize?: string | null;
  lowerSize?: string | null;
  cricheroUrl?: string | null;
  availabilityDates?: string | null;
  basePrice?: number;
  specifications?: { specGroupId: number; groupName?: string; value: string }[];
  appearanceCount: number;
};

function GlobalPlayerSearch({ value, onChange, onFillFromProfile, sportSlug }: {
  value: string;
  onChange: (v: string) => void;
  onFillFromProfile: (p: SuggestionProfile) => void;
  sportSlug?: string;
}) {
  const [open, setOpen] = useState(false);
  const [debouncedQ, setDebouncedQ] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(value), 300);
    return () => clearTimeout(t);
  }, [value]);

  const { data: suggestions, isLoading, isFetching } = useSearchGlobalPlayers(
    { q: debouncedQ, limit: 8, ...(sportSlug ? { sport: sportSlug } : {}) } as SearchGlobalPlayersParams & { sport?: string },
    { query: { queryKey: getSearchGlobalPlayersQueryKey({ q: debouncedQ, ...(sportSlug ? { sport: sportSlug } : {}) }), enabled: debouncedQ.length >= 2 } },
  );

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const searching = open && debouncedQ.length >= 2 && (isLoading || isFetching);
  const showDropdown = open && debouncedQ.length >= 2 && (searching || (suggestions?.length ?? 0) > 0);

  return (
    <div ref={containerRef} className="relative">
      <Input
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        required
        autoComplete="off"
      />
      {showDropdown && (
        <div className="absolute z-50 top-full mt-1 left-0 right-0 bg-popover border border-border rounded-lg shadow-xl overflow-hidden">
          {searching ? (
            <div className="flex items-center gap-2.5 px-3 py-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-primary" />
              Searching player database…
            </div>
          ) : (suggestions?.length ?? 0) === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground text-center">No matching players found</p>
          ) : (
          suggestions!.map(p => (
            <button
              key={p.id}
              type="button"
              className="w-full text-left px-3 py-2.5 hover:bg-accent transition-colors flex items-center gap-3 border-b border-border/40 last:border-0"
              onMouseDown={() => { onFillFromProfile(p as SuggestionProfile); setOpen(false); }}
            >
              <div className="w-8 h-8 rounded-full bg-card border border-border flex items-center justify-center flex-shrink-0 overflow-hidden">
                {p.photoUrl ? (
                  <img src={cldUrl(p.photoUrl, "thumbnail")} alt={p.name} className="w-full h-full object-cover" decoding="async" />
                ) : (
                  <User className="w-4 h-4 text-muted-foreground/40" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm truncate">{p.name}</span>
                  {p.role && <span className="text-xs text-muted-foreground capitalize">{p.role}</span>}
                  {p.appearanceCount > 1 && (
                    <span className="text-[10px] bg-primary/20 text-primary px-1.5 py-0.5 rounded">
                      {p.appearanceCount} tournaments
                    </span>
                  )}
                </div>
                <div className="flex gap-2 text-xs text-muted-foreground">
                  {p.city && <span>{p.city}</span>}
                  {p.mobileNumber && <span className="font-mono">{p.mobileNumber}</span>}
                </div>
              </div>
            </button>
          ))
          )}
        </div>
      )}
    </div>
  );
}

// ─── Tournament Import Dialog ──────────────────────────────────────────────────

function TournamentImportDialog({ tournamentId, onClose }: {
  tournamentId: number;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [step, setStep] = useState<1 | 2>(1);
  const [sourceTournamentId, setSourceTournamentId] = useState<number | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ imported: number; skipped: number; total: number } | null>(null);

  const importMutation = useImportPlayersFromTournament();

  const { data: sources, isLoading: sourcesLoading } = useListImportSources(tournamentId, {
    query: { queryKey: getListImportSourcesQueryKey(tournamentId), enabled: !!tournamentId },
  });

  const { data: candidates, isLoading: candidatesLoading } = useListImportCandidates(
    tournamentId,
    { sourceTournamentId: sourceTournamentId ?? 0 },
    {
      query: {
        queryKey: getListImportCandidatesQueryKey(tournamentId, { sourceTournamentId: sourceTournamentId ?? 0 }),
        enabled: !!sourceTournamentId,
      },
    },
  );

  const filteredCandidates = (candidates || []).filter(p => {
    if (!search) return true;
    return p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.mobileNumber || "").includes(search);
  });

  const nonDupeCount = (candidates || []).filter(p => !p.isDuplicate).length;
  const dupeCount = (candidates || []).filter(p => p.isDuplicate).length;

  function selectAllNonDupes() {
    setSelectedIds(new Set((candidates || []).filter(p => !p.isDuplicate).map(p => p.id)));
  }

  function deselectAll() { setSelectedIds(new Set()); }

  function togglePlayer(id: number) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function handleImport() {
    if (selectedIds.size === 0 || !sourceTournamentId) return;
    const res = await importMutation.mutateAsync({
      tournamentId,
      data: {
        sourceTournamentId,
        playerIds: Array.from(selectedIds),
      },
    });
    setResult(res);
    qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
  }

  // Result screen
  if (result) {
    return (
      <div className="space-y-5">
        <div className={`p-5 rounded-lg border ${result.imported > 0 ? "border-green-500/40 bg-green-500/10" : "border-yellow-500/40 bg-yellow-500/10"}`}>
          <p className="font-bold text-xl">{result.imported} player{result.imported !== 1 ? "s" : ""} imported</p>
          {result.skipped > 0 && (
            <p className="text-sm text-muted-foreground mt-1">{result.skipped} skipped — already in tournament</p>
          )}
        </div>
        <Button className="w-full" onClick={onClose}>Done</Button>
      </div>
    );
  }

  // Step 1 — Source selection
  if (step === 1) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Select a tournament to import players from.</p>
        {sourcesLoading ? (
          <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-16" />)}</div>
        ) : (sources || []).length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Users className="w-10 h-10 mx-auto mb-3 opacity-25" />
            <p className="font-medium">No other tournaments found</p>
            <p className="text-xs mt-1">Other tournaments with registered players will appear here.</p>
          </div>
        ) : (
          <div className="space-y-2 max-h-[55vh] overflow-y-auto">
            {(sources || []).map(s => (
              <button
                key={s.id}
                type="button"
                className="w-full text-left border border-border hover:border-primary/50 hover:bg-accent/40 rounded-lg p-4 transition-all"
                onClick={() => { setSourceTournamentId(s.id); setSourceName(s.name); setStep(2); }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{s.name}</p>
                    <p className="text-xs text-muted-foreground capitalize mt-0.5">
                      {s.sport}{s.auctionDate ? ` · ${s.auctionDate}${(s as { auctionTime?: string | null }).auctionTime ? ` ${(s as { auctionTime?: string | null }).auctionTime}` : ""}` : ""}
                    </p>
                  </div>
                  <Badge variant="outline" className="font-mono shrink-0">{s.playerCount} players</Badge>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Step 2 — Player selection
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { setStep(1); setSelectedIds(new Set()); setSearch(""); }}
          className="text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <span className="font-semibold text-sm truncate">{sourceName}</span>
        <span className="text-muted-foreground text-xs ml-auto shrink-0">{selectedIds.size} selected</span>
      </div>

      <div className="flex gap-2">
        <Input
          placeholder="Filter by name or mobile..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 h-8 text-sm"
        />
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={selectAllNonDupes} disabled={nonDupeCount === 0}>
          All ({nonDupeCount})
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={deselectAll} disabled={selectedIds.size === 0}>
          Clear
        </Button>
      </div>

      {dupeCount > 0 && (
        <div className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded px-3 py-2">
          {dupeCount} player{dupeCount !== 1 ? "s" : ""} already in this tournament — shown greyed out
        </div>
      )}

      <div className="space-y-1.5 max-h-[38vh] overflow-y-auto pr-0.5">
        {candidatesLoading ? (
          [1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-13" />)
        ) : filteredCandidates.length === 0 ? (
          <p className="text-center text-muted-foreground text-sm py-10">No players found</p>
        ) : filteredCandidates.map(p => (
          <button
            key={p.id}
            type="button"
            disabled={p.isDuplicate}
            className={`w-full text-left rounded-lg px-3 py-2.5 flex items-center gap-3 transition-all border ${
              p.isDuplicate
                ? "opacity-40 cursor-not-allowed border-border/30 bg-card/20"
                : selectedIds.has(p.id)
                ? "border-primary/60 bg-primary/10"
                : "border-border hover:border-primary/30 hover:bg-accent/40"
            }`}
            onClick={() => !p.isDuplicate && togglePlayer(p.id)}
          >
            <div className="w-4 h-4 flex-shrink-0 flex items-center justify-center rounded border border-border bg-card">
              {selectedIds.has(p.id) && !p.isDuplicate && (
                <div className="w-2.5 h-2.5 bg-primary rounded-sm" />
              )}
              {p.isDuplicate && <X className="w-2.5 h-2.5 text-amber-700" />}
            </div>
            <div className="w-7 h-7 rounded-full bg-card border border-border flex items-center justify-center flex-shrink-0 overflow-hidden">
              {p.photoUrl ? (
                <img src={cldUrl(p.photoUrl, "thumbnail")} alt={p.name} className="w-full h-full object-cover" loading="lazy" decoding="async" />
              ) : (
                <User className="w-3.5 h-3.5 text-muted-foreground/40" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm">{p.name}</span>
                {p.role && <span className="text-xs text-muted-foreground capitalize">{p.role}</span>}
                {p.isDuplicate && <span className="text-[10px] font-semibold text-amber-800">Already in tournament</span>}
              </div>
              <div className="flex gap-2 text-xs text-muted-foreground">
                {p.city && <span>{p.city}</span>}
                {p.mobileNumber && <span className="font-mono">{p.mobileNumber}</span>}
                {p.age != null && <span>Age {p.age}</span>}
              </div>
            </div>
          </button>
        ))}
      </div>

      <div className="flex gap-3 pt-2 border-t border-border">
        <Button
          className="flex-1"
          disabled={selectedIds.size === 0 || importMutation.isPending}
          onClick={handleImport}
        >
          {importMutation.isPending ? (
            <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing...</>
          ) : (
            <><Upload className="w-4 h-4 mr-2" /> Import {selectedIds.size} Player{selectedIds.size !== 1 ? "s" : ""}</>
          )}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
      </div>
    </div>
  );
}

// ─── Player Form ───────────────────────────────────────────────────────────────

const PLAYER_TAGS = PLAYER_TAG_OPTIONS;

export { playerTagLabel };

function PlayerForm({ tournamentId, player, tournamentPlayers, categories, teams, tournament, onClose }: {
  tournamentId: number;
  player?: any;
  tournamentPlayers?: any[];
  categories: any[];
  teams: any[];
  tournament?: any;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const createPlayer = useCreatePlayer();
  const updatePlayer = useUpdatePlayer();
  const [photoEditorOpen, setPhotoEditorOpen] = useState(false);
  const [filledFromProfile, setFilledFromProfile] = useState(false);
  const [basePriceTouched, setBasePriceTouched] = useState(false);
  const [mobileError, setMobileError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [mobileLookupLoading, setMobileLookupLoading] = useState(false);
  const [mobileLookedUp, setMobileLookedUp] = useState(false);
  const [pendingMobileProfile, setPendingMobileProfile] = useState<SuggestionProfile | null>(null);
  const [matchedTournamentPlayer, setMatchedTournamentPlayer] = useState<any | null>(null);
  const mobileDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [extraSpecSelections, setExtraSpecSelections] = useState<Record<number, string>>({});
  const isEdit = !!player;
  const showPlayerBidSelector = shouldShowPlayerBidValueSelector(tournament ?? {});
  const organizerBidOptions = getOrganizerBidOptions(tournament ?? {});
  const bidValueEditable = canEditPlayerBidValue(tournament?.status);
  const sportCaps = getSportCapabilities(tournament?.sport);
  const playerTagOptions = filterPlayerTagOptions(sportCaps, PLAYER_TAG_OPTIONS);
  const lockedBidDisplayAmount =
    player?.selectedBidValue ?? player?.basePrice ?? tournament?.minBid ?? 100000;

  // Dynamic roles from sport master table
  const [sportRoles, setSportRoles] = useState<{ id: number; roleName: string }[]>([]);
  useEffect(() => {
    let cancelled = false;
    const slug = tournament?.sport ?? "cricket";

    async function loadRoles() {
      try {
        const res = await fetch(`/api/sports/by-slug/${encodeURIComponent(slug)}/roles`, {
          credentials: "include",
        });
        if (!res.ok) {
          if (!cancelled) setSportRoles([]);
          return;
        }
        const data: unknown = await res.json();
        const roles = Array.isArray(data)
          ? data.filter(
              (item): item is { id: number; roleName: string } =>
                typeof item === "object" &&
                item !== null &&
                typeof (item as { id?: unknown }).id === "number" &&
                typeof (item as { roleName?: unknown }).roleName === "string",
            )
          : [];
        if (!cancelled) setSportRoles(roles);
      } catch {
        if (!cancelled) setSportRoles([]);
      }
    }

    void loadRoles();
    return () => {
      cancelled = true;
    };
  }, [tournament?.sport]);

  // Spec groups state — populated after role selection (see effects below, after form state)
  type SpecOption = { id: number; optionName: string };
  type SpecGroup = { id: number; groupName: string; displayOrder: number; optional: boolean; options: SpecOption[] };
  const [specGroups, setSpecGroups] = useState<SpecGroup[]>([]);
  const isFirstSpecRender = useRef(true);
  const SPEC_KEYS = ["battingStyle", "bowlingStyle", "specialization"] as const;
  const { isCricket, config: cricketConfig } = useCricketConfig(tournament?.sport);
  const [manualCapOverrides, setManualCapOverrides] = useState<Record<CricketCapabilityKey, boolean>>({
    batting: Boolean(player),
    bowling: Boolean(player),
    wicketkeeping: Boolean(player),
  });

  // Sync basePrice default when tournament loads after the form opens (new players only)
  useEffect(() => {
    if (!player && !basePriceTouched && tournament?.minBid) {
      setForm(f => ({ ...f, basePrice: tournament.minBid }));
    }
  }, [tournament?.minBid, player, basePriceTouched]);

  const [form, setForm] = useState({
    name: player?.name || "",
    city: player?.city || "",
    role: player?.role || "",
    canBat: ((player as any)?.canBat ?? null) as boolean | null,
    canBowl: ((player as any)?.canBowl ?? null) as boolean | null,
    canKeep: ((player as any)?.canKeep ?? null) as boolean | null,
    battingHand: ((player as any)?.battingHand ?? player?.battingStyle ?? "") as string,
    battingSpecialization: ((player as any)?.battingSpecialization ?? "") as string,
    bowlingArm: ((player as any)?.bowlingArm ?? "") as string,
    bowlingSpecialization: ((player as any)?.bowlingSpecialization ?? "") as string,
    battingStyle: player?.battingStyle || "",
    bowlingStyle: player?.bowlingStyle || "",
    specialization: player?.specialization || "",
    age: player?.age ? String(player.age) : "",
    gender: player?.gender ?? "",
    photoUrl: player?.photoUrl && !player.photoUrl.startsWith("data:") ? player.photoUrl : "",
    photoPublicId: player?.photoPublicId ?? "",
    basePrice: player?.basePrice || tournament?.minBid || 100000,
    selectedBidValue: player?.selectedBidValue ? String(player.selectedBidValue) : "",
    jerseyNumber: player?.jerseyNumber || "",
    jerseySize: (player?.jerseySize as JerseySize | null) || "",
    lowerSize: (player?.lowerSize as LowerSize | null) || "",
    achievements: player?.achievements || "",
    mobileNumber: player?.mobileNumber ? sanitizeMobileInput(player.mobileNumber) : "",
    email: player?.email || "",
    cricheroUrl: player?.cricheroUrl || "",
    availabilityDates: player
      ? (player.availabilityDates || "")
      : (tournament?.matchDates || ""),
    retainedPrice: player?.retainedPrice
      ? String(player.retainedPrice)
      : player?.status === "retained" && player?.basePrice
        ? String(player.basePrice)
        : "",
    retainedTeamId: player?.teamId && player?.status === "retained" ? String(player.teamId) : "",
    status: player?.status || "available",
    categoryId: player?.categoryId ? String(player.categoryId) : "",
    playerTag: player?.playerTag || "",
    playerTagTeamId: player?.playerTagTeamId ? String(player.playerTagTeamId) : "",
    isNonPlayingMember: player?.isNonPlayingMember ?? false,
    whatsappConsent: player ? player.whatsappConsent !== false : true,
    markPaymentCompleted: false,
  });

  const historyPlayerId = player?.id ?? matchedTournamentPlayer?.id ?? null;
  const historyMobile = form.mobileNumber || pendingMobileProfile?.mobileNumber || null;
  const historyGlobalPlayerId = player?.globalPlayerId ?? (pendingMobileProfile as any)?.globalPlayerId ?? null;

  const { data: formAuctionHistory, isLoading: isFormHistoryLoading } = usePlayerAuctionHistory({
    tournamentId,
    playerId: historyPlayerId,
    mobile: historyMobile,
    globalPlayerId: historyGlobalPlayerId,
    enabled: !!(historyPlayerId || (historyMobile && historyMobile.length >= 10) || historyGlobalPlayerId),
  });

  const [submitError, setSubmitError] = useState("");
  const regConfig: RegistrationFieldsConfig = useMemo(() => {
    return parseRegistrationFieldsConfig(
      (tournament as any)?.registrationFields ?? (tournament as any)?.registrationFieldsJson,
    );
  }, [tournament]);

  const customQuestions: RegistrationCustomQuestion[] = useMemo(() => {
    return regConfig.customQuestions ?? [];
  }, [regConfig]);

  const fieldVisibility = useMemo(() => {
    return buildRegistrationFieldVisibility(regConfig, tournament?.sport);
  }, [regConfig, tournament?.sport]);

  const fieldRequirements = useMemo(() => {
    return buildRegistrationFieldRequirements(regConfig, tournament?.sport);
  }, [regConfig, tournament?.sport]);

  const showPhoto = fieldVisibility.photo !== false;
  const showRole = fieldVisibility.role !== false;
  const showEmail = fieldVisibility.email !== false;
  const showCity = fieldVisibility.city !== false;
  const showAge = fieldVisibility.age !== false;
  const showGender = fieldVisibility.gender !== false;
  const showJerseyNumber = fieldVisibility.jerseyNumber !== false;
  const showJerseySize = fieldVisibility.jerseySize !== false;
  const showLowerSize = fieldVisibility.lowerSize !== false;
  const showJersey = showJerseyNumber || showJerseySize || showLowerSize;
  const showAchievements = fieldVisibility.achievements !== false;
  const showCrichero = sportCaps.hasLegacyCricketSpecs && fieldVisibility.cricheroUrl !== false;
  const showMatchAvailability = fieldVisibility.matchAvailability !== false;
  const showPhotoProfileSection = showPhoto || showAchievements || showCrichero || showMatchAvailability;

  const [customAnswers, setCustomAnswers] = useState<Record<string, any>>(() => {
    const raw = (player?.customAnswers as Record<string, any>) || (player?.customAnswersJson as Record<string, any>);
    if (!raw || typeof raw !== "object") return {};
    const validIds = new Set((regConfig.customQuestions ?? []).map((q) => q.id));
    const filtered: Record<string, any> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (validIds.has(k)) {
        filtered[k] = v;
      }
    }
    return filtered;
  });

  const handleCustomAnswerChange = (questionId: string, val: any) => {
    setCustomAnswers(prev => ({ ...prev, [questionId]: val }));
  };
  const [releaseRetainedOpen, setReleaseRetainedOpen] = useState(false);
  const isLiveAuction =
    tournament?.status === "active" || tournament?.status === "paused";
  const retainedTeamName = teams.find((t) => String(t.id) === form.retainedTeamId)?.name;

  // selectedRoleId must be derived AFTER form state to avoid temporal dead zone
  const selectedRoleId = sportRoles.find(r => r.roleName === form.role)?.id;
  useEffect(() => {
    if (!selectedRoleId) {
      setSpecGroups([]);
      return;
    }

    let cancelled = false;

    async function loadSpecs() {
      try {
        const res = await fetch(`/api/sports/roles/${selectedRoleId}/specs`, {
          credentials: "include",
        });
        if (!res.ok) {
          if (!cancelled) setSpecGroups([]);
          return;
        }
        const data: unknown = await res.json();
        const groups = Array.isArray(data)
          ? data.filter(
              (group): group is SpecGroup =>
                typeof group === "object" &&
                group !== null &&
                typeof (group as { id?: unknown }).id === "number" &&
                typeof (group as { groupName?: unknown }).groupName === "string" &&
                typeof (group as { displayOrder?: unknown }).displayOrder === "number" &&
                Array.isArray((group as { options?: unknown }).options),
            )
          : [];
        if (!cancelled) setSpecGroups(groups);
      } catch {
        if (!cancelled) setSpecGroups([]);
      }
    }

    void loadSpecs();
    return () => {
      cancelled = true;
    };
  }, [selectedRoleId]);
  useEffect(() => {
    if (isFirstSpecRender.current) { isFirstSpecRender.current = false; return; }
    setForm(prev => ({ ...prev, battingStyle: "", bowlingStyle: "", specialization: "" }));
    setExtraSpecSelections({});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.role]);

  const sortedSpecGroups = [...specGroups].sort((a, b) => a.displayOrder - b.displayOrder);
  const playerSpecSignature = useMemo(
    () => JSON.stringify(
      ((player as { specifications?: { specGroupId: number; value: string }[] } | undefined)
        ?.specifications ?? [])
        .map((s) => [s.specGroupId, s.value]),
    ),
    [player],
  );
  const sortedSpecGroupIds = useMemo(
    () => sortedSpecGroups.map((g) => g.id).join(","),
    [sortedSpecGroups],
  );

  useEffect(() => {
    if (!player || sortedSpecGroups.length === 0) return;
    const playerSpecs = (player as { specifications?: { specGroupId: number; value: string }[] })
      .specifications;
    const { legacyForm, extraSelections } = applySpecificationsToSelections(
      sortedSpecGroups,
      playerSpecs,
      {
        battingStyle: player.battingStyle ?? "",
        bowlingStyle: player.bowlingStyle ?? "",
        specialization: player.specialization ?? "",
      },
    );
    setForm((prev) => ({
      ...prev,
      battingStyle: legacyForm.battingStyle ?? prev.battingStyle,
      bowlingStyle: legacyForm.bowlingStyle ?? prev.bowlingStyle,
      specialization: legacyForm.specialization ?? prev.specialization,
    }));
    setExtraSpecSelections(extraSelections);
  }, [player, playerSpecSignature, sortedSpecGroupIds]);

  const duplicateNameMatch = useMemo(() => {
    const trimmed = form.name.trim().toLowerCase();
    if (!trimmed || !tournamentPlayers?.length) return null;
    const excludeId = player?.id ?? matchedTournamentPlayer?.id;
    return tournamentPlayers.find(
      (p) => p.id !== excludeId && p.name.trim().toLowerCase() === trimmed,
    ) ?? null;
  }, [form.name, tournamentPlayers, player?.id, matchedTournamentPlayer?.id]);

  function findTournamentPlayerByMobile(mobile: string) {
    const parsed = parseIndianMobile(mobile);
    if (!parsed.ok || !tournamentPlayers?.length) return null;
    return tournamentPlayers.find(
      (p) => p.mobileNumber && mobilesMatch(p.mobileNumber, parsed.normalized),
    ) ?? null;
  }

  function handleMobileChange(val: string) {
    const digitsOnly = val.replace(/\D/g, "");
    const parsedPaste = digitsOnly.length > 10 ? parseIndianMobile(val) : null;
    const sanitized = parsedPaste?.ok ? parsedPaste.normalized : sanitizeMobileInput(val);
    f("mobileNumber", sanitized);
    if (mobileError) setMobileError("");
    setMobileLookedUp(false);
    setPendingMobileProfile(null);
    setMatchedTournamentPlayer(null);
    if (player) return;
    if (sanitized.length >= 10) {
      const tournamentMatch = findTournamentPlayerByMobile(sanitized);
      if (tournamentMatch) {
        setMatchedTournamentPlayer(tournamentMatch);
        setMobileLookedUp(true);
        setFilledFromProfile(true);
        if (tournamentMatch.customAnswers || tournamentMatch.customAnswersJson) {
          const matchedAnswers = (tournamentMatch.customAnswers || tournamentMatch.customAnswersJson) as Record<string, any>;
          if (matchedAnswers && typeof matchedAnswers === "object") {
            const validIds = new Set((regConfig.customQuestions ?? []).map((q) => q.id));
            const filtered: Record<string, any> = {};
            for (const [k, v] of Object.entries(matchedAnswers)) {
              if (validIds.has(k)) {
                filtered[k] = v;
              }
            }
            setCustomAnswers(filtered);
          }
        }
        setForm(prev => ({
          ...prev,
          name: tournamentMatch.name || prev.name,
          email: tournamentMatch.email ?? prev.email,
          city: tournamentMatch.city ?? prev.city,
          age: tournamentMatch.age != null ? String(tournamentMatch.age) : prev.age,
          gender: tournamentMatch.gender ?? prev.gender,
          role: tournamentMatch.role ?? prev.role,
          photoUrl: tournamentMatch.photoUrl ?? prev.photoUrl,
          battingStyle: tournamentMatch.battingStyle ?? prev.battingStyle,
          bowlingStyle: tournamentMatch.bowlingStyle ?? prev.bowlingStyle,
          specialization: tournamentMatch.specialization ?? prev.specialization,
          jerseyNumber: tournamentMatch.jerseyNumber ?? prev.jerseyNumber,
          jerseySize: (tournamentMatch.jerseySize as JerseySize | null) ?? prev.jerseySize,
          lowerSize: (tournamentMatch.lowerSize as LowerSize | null) ?? prev.lowerSize,
          achievements: tournamentMatch.achievements ?? prev.achievements,
          cricheroUrl: tournamentMatch.cricheroUrl ?? prev.cricheroUrl,
          availabilityDates: tournamentMatch.availabilityDates ?? prev.availabilityDates,
          categoryId: tournamentMatch.categoryId != null ? String(tournamentMatch.categoryId) : prev.categoryId,
          basePrice: tournamentMatch.basePrice ?? prev.basePrice,
          selectedBidValue: tournamentMatch.selectedBidValue ? String(tournamentMatch.selectedBidValue) : prev.selectedBidValue,
          status: tournamentMatch.status ?? prev.status,
          retainedTeamId: tournamentMatch.teamId ? String(tournamentMatch.teamId) : prev.retainedTeamId,
        }));
        return;
      }
    }
    if (mobileDebounceRef.current) clearTimeout(mobileDebounceRef.current);
    const digits = sanitized;
    if (digits.length >= 10) {
      mobileDebounceRef.current = setTimeout(async () => {
        setMobileLookupLoading(true);
        try {
          const sportQ = tournament?.sport ? `&sport=${encodeURIComponent(tournament.sport)}` : "";
          const res = await fetch(`/api/global-players/search?q=${encodeURIComponent(sanitized)}&limit=1${sportQ}`, {
            credentials: "include",
          });
          if (!res.ok) return;
          const data: unknown = await res.json();
          const suggestions = Array.isArray(data)
            ? data.filter(
                (item): item is SuggestionProfile =>
                  typeof item === "object" &&
                  item !== null &&
                  typeof (item as { id?: unknown }).id === "number" &&
                  typeof (item as { name?: unknown }).name === "string",
              )
            : [];
          const match = suggestions.length > 0 ? suggestions[0] : undefined;
          if (match) {
            setPendingMobileProfile(match);
            fillFromProfile(match);
          }
        } catch {
          // ignore lookup errors
        } finally {
          setMobileLookupLoading(false);
          setMobileLookedUp(true);
        }
      }, 500);
    }
  }

  function applyMobileProfile() {
    if (!pendingMobileProfile) return;
    fillFromProfile(pendingMobileProfile);
  }

  const handleCricketRoleChange = (newRole: string) => {
    const defaults = getCapabilityDefaultsForRole(cricketConfig, newRole);
    setForm((prev) => ({
      ...prev,
      role: newRole,
      ...(defaults
        ? {
            canBat: manualCapOverrides.batting ? prev.canBat : defaults.canBat,
            canBowl: manualCapOverrides.bowling ? prev.canBowl : defaults.canBowl,
            canKeep: manualCapOverrides.wicketkeeping ? prev.canKeep : defaults.canKeep,
          }
        : {}),
    }));
  };

  const handleCricketCapabilityChange = (key: CricketCapabilityKey, enabled: boolean) => {
    setManualCapOverrides((prev) => ({ ...prev, [key]: true }));
    setForm((prev) => ({
      ...prev,
      ...(key === "batting" ? { canBat: enabled } : {}),
      ...(key === "bowling" ? { canBowl: enabled } : {}),
      ...(key === "wicketkeeping" ? { canKeep: enabled } : {}),
    }));
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const mobileResult = parseIndianMobile(form.mobileNumber);
    if (!mobileResult.ok) {
      setMobileError(mobileResult.error);
      return;
    }
    setMobileError("");
    setEmailError("");
    setSubmitError("");
    const emailResult = parseOptionalEmail(form.email);
    if (!emailResult.ok) {
      setEmailError(emailResult.error);
      return;
    }
    if (showPhoto && fieldRequirements.photo && !form.photoUrl) {
      setSubmitError("Player photo is required for this tournament.");
      return;
    }
    if (showRole && fieldRequirements.role && !form.role) {
      setSubmitError("Playing role is required for this tournament.");
      return;
    }
    if (isCricket && cricketConfig) {
      const checkReq = (fieldKey: string, val: string, label: string) => {
        const fc = cricketConfig.fieldConfigs.find((f) => f.fieldKey === fieldKey);
        const grp = cricketConfig.attributeGroups.find((g) => g.fieldKey === fieldKey);
        const isReq = (fc?.visible !== false && fc?.required) || (grp && grp.visible && grp.active && !grp.optional);
        if (isReq && !val.trim()) {
          setSubmitError(`${label} is required.`);
          return false;
        }
        return true;
      };
      if (form.canBat === true) {
        if (!checkReq("batting_hand", form.battingHand, "Batting Hand")) return;
        if (!checkReq("batting_specialization", form.battingSpecialization, "Batting Specialization")) return;
      }
      if (form.canBowl === true) {
        if (!checkReq("bowling_arm", form.bowlingArm, "Bowling Arm")) return;
        if (!checkReq("bowling_style", form.bowlingStyle, "Bowling Style")) return;
        if (!checkReq("bowling_specialization", form.bowlingSpecialization, "Bowling Specialization")) return;
      }
    }
    if (showCity && fieldRequirements.city && !form.city.trim()) {
      setSubmitError("City is required for this tournament.");
      return;
    }
    if (showAge && fieldRequirements.age && !form.age) {
      setSubmitError("Age is required for this tournament.");
      return;
    }
    if (showGender && fieldRequirements.gender && !form.gender) {
      setSubmitError("Gender is required for this tournament.");
      return;
    }
    if (showJerseyNumber && fieldRequirements.jerseyNumber && !form.jerseyNumber.trim()) {
      setSubmitError("Jersey number is required for this tournament.");
      return;
    }
    if (showJerseySize && fieldRequirements.jerseySize && !form.jerseySize) {
      setSubmitError("Jersey size is required for this tournament.");
      return;
    }
    if (showLowerSize && fieldRequirements.lowerSize && !form.lowerSize) {
      setSubmitError("Lower size is required for this tournament.");
      return;
    }
    if (showEmail && fieldRequirements.email && !form.email.trim()) {
      setEmailError("Email is required for this tournament.");
      return;
    }
    if (showAchievements && fieldRequirements.achievements && !form.achievements.trim()) {
      setSubmitError("Achievements is required for this tournament.");
      return;
    }
    if (showCrichero && fieldRequirements.cricheroUrl && !form.cricheroUrl.trim()) {
      setSubmitError("CricHero URL is required for this tournament.");
      return;
    }
    if (showMatchAvailability && fieldRequirements.matchAvailability && (!form.availabilityDates || !form.availabilityDates.trim())) {
      setSubmitError("Match availability is required for this tournament.");
      return;
    }
    if (customQuestions.length > 0) {
      for (const q of customQuestions) {
        if (q.required) {
          const val = customAnswers[q.id];
          const empty =
            val === undefined ||
            val === null ||
            val === "" ||
            (Array.isArray(val) && val.length === 0);
          if (empty) {
            setSubmitError(`"${q.label}" is required.`);
            return;
          }
        }
      }
    }
    const specifications = buildSpecificationsPayload(
      sortedSpecGroups,
      {
        battingStyle: form.battingStyle,
        bowlingStyle: form.bowlingStyle,
        specialization: form.specialization,
      },
      extraSpecSelections,
    );
    const data = {
      name: form.name,
      city: showCity ? (form.city || undefined) : undefined,
      role: showRole ? playerRoleUpdateValue(form.role) : undefined,
      ...(isCricket
        ? {
            canBat: form.canBat,
            canBowl: form.canBowl,
            canKeep: form.canKeep,
            battingHand: form.canBat === true ? (form.battingHand || null) : null,
            battingSpecialization: form.canBat === true ? (form.battingSpecialization || null) : null,
            bowlingArm: form.canBowl === true ? (form.bowlingArm || null) : null,
            bowlingSpecialization: form.canBowl === true ? (form.bowlingSpecialization || null) : null,
            battingStyle: form.canBat === true ? (form.battingHand || undefined) : undefined,
            bowlingStyle: form.canBowl === true ? (form.bowlingStyle || undefined) : undefined,
            specialization:
              (form.canBat === true ? form.battingSpecialization : "") ||
              (form.canBowl === true ? form.bowlingSpecialization : "") ||
              undefined,
          }
        : {
            battingStyle: form.battingStyle || undefined,
            bowlingStyle: form.bowlingStyle || undefined,
            specialization: form.specialization || undefined,
            specifications: specifications.length > 0 ? specifications : undefined,
          }),
      age: showAge ? (form.age ? parseInt(form.age) : undefined) : undefined,
      gender: showGender
        ? (form.gender === "M" || form.gender === "F"
          ? form.gender
          : isEdit
            ? null
            : undefined)
        : undefined,
      photoUrl: showPhoto ? (form.photoUrl || undefined) : undefined,
      photoPublicId: showPhoto ? (form.photoPublicId || undefined) : undefined,
      ...(bidValueEditable
        ? showPlayerBidSelector
          ? { selectedBidValue: parseInt(form.selectedBidValue, 10) || undefined }
          : { basePrice: parseInt(String(form.basePrice)) || tournament?.minBid || 100000 }
        : {}),
      jerseyNumber: showJerseyNumber ? (form.jerseyNumber || undefined) : undefined,
      jerseySize: showJerseySize ? (normalizeJerseySize(form.jerseySize) ?? undefined) : undefined,
      lowerSize: showLowerSize ? (normalizeLowerSize(form.lowerSize) ?? undefined) : undefined,
      achievements: showAchievements ? (form.achievements || undefined) : undefined,
      mobileNumber: mobileResult.normalized,
      email: showEmail ? (emailResult.email || undefined) : undefined,
      cricheroUrl: showCrichero ? (form.cricheroUrl || undefined) : undefined,
      availabilityDates: showMatchAvailability ? (form.availabilityDates || undefined) : undefined,
      // Omit nulls on create — POST schema rejects null for retainedPrice.
      // PATCH clears team/retained fields server-side when leaving retained/sold.
      retainedPrice: form.status === "retained"
        ? parseInt(form.retainedPrice, 10)
          || parseInt(form.selectedBidValue, 10)
          || parseInt(String(form.basePrice), 10)
          || undefined
        : undefined,
      teamId: form.status === "retained" && form.retainedTeamId
        ? parseInt(form.retainedTeamId, 10)
        : undefined,
      status: form.status,
      categoryId: form.categoryId ? parseInt(form.categoryId) : undefined,
      playerTag: (form.playerTag || undefined) as any,
      playerTagTeamId: form.playerTagTeamId ? parseInt(form.playerTagTeamId) : undefined,
      isNonPlayingMember: form.isNonPlayingMember || undefined,
      whatsappConsent: form.whatsappConsent,
      markPaymentCompleted: !player && tournament?.enableRegistrationPayment ? form.markPaymentCompleted : undefined,
      customAnswers:
        customQuestions.length > 0
          ? Object.fromEntries(
              Object.entries(customAnswers).filter(
                ([k, v]) => customQuestions.some((q) => q.id === k) && v !== undefined && v !== null && v !== ""
              )
            )
          : (player?.customAnswers || player?.customAnswersJson)
            ? {}
            : undefined,
    };
    try {
      const saveTarget = player ?? matchedTournamentPlayer;
      if (saveTarget) {
        await updatePlayer.mutateAsync({
          tournamentId,
          playerId: saveTarget.id,
          data: data as any,
        });
      } else {
        await createPlayer.mutateAsync({ tournamentId, data: data as any });
      }
      qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getGetTeamPursesQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getListTeamsQueryKey(tournamentId) });
      onClose();
    } catch (err: unknown) {
      const apiErr = err as {
        data?: { error?: string; field?: string } | null;
        response?: { data?: { error?: string; field?: string } };
        message?: string;
      };
      const body = (apiErr?.data && typeof apiErr.data === "object" ? apiErr.data : null)
        ?? apiErr?.response?.data;
      const msg = body?.error || apiErr?.message || "Failed to save player";
      if (body?.field === "mobileNumber") {
        setMobileError(msg);
      } else if (body?.field === "email") {
        setEmailError(msg);
      } else {
        setSubmitError(msg);
      }
    }
  }

  const f = (key: string, val: string | number | boolean) => setForm(prev => ({ ...prev, [key]: val }));

  function applyStatusChange(nextStatus: string) {
    f("status", nextStatus);
    if (nextStatus === "retained") {
      const defaultPrice = form.selectedBidValue || String(form.basePrice || "");
      if (defaultPrice && !form.retainedPrice) {
        f("retainedPrice", defaultPrice);
      }
    }
  }

  function handleStatusChange(nextStatus: string) {
    if (isLiveAuction && form.status === "retained" && nextStatus === "available") {
      setReleaseRetainedOpen(true);
      return;
    }
    applyStatusChange(nextStatus);
  }

  function clearProfileFill(keepName = "") {
    setForm(prev => ({
      ...prev,
      name: keepName,
      city: "",
      role: "",
      battingStyle: "",
      bowlingStyle: "",
      specialization: "",
      age: "",
      gender: "",
      photoUrl: "",
      photoPublicId: "",
      achievements: "",
      jerseyNumber: "",
      jerseySize: "",
      lowerSize: "",
      cricheroUrl: "",
      basePrice: basePriceTouched ? prev.basePrice : (tournament?.minBid || 100000),
    }));
    setFilledFromProfile(false);
    setPendingMobileProfile(null);
    setMatchedTournamentPlayer(null);
    setExtraSpecSelections({});
    setCustomAnswers({});
  }

  function fillFromProfile(p: SuggestionProfile) {
    const gpAny = p as any;
    setManualCapOverrides({
      batting: typeof gpAny.canBat === "boolean",
      bowling: typeof gpAny.canBowl === "boolean",
      wicketkeeping: typeof gpAny.canKeep === "boolean",
    });
    setForm(prev => ({
      ...prev,
      name: p.name || prev.name,
      email: p.email || prev.email,
      city: p.city || prev.city,
      role: p.role || prev.role,
      canBat: typeof gpAny.canBat === "boolean" ? gpAny.canBat : null,
      canBowl: typeof gpAny.canBowl === "boolean" ? gpAny.canBowl : null,
      canKeep: typeof gpAny.canKeep === "boolean" ? gpAny.canKeep : null,
      battingHand: gpAny.battingHand || p.battingStyle || "",
      battingSpecialization: gpAny.battingSpecialization || "",
      bowlingArm: gpAny.bowlingArm || "",
      bowlingSpecialization: gpAny.bowlingSpecialization || "",
      age: p.age != null ? String(p.age) : prev.age,
      gender: p.gender || prev.gender,
      photoUrl: p.photoUrl || prev.photoUrl,
      achievements: p.achievements || prev.achievements,
      jerseyNumber: p.jerseyNumber || prev.jerseyNumber,
      jerseySize: (p.jerseySize as JerseySize | null) || prev.jerseySize,
      lowerSize: (p.lowerSize as LowerSize | null) || prev.lowerSize,
      cricheroUrl: p.cricheroUrl || prev.cricheroUrl,
      mobileNumber: p.mobileNumber || prev.mobileNumber,
      basePrice: p.basePrice || prev.basePrice,
    }));

    if (p.specifications?.length && sortedSpecGroups.length > 0) {
      const { legacyForm, extraSelections } = applySpecificationsToSelections(
        sortedSpecGroups,
        p.specifications,
        {
          battingStyle: p.battingStyle ?? "",
          bowlingStyle: p.bowlingStyle ?? "",
          specialization: p.specialization ?? "",
        },
      );
      setForm((prev) => ({
        ...prev,
        battingStyle: legacyForm.battingStyle ?? prev.battingStyle,
        bowlingStyle: legacyForm.bowlingStyle ?? prev.bowlingStyle,
        specialization: legacyForm.specialization ?? prev.specialization,
      }));
      setExtraSpecSelections(extraSelections);
    } else {
      setForm(prev => ({
        ...prev,
        battingStyle: p.battingStyle || prev.battingStyle,
        bowlingStyle: p.bowlingStyle || prev.bowlingStyle,
        specialization: p.specialization || prev.specialization,
      }));
    }

    setFilledFromProfile(true);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Contextual Status Badges */}
      {!player && matchedTournamentPlayer && (
        <div
          role="status"
          data-testid="duplicate-mobile-banner"
          className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start sm:items-center justify-between gap-2.5 shadow-sm"
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5 sm:mt-0" />
            <span className="leading-snug min-w-0 break-words">
              Player already registered in this tournament as <strong className="text-amber-950 font-semibold">{matchedTournamentPlayer.name}</strong>. Details loaded (saving will update this record).
            </span>
          </div>
        </div>
      )}

      {!player && !matchedTournamentPlayer && filledFromProfile && pendingMobileProfile && (
        <div
          role="status"
          data-testid="autofill-history-banner"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 shadow-sm"
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 shrink-0 text-emerald-700 mt-0.5 sm:mt-0" />
            <span className="leading-snug min-w-0 break-words">
              Auto-filled from previous tournament history (<strong className="text-emerald-950 font-semibold">{pendingMobileProfile.name}</strong>{pendingMobileProfile.appearanceCount > 1 ? ` · ${pendingMobileProfile.appearanceCount} tournaments` : ""}).
            </span>
          </div>
          <button
            type="button"
            className="self-end sm:self-auto text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2 shrink-0 cursor-pointer"
            onClick={() => clearProfileFill(form.name)}
          >
            Clear auto-fill
          </button>
        </div>
      )}

      {!matchedTournamentPlayer && duplicateNameMatch && (
        <div
          role="status"
          data-testid="duplicate-name-warning-banner"
          className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2.5 shadow-sm"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
          <span className="leading-snug min-w-0 break-words">
            Another player named <strong className="text-amber-950 font-semibold">{duplicateNameMatch.name}</strong> is already registered in this tournament with a different mobile number. Saving will add this player as a separate entry.
          </span>
        </div>
      )}

      {/* 1. Identity & Demographics */}
      <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
          <User className="w-3.5 h-3.5 text-slate-700" />
          <span>Basic Information</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 items-start">
          {/* Mobile Number */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium flex items-center justify-between">
              <span>Mobile Number <span className="text-destructive">*</span></span>
              {!player && mobileLookupLoading && (
                <span className="text-[10px] text-muted-foreground flex items-center gap-1 font-normal">
                  <Loader2 className="w-3 h-3 animate-spin" /> Looking up…
                </span>
              )}
            </Label>
            <div className="relative">
              <Input
                value={form.mobileNumber}
                onChange={e => handleMobileChange(e.target.value)}
                required
                type="tel"
                inputMode="numeric"
                maxLength={20}
                placeholder="10-digit mobile"
                className="h-9 pr-8 text-xs sm:text-sm"
              />
              {!player && !mobileLookupLoading && mobileLookedUp && (
                <span className="absolute right-2.5 top-2.5 pointer-events-none">
                  {matchedTournamentPlayer || pendingMobileProfile ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Search className="w-4 h-4 text-muted-foreground/40" />
                  )}
                </span>
              )}
            </div>
            {mobileError && <p className="text-xs text-destructive">{mobileError}</p>}
          </div>

          {/* Player Name */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">
              Player Name <span className="text-destructive">*</span>
            </Label>
            <Input
              value={form.name}
              onChange={e => f("name", e.target.value)}
              required
              placeholder="Full name"
              className="h-9 text-xs sm:text-sm"
            />
          </div>

          {/* Category (if tournament has categories) */}
          {categories.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Category</Label>
              <Select value={form.categoryId} onValueChange={v => f("categoryId", v)}>
                <SelectTrigger className="h-9 text-xs sm:text-sm">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Email Address */}
          {showEmail && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Email Address {fieldRequirements.email ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
              </Label>
              <Input
                type="email"
                value={form.email}
                onChange={e => { f("email", e.target.value); if (emailError) setEmailError(""); }}
                placeholder="name@example.com"
                className="h-9 text-xs sm:text-sm"
              />
              {emailError && <p className="text-xs text-destructive">{emailError}</p>}
            </div>
          )}

          {/* City */}
          {showCity && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                City {fieldRequirements.city ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
              </Label>
              <CityAutocomplete
                value={form.city}
                onChange={v => f("city", v)}
                showHint={false}
                placeholder="e.g. Mumbai, Delhi"
                className="h-9 text-xs sm:text-sm"
              />
            </div>
          )}

          {/* Age */}
          {showAge && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Age {fieldRequirements.age ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
              </Label>
              <Input
                type="number"
                min="5"
                max="99"
                value={form.age}
                onChange={e => f("age", e.target.value)}
                required={fieldRequirements.age}
                placeholder="e.g. 24"
                className="h-9 text-xs sm:text-sm"
              />
            </div>
          )}

          {/* Gender */}
          {showGender && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                Gender {fieldRequirements.gender ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
              </Label>
              <PlayerGenderSelect
                value={form.gender}
                onChange={(v) => f("gender", v)}
                hideLabel={true}
                triggerClassName="h-9 text-xs sm:text-sm"
              />
            </div>
          )}
        </div>
      </div>

      {/* Historical Auction Performance (if known) */}
      <PlayerAuctionHistorySection
        history={formAuctionHistory}
        isLoading={isFormHistoryLoading}
        fallbackAuctionUnit={tournament?.auctionUnit ?? "points"}
        emptyState={player || pendingMobileProfile ? "subtle" : "hidden"}
      />

      {/* 2. Role & Auction Valuation */}
      <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
          <Coins className="w-3.5 h-3.5 text-amber-500" />
          <span>Role & Auction Valuation</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
          {/* Role */}
          {showRole && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">
                {isCricket ? "Primary Role" : "Role"}{" "}
                {(isCricket && cricketConfig
                  ? (cricketConfig.fieldConfigs.find((fc) => fc.fieldKey === "primary_role")?.required ?? fieldRequirements.role)
                  : fieldRequirements.role) ? (
                  <span className="text-destructive">*</span>
                ) : (
                  <span className="text-muted-foreground font-normal">(Optional)</span>
                )}
              </Label>
              <Select
                value={form.role}
                onValueChange={(v) => (isCricket ? handleCricketRoleChange(v) : f("role", v))}
              >
                <SelectTrigger className="h-9 text-xs sm:text-sm">
                  <SelectValue placeholder="Select Primary Role" />
                </SelectTrigger>
                <SelectContent position="popper" className="max-h-60">
                  {buildPlayerRoleSelectOptions(
                    (isCricket && cricketConfig
                      ? [...cricketConfig.roles].filter((r) => r.active).sort((a, b) => a.displayOrder - b.displayOrder)
                      : sportRoles
                    ).map((r) => r.roleName),
                    form.role,
                    player?.role,
                  ).map((r) => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Base Price / Selected Bid Value */}
          <div className="space-y-1.5">
            {showPlayerBidSelector && bidValueEditable ? (
              <>
                <Label className="text-xs font-medium">
                  Selected Bid Value (₹) <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={form.selectedBidValue}
                  onValueChange={(v) => {
                    setBasePriceTouched(true);
                    f("selectedBidValue", v);
                    f("basePrice", v);
                  }}
                  required
                >
                  <SelectTrigger className="h-9 text-xs sm:text-sm">
                    <SelectValue placeholder="Select bid value" />
                  </SelectTrigger>
                  <SelectContent>
                    {organizerBidOptions.map((amount) => (
                      <SelectItem key={amount} value={String(amount)}>
                        {formatIndianRupee(amount)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <IndianAmountHint value={form.selectedBidValue} className="text-[10px]" />
              </>
            ) : showPlayerBidSelector && !bidValueEditable ? (
              <>
                <Label className="text-xs font-medium">Selected Bid Value (₹)</Label>
                <div className="flex h-9 w-full items-center rounded-md border border-input bg-muted/30 px-3 text-xs sm:text-sm">
                  {formatIndianRupee(lockedBidDisplayAmount)}
                </div>
              </>
            ) : bidValueEditable ? (
              <>
                <Label className="text-xs font-medium">
                  Base Price (₹) <span className="text-destructive">*</span>
                </Label>
                <Input
                  type="number"
                  value={form.basePrice}
                  onChange={e => { setBasePriceTouched(true); f("basePrice", e.target.value); }}
                  required
                  placeholder="e.g. 100000"
                  className="h-9 text-xs sm:text-sm"
                />
                <IndianAmountHint value={form.basePrice} className="text-[10px]" />
              </>
            ) : (
              <>
                <Label className="text-xs font-medium">Base Price (₹)</Label>
                <div className="flex h-9 w-full items-center rounded-md border border-input bg-muted/30 px-3 text-xs sm:text-sm">
                  {formatIndianRupee(lockedBidDisplayAmount)}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Dynamic Specifications / Cricket Classification */}
        {isCricket && cricketConfig ? (
          <CricketClassificationFields
            config={cricketConfig}
            showRole={false}
            roleOptions={[]}
            value={{
              role: form.role,
              canBat: form.canBat,
              canBowl: form.canBowl,
              canKeep: form.canKeep,
              battingHand: form.battingHand,
              battingSpecialization: form.battingSpecialization,
              bowlingArm: form.bowlingArm,
              bowlingStyle: form.bowlingStyle,
              bowlingSpecialization: form.bowlingSpecialization,
            }}
            onRoleChange={handleCricketRoleChange}
            onCapabilityChange={handleCricketCapabilityChange}
            onAttributeChange={(field, val) =>
              setForm((prev) => ({
                ...prev,
                [field]: val,
                ...(field === "battingHand" ? { battingStyle: val } : {}),
                ...(field === "battingSpecialization" || field === "bowlingSpecialization" ? { specialization: val } : {}),
              }))
            }
          />
        ) : sortedSpecGroups.length > 0 ? (
          <div className="pt-3 border-t border-border/50 space-y-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              {form.role || "Player"} Specifications
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {sortedSpecGroups.map((group, idx) => {
                const key = SPEC_KEYS[idx];
                const value = key ? form[key] : (extraSpecSelections[group.id] ?? "");
                const onValueChange = (v: string) => {
                  if (key) f(key, v);
                  else setExtraSpecSelections(prev => ({ ...prev, [group.id]: v }));
                };
                return (
                  <div key={group.id} className="space-y-1.5">
                    <Label className="text-xs font-medium">
                      {group.groupName}
                      {!group.optional && <span className="text-destructive ml-0.5">*</span>}
                    </Label>
                    {group.options.length > 0 ? (
                      <Select value={value} onValueChange={onValueChange}>
                        <SelectTrigger className="h-9 text-xs sm:text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {group.options.map(o => (
                            <SelectItem key={o.id} value={o.optionName}>{o.optionName}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        value={value}
                        onChange={e => onValueChange(e.target.value)}
                        placeholder={`Enter ${group.groupName}`}
                        className="h-9 text-xs sm:text-sm"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : sportCaps.hasLegacyCricketSpecs ? (
          <div className="pt-3 border-t border-border/50 space-y-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              Cricket Specifications
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Batting Style</Label>
                <Input
                  value={form.battingStyle}
                  onChange={e => f("battingStyle", e.target.value)}
                  placeholder="e.g. Right Hand"
                  className="h-9 text-xs sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Bowling Style</Label>
                <Input
                  value={form.bowlingStyle}
                  onChange={e => f("bowlingStyle", e.target.value)}
                  placeholder="e.g. Right Arm Medium"
                  className="h-9 text-xs sm:text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Specialization</Label>
                <Input
                  value={form.specialization}
                  onChange={e => f("specialization", e.target.value)}
                  placeholder="e.g. Top Order Batsman"
                  className="h-9 text-xs sm:text-sm"
                />
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* 3. Uniform & Kit Sizing */}
      {showJersey && (
        <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
            <Shirt className="w-3.5 h-3.5 text-blue-600" />
            <span>Uniform & Kit Sizing</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 items-start">
            {/* Jersey Number */}
            {showJerseyNumber && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Jersey Number {fieldRequirements.jerseyNumber ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
                </Label>
                <Input
                  value={form.jerseyNumber}
                  onChange={e => f("jerseyNumber", e.target.value)}
                  placeholder="e.g. 7 or 18"
                  className="h-9 text-xs sm:text-sm"
                />
              </div>
            )}

            {/* Jersey Size */}
            {showJerseySize && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Jersey Size {fieldRequirements.jerseySize ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
                </Label>
                <JerseySizeSelect
                  value={form.jerseySize}
                  onChange={v => f("jerseySize", v)}
                  hideLabel={true}
                  triggerClassName="h-9 text-xs sm:text-sm"
                />
              </div>
            )}

            {/* Lower Size */}
            {showLowerSize && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">
                  Lower Size {fieldRequirements.lowerSize ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
                </Label>
                <LowerSizeSelect
                  value={form.lowerSize}
                  onChange={v => f("lowerSize", v)}
                  hideLabel={true}
                  triggerClassName="h-9 text-xs sm:text-sm"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Photo, Achievements & Availability */}
      {showPhotoProfileSection && (
        <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-purple-600" />
            <span>Photo & Profile Details</span>
          </div>

          {(showPhoto || showAchievements || showCrichero) && (
            <div className={`grid grid-cols-1 ${showPhoto && (showAchievements || showCrichero) ? "md:grid-cols-2" : ""} gap-4 items-start`}>
              {/* Left: Photo Upload */}
              {showPhoto && (
                <div className="space-y-2 p-3 rounded-lg border border-border/60 bg-muted/20">
                  <Label className="text-xs font-medium flex items-center justify-between">
                    <span>Player Photo {fieldRequirements.photo ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}</span>
                    <span className="text-[10px] text-muted-foreground font-normal">HD LED Display</span>
                  </Label>
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-xl border border-border bg-muted/40 flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
                      {form.photoUrl ? (
                        <img
                          src={form.photoUrl}
                          alt="Preview"
                          className="w-full h-full object-cover"
                          onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                        />
                      ) : (
                        <User className="w-6 h-6 text-muted-foreground/40" />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs gap-1.5 cursor-pointer font-medium"
                          onClick={() => setPhotoEditorOpen(true)}
                        >
                          {form.photoUrl ? <><Pencil className="w-3 h-3" /> Change</> : <><Upload className="w-3 h-3" /> Upload Photo</>}
                        </Button>
                        {form.photoUrl && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                            onClick={() => { f("photoUrl", ""); f("photoPublicId", ""); }}
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">Clear square portrait recommended.</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Right: Bio & Profile Links */}
              {(showAchievements || showCrichero) && (
                <div className="space-y-2.5">
                  {showAchievements && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Achievements {fieldRequirements.achievements ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
                      </Label>
                      <Input
                        value={form.achievements}
                        onChange={e => f("achievements", e.target.value)}
                        placeholder="e.g. Man of the Match, 5-wicket haul"
                        className="h-9 text-xs sm:text-sm"
                      />
                    </div>
                  )}
                  {showCrichero && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Crichero URL {fieldRequirements.cricheroUrl ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
                      </Label>
                      <Input
                        value={form.cricheroUrl}
                        onChange={e => f("cricheroUrl", e.target.value)}
                        placeholder="https://cricheroes.in/player-profile/..."
                        className="h-9 text-xs sm:text-sm"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Match Availability row */}
          {showMatchAvailability && (() => {
            const matchDates: string[] = (tournament?.matchDates || "").split(",").filter(Boolean) as string[];
            if (matchDates.length === 0) {
              return (
                <div className="flex items-center gap-2 pt-2 border-t border-border/40 text-xs text-muted-foreground">
                  <CalendarDays className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Available for all tournament match days.</span>
                </div>
              );
            }
            const selectedDates: string[] = (form.availabilityDates || "").split(",").filter(Boolean) as string[];
            const selectedSet = new Set<string>(selectedDates);
            function toggleAvailDate(iso: string) {
              const next = new Set<string>(selectedSet);
              if (next.has(iso)) next.delete(iso); else next.add(iso);
              const kept: string[] = [];
              next.forEach((v: string) => { if (matchDates.includes(v)) kept.push(v); });
              f("availabilityDates", kept.join(","));
            }
            return (
              <div className="pt-2 border-t border-border/40 space-y-1.5">
                <Label className="text-xs font-medium flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-amber-400" />
                  Match Availability {fieldRequirements.matchAvailability ? <span className="text-destructive">*</span> : <span className="text-muted-foreground font-normal">(Optional)</span>}
                </Label>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {matchDates.map((iso: string) => {
                    const label = new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
                    const checked = selectedSet.has(iso);
                    return (
                      <label
                        key={iso}
                        className={`flex items-center gap-1.5 cursor-pointer text-xs px-2.5 py-1 rounded-md border transition-colors ${checked ? "border-amber-500/60 bg-amber-500/15 text-amber-300 font-medium" : "border-border hover:bg-muted/50 text-muted-foreground"}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAvailDate(iso)}
                          className="accent-amber-400 w-3.5 h-3.5"
                        />
                        {label}
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {showPhoto && (
        <ImageEditorDialog
          open={photoEditorOpen}
          onClose={() => setPhotoEditorOpen(false)}
          initialUrl={form.photoUrl || undefined}
          aspect={PLAYER_PHOTO_ASPECT}
          title="Player Photo"
          exportMaxWidthOrHeight={PLAYER_PHOTO_WIDTH}
          exportMaxSizeMB={PLAYER_PHOTO_EXPORT_MAX_MB}
          exportHint="Higher resolution for sharp LED display — use a clear, well-lit photo."
          onSave={upload => { f("photoUrl", upload.url); f("photoPublicId", upload.publicId); }}
        />
      )}

      {/* 5. Auction Status & Assignment */}
      <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
          <Trophy className="w-3.5 h-3.5 text-amber-500" />
          <span>Auction Status & Assignment</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
          {/* Status & Retained Team */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Auction Status</Label>
            <div className="space-y-2">
              <Select value={form.status} onValueChange={handleStatusChange}>
                <SelectTrigger className="h-9 text-xs sm:text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="available">Available for auction</SelectItem>
                  <SelectItem value="retained">Retained (Pre-sold)</SelectItem>
                </SelectContent>
              </Select>
              {form.status === "retained" && (
                <div className="space-y-2 pt-1">
                  <Select value={form.retainedTeamId} onValueChange={v => f("retainedTeamId", v)}>
                    <SelectTrigger className="h-9 text-xs sm:text-sm"><SelectValue placeholder="Select team..." /></SelectTrigger>
                    <SelectContent>
                      {teams.map(t => (
                        <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div>
                    <Input
                      type="number"
                      value={form.retainedPrice}
                      onChange={e => f("retainedPrice", e.target.value)}
                      placeholder="Retained price (₹)"
                      className="h-9 text-xs sm:text-sm"
                    />
                    <IndianAmountHint value={form.retainedPrice} className="text-[10px]" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Player Tag */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Player Tag (Display Badge)</Label>
            <div className="space-y-2">
              <Select value={form.playerTag || "_none"} onValueChange={v => f("playerTag", v === "_none" ? "" : v)}>
                <SelectTrigger className="h-9 text-xs sm:text-sm"><SelectValue placeholder="No tag" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No tag</SelectItem>
                  {playerTagOptions.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.playerTag && (
                <Select value={form.playerTagTeamId || "_none"} onValueChange={v => f("playerTagTeamId", v === "_none" ? "" : v)}>
                  <SelectTrigger className="h-9 text-xs sm:text-sm"><SelectValue placeholder="Any team" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">Any team</SelectItem>
                    {teams.map(t => (
                      <SelectItem key={t.id} value={String(t.id)}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>
        </div>

        {/* Checkbox Options */}
        <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-border/40">
          <label className="flex items-center gap-2 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={form.isNonPlayingMember}
              onChange={e => f("isNonPlayingMember", e.target.checked)}
              className="w-4 h-4 rounded border-border bg-input accent-primary cursor-pointer"
            />
            <span className="text-foreground font-medium">Non-Playing Member</span>
          </label>
          {!player && tournament?.enableRegistrationPayment && (
            <label className="flex items-center gap-2 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={form.markPaymentCompleted}
                onChange={e => f("markPaymentCompleted", e.target.checked)}
                className="w-4 h-4 rounded border-border bg-input accent-primary cursor-pointer"
              />
              <span className="text-foreground font-medium">Mark Registration Fee as Paid</span>
            </label>
          )}
        </div>

        {/* WhatsApp Notification Consent */}
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1 mt-2">
          <label className="flex items-start gap-2.5 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={form.whatsappConsent}
              onChange={e => f("whatsappConsent", e.target.checked)}
              className="w-4 h-4 rounded border-border bg-input accent-emerald-500 cursor-pointer mt-0.5"
            />
            <div>
              <span className="text-foreground font-semibold flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                WhatsApp Match & Auction Alerts Consent
              </span>
              <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                Player has given consent to receive tournament updates, schedule changes, and auction notifications on WhatsApp.
              </p>
            </div>
          </label>
        </div>
      </div>

      {/* 6. Custom Registration Questions */}
      {customQuestions.length > 0 && (
        <div className="rounded-xl border border-border bg-slate-50/70 p-4 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
              <FileText className="w-3.5 h-3.5 text-slate-700" />
              <span>Additional Registration Questions</span>
            </div>
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              {customQuestions.length} {customQuestions.length === 1 ? "question" : "questions"}
            </Badge>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            {customQuestions.map((q) => {
              const val = customAnswers[q.id];
              return (
                <div key={q.id} className="space-y-1.5">
                  <Label className="text-xs font-medium">
                    {q.label} {q.required && <span className="text-destructive">*</span>}
                  </Label>
                  {q.type === "short_text" ? (
                    <Input
                      type="text"
                      value={typeof val === "string" ? val : ""}
                      onChange={(e) => handleCustomAnswerChange(q.id, e.target.value)}
                      placeholder="Enter answer"
                      className="h-9 text-xs sm:text-sm"
                    />
                  ) : q.type === "number" ? (
                    <Input
                      type="number"
                      value={val !== undefined && val !== null ? val : ""}
                      onChange={(e) =>
                        handleCustomAnswerChange(
                          q.id,
                          e.target.value === "" ? "" : Number(e.target.value),
                        )
                      }
                      placeholder="Enter a number"
                      className="h-9 text-xs sm:text-sm"
                    />
                  ) : q.type === "dropdown" ? (
                    <Select
                      value={typeof val === "string" ? val : ""}
                      onValueChange={(newVal) => handleCustomAnswerChange(q.id, newVal)}
                    >
                      <SelectTrigger className="h-9 text-xs sm:text-sm">
                        <SelectValue placeholder="Select an option" />
                      </SelectTrigger>
                      <SelectContent>
                        {(q.options || []).map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : q.type === "single_choice" ? (
                    <div className="space-y-1.5 pt-0.5">
                      {(q.options || []).map((opt) => (
                        <label
                          key={opt}
                          className="flex items-center gap-2 text-xs cursor-pointer select-none"
                        >
                          <input
                            type="radio"
                            name={`form_custom_q_${q.id}`}
                            checked={val === opt}
                            onChange={() => handleCustomAnswerChange(q.id, opt)}
                            className="w-3.5 h-3.5 text-primary focus:ring-primary"
                          />
                          <span className="text-foreground">{opt}</span>
                        </label>
                      ))}
                    </div>
                  ) : q.type === "multiple_choice" ? (
                    <div className="space-y-1.5 pt-0.5">
                      {(q.options || []).map((opt) => {
                        const arr: string[] = Array.isArray(val) ? val : [];
                        const checked = arr.includes(opt);
                        return (
                          <label
                            key={opt}
                            className="flex items-center gap-2 text-xs cursor-pointer select-none"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...arr, opt]
                                  : arr.filter((x) => x !== opt);
                                handleCustomAnswerChange(q.id, next);
                              }}
                              className="w-3.5 h-3.5 rounded text-primary focus:ring-primary"
                            />
                            <span className="text-foreground">{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <AlertDialog open={releaseRetainedOpen} onOpenChange={setReleaseRetainedOpen}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">Release retained player?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  This player will leave
                  {retainedTeamName ? (
                    <> <span className="text-foreground font-medium">{retainedTeamName}</span></>
                  ) : (
                    " their team"
                  )}
                  , the retained amount will return to that team&apos;s purse, and they can be auctioned again.
                </p>
                <p>You can still save after confirming. This does not undo itself automatically.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel>Keep retained</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                applyStatusChange("available");
                setReleaseRetainedOpen(false);
              }}
            >
              Make available
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {submitError && (
        <div className="flex items-center gap-2 rounded-lg bg-destructive/10 border border-destructive/30 px-3.5 py-2.5 text-xs text-destructive">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Form Action Buttons */}
      <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/50">
        <Button
          type="button"
          variant="outline"
          className="cursor-pointer h-9 px-4 text-xs sm:text-sm font-medium"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold cursor-pointer h-9 px-6 text-xs sm:text-sm min-w-[120px]"
          disabled={createPlayer.isPending || updatePlayer.isPending}
        >
          {createPlayer.isPending || updatePlayer.isPending ? (
            <span className="flex items-center gap-1.5"><Loader2 className="w-4 h-4 animate-spin" /> Saving…</span>
          ) : (
            player ? "Update Player" : "Add Player"
          )}
        </Button>
      </div>
    </form>
  );
}

// ─── Bulk Upload Dialog ────────────────────────────────────────────────────────

function BulkUploadDialog({
  tournamentId,
  sportSlug,
  categories = [],
  teams = [],
  tournament,
  onClose,
}: {
  tournamentId: number;
  sportSlug: string;
  categories?: any[];
  teams?: any[];
  tournament?: any;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const bulkCreate = useBulkCreatePlayers();
  const [activeTab, setActiveTab] = useState<"file" | "paste">("file");
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<SportSpecCatalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [downloadingFormat, setDownloadingFormat] = useState<"xlsx" | "csv" | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedPlayers, setParsedPlayers] = useState<ParsedBulkPlayer[]>([]);
  const [result, setResult] = useState<{ created: number; failed: number; errors: string[] } | null>(null);
  const [confirmConsent, setConfirmConsent] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSportSpecCatalog(sportSlug)
      .then((c) => { if (!cancelled) setCatalog(c); })
      .catch((err) => {
        if (!cancelled) setCatalogError(err instanceof Error ? err.message : String(err));
      });
    return () => { cancelled = true; };
  }, [sportSlug]);

  const templateHeaders = buildCsvTemplateHeaders(catalog);

  async function handleDownloadTemplate(format: "xlsx" | "csv") {
    setDownloadingFormat(format);
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/players/template?format=${format}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Server template failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (tournament?.name || "Tournament").replace(/[^a-zA-Z0-9_-]/g, "_");
      a.download =
        format === "xlsx"
          ? `BidWar_${safeName}_Players_Template.xlsx`
          : `BidWar_${safeName}_Players_Template.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Fallback to client-side CSV download if server endpoint unavailable
      const content = `${templateHeaders}\n${buildCsvTemplateExampleRow(catalog)}`;
      const blob = new Blob([content], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `players_template_${sportSlug}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingFormat(null);
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setIsParsing(true);
    setParseError(null);
    try {
      const players = await parsePlayerFile(file, {
        catalog,
        categories,
        teams,
        defaultMinBid: tournament?.minBid ?? 100000,
      });
      setParsedPlayers(players);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Failed to parse file.");
      setParsedPlayers([]);
    } finally {
      setIsParsing(false);
    }
  }

  function handleCsvTextChange(val: string) {
    setCsv(val);
    setParseError(null);
    if (!val.trim()) {
      if (!fileName) setParsedPlayers([]);
      return;
    }
    try {
      const players = parsePlayerCsv(val, catalog, {
        categories,
        teams,
        defaultMinBid: tournament?.minBid ?? 100000,
      });
      setParsedPlayers(players);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Failed to parse CSV text.");
    }
  }

  function handleClearFile() {
    setFileName(null);
    setParsedPlayers([]);
    setParseError(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  const validPlayers = parsedPlayers.filter((p) => !p.validationErrors?.length);
  const errorPlayers = parsedPlayers.filter((p) => p.validationErrors?.length);
  const warningCount = parsedPlayers.filter((p) => p.validationWarnings?.length).length;

  async function handleUpload() {
    if (!validPlayers.length) return;
    const players = validPlayers.map(({ playerTag, ...p }) => ({
      ...p,
      playerTag:
        playerTag &&
        ["captain", "vice_captain", "owner", "co_owner", "booster", "icon", "star_player"].includes(
          playerTag,
        )
          ? (playerTag as
              | "captain"
              | "vice_captain"
              | "owner"
              | "co_owner"
              | "booster"
              | "icon"
              | "star_player")
          : undefined,
      whatsappConsent: confirmConsent,
    }));
    const res = await bulkCreate.mutateAsync({ tournamentId, data: { players } });
    setResult({ created: res.created, failed: res.failed, errors: res.errors ?? [] });
    qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
  }

  return (
    <div className="space-y-5">
      {/* Header & Download Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 rounded-xl border border-border bg-card/60">
        <div>
          <p className="text-sm font-medium text-foreground">
            Bulk Player Upload for <span className="text-primary capitalize">{sportSlug}</span>
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Download our formatted Excel template with built-in dropdowns for categories, roles, and apparel sizes.
          </p>
          {catalogError && (
            <p className="text-xs text-amber-500 mt-1">Spec catalog unavailable — using legacy columns as fallback.</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="default"
            size="sm"
            className="gap-1.5 h-8 text-xs font-semibold shadow-sm"
            disabled={downloadingFormat !== null}
            onClick={() => void handleDownloadTemplate("xlsx")}
          >
            {downloadingFormat === "xlsx" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Excel Template (.xlsx)
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-8 text-xs"
            disabled={downloadingFormat !== null}
            onClick={() => void handleDownloadTemplate("csv")}
          >
            {downloadingFormat === "csv" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-muted-foreground" />
            )}
            CSV
          </Button>
        </div>
      </div>

      {!result && (
        <>
          {/* Mode Switcher Tabs */}
          <div className="flex items-center gap-2 border-b border-border pb-2">
            <button
              type="button"
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${
                activeTab === "file"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-card"
              }`}
              onClick={() => setActiveTab("file")}
            >
              <Upload className="w-3.5 h-3.5" /> Upload File (.xlsx / .csv)
            </button>
            <button
              type="button"
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${
                activeTab === "paste"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-card"
              }`}
              onClick={() => setActiveTab("paste")}
            >
              <FileText className="w-3.5 h-3.5" /> Paste CSV / Text
            </button>
          </div>

          {/* Tab 1: Upload File */}
          {activeTab === "file" && (
            <div>
              {!fileName ? (
                <div
                  className="border-2 border-dashed border-border rounded-xl p-7 text-center cursor-pointer hover:border-primary/60 hover:bg-card/40 transition-all"
                  onClick={() => fileRef.current?.click()}
                >
                  <FileSpreadsheet className="w-9 h-9 text-primary/70 mx-auto mb-2.5" />
                  <p className="font-semibold text-sm text-foreground">Click to upload or drag & drop</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Excel (.xlsx, .xls) or Comma-Separated Values (.csv)
                  </p>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => void handleFile(e)}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between p-3.5 rounded-xl border border-primary/30 bg-primary/5">
                  <div className="flex items-center gap-3">
                    <FileSpreadsheet className="w-5 h-5 text-primary" />
                    <div>
                      <p className="text-xs font-semibold text-foreground">{fileName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {parsedPlayers.length} row(s) read from spreadsheet
                      </p>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground" onClick={handleClearFile}>
                    <X className="w-3.5 h-3.5 mr-1" /> Change file
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Paste CSV */}
          {activeTab === "paste" && (
            <textarea
              className="w-full h-32 bg-card border border-border rounded-lg p-3 text-xs font-mono text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder={`Paste CSV data here:\nname,mobileNumber,category,role,basePrice,gender,jerseyNumber,jerseySize,lowerSize,team,status...\nRohit Sharma,9876543210,Diamond,Batsman,1000000,Male,45,L,34,RCB,Available`}
              value={csv}
              onChange={(e) => handleCsvTextChange(e.target.value)}
            />
          )}

          {/* Parsing Spinner */}
          {isParsing && (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              Parsing spreadsheet rows and validating data...
            </div>
          )}

          {/* Parse Error */}
          {parseError && (
            <div className="p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {parseError}
            </div>
          )}

          {/* Validation & Preview Section */}
          {parsedPlayers.length > 0 && (
            <div className="space-y-3">
              {/* Stats Bar */}
              <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                <span className="font-medium text-foreground">
                  File Preview ({parsedPlayers.length} player{parsedPlayers.length !== 1 ? "s" : ""})
                </span>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium">
                    ✓ {validPlayers.length} Ready
                  </span>
                  {warningCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-medium">
                      ⚠️ {warningCount} with notices
                    </span>
                  )}
                  {errorPlayers.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-destructive/15 text-destructive font-medium">
                      ✕ {errorPlayers.length} Error{errorPlayers.length !== 1 ? "s" : ""} (will be skipped)
                    </span>
                  )}
                </div>
              </div>

              {/* Table */}
              <div className="max-h-60 overflow-y-auto border border-border rounded-lg text-xs">
                <table className="w-full border-collapse">
                  <thead className="bg-muted/70 sticky top-0 text-muted-foreground border-b border-border text-[11px]">
                    <tr>
                      <th className="py-2 px-2.5 text-left font-medium w-8">#</th>
                      <th className="py-2 px-2.5 text-left font-medium">Player</th>
                      <th className="py-2 px-2.5 text-left font-medium">Mobile</th>
                      <th className="py-2 px-2.5 text-left font-medium">Category</th>
                      <th className="py-2 px-2.5 text-left font-medium">Role</th>
                      <th className="py-2 px-2.5 text-left font-medium">Base Price</th>
                      <th className="py-2 px-2.5 text-left font-medium">Team & Status</th>
                      <th className="py-2 px-2.5 text-left font-medium">Kit Size</th>
                      <th className="py-2 px-2.5 text-center font-medium w-16">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {parsedPlayers.map((p, idx) => {
                      const hasErr = Boolean(p.validationErrors?.length);
                      const hasWarn = Boolean(p.validationWarnings?.length);
                      return (
                        <tr
                          key={idx}
                          className={`hover:bg-card/60 transition-colors ${
                            hasErr ? "bg-destructive/5" : hasWarn ? "bg-amber-500/5" : ""
                          }`}
                        >
                          <td className="py-1.5 px-2.5 text-muted-foreground font-mono text-[10px]">
                            {p.rowNumber ?? idx + 1}
                          </td>
                          <td className="py-1.5 px-2.5 font-medium text-foreground">
                            <div>{p.name}</div>
                            {p.city && <span className="text-[10px] text-muted-foreground">{p.city}</span>}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-[11px]">
                            {p.mobileNumber ? (
                              <span className={hasErr ? "text-destructive font-semibold" : "text-foreground"}>
                                {p.mobileNumber}
                              </span>
                            ) : (
                              <span className="text-destructive font-semibold">Missing</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5">
                            {p.categoryName ? (
                              <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium text-[11px]">
                                {p.categoryName}
                              </span>
                            ) : p.categoryId ? (
                              <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[11px]">
                                Cat #{p.categoryId}
                              </span>
                            ) : (
                              <span className="text-muted-foreground italic text-[11px]">Unassigned</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-muted-foreground text-[11px]">
                            {p.role || "—"}
                          </td>
                          <td className="py-1.5 px-2.5 font-mono text-[11px]">
                            {p.basePrice?.toLocaleString("en-IN")}
                          </td>
                          <td className="py-1.5 px-2.5 text-[11px]">
                            {p.teamName ? (
                              <span className="font-medium text-foreground">
                                {p.teamName}{" "}
                                <span className="text-[10px] text-emerald-500 uppercase">({p.status})</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground capitalize">{p.status || "Available"}</span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-muted-foreground text-[11px]">
                            {p.jerseySize || p.lowerSize ? (
                              <span>
                                {p.jerseySize ?? "—"} / {p.lowerSize ?? "—"}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-center">
                            {hasErr ? (
                              <span title={p.validationErrors?.join("; ")} className="inline-block cursor-help">
                                <XCircle className="w-4 h-4 text-destructive mx-auto" />
                              </span>
                            ) : hasWarn ? (
                              <span title={p.validationWarnings?.join("; ")} className="inline-block cursor-help">
                                <AlertTriangle className="w-4 h-4 text-amber-500 mx-auto" />
                              </span>
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto" />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Error messages box if any */}
              {errorPlayers.length > 0 && (
                <div className="p-2.5 rounded-lg border border-destructive/30 bg-destructive/5 text-[11px] text-destructive space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {errorPlayers.length} row(s) cannot be uploaded due to validation errors:
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 max-h-24 overflow-y-auto pl-1">
                    {errorPlayers.map((p, i) => (
                      <li key={i}>
                        Row {p.rowNumber ?? i + 1} ({p.name}): {p.validationErrors?.join(", ")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* WhatsApp Consent Box */}
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={confirmConsent}
                onChange={(e) => setConfirmConsent(e.target.checked)}
                className="w-4 h-4 rounded border-border bg-input accent-emerald-500 cursor-pointer mt-0.5"
              />
              <div>
                <span className="text-foreground font-semibold flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                  Confirm WhatsApp Consent for Uploaded Players
                </span>
                <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                  I confirm that all players in this list have consented to receive tournament notifications and auction alerts on WhatsApp.
                </p>
              </div>
            </label>
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <Button
              className="flex-1 font-semibold"
              disabled={validPlayers.length === 0 || bulkCreate.isPending}
              onClick={() => void handleUpload()}
            >
              <Upload className="w-4 h-4 mr-2" />
              {bulkCreate.isPending
                ? "Uploading players..."
                : validPlayers.length > 0
                ? `Upload ${validPlayers.length} Player${validPlayers.length !== 1 ? "s" : ""}`
                : "Upload Players"}
            </Button>
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </>
      )}

      {/* Result View */}
      {result && (
        <div className="space-y-4">
          <div
            className={`p-4 rounded-xl border ${
              result.failed === 0
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100"
                : "border-amber-500/40 bg-amber-500/10"
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <p className="font-bold text-base">{result.created} player(s) uploaded successfully</p>
            </div>
            {result.failed > 0 && (
              <p className="text-xs text-destructive mt-1 font-medium">{result.failed} failed to insert</p>
            )}
            {result.errors.length > 0 && (
              <ul className="text-xs text-muted-foreground mt-2 space-y-1 max-h-36 overflow-y-auto">
                {result.errors.map((e, i) => (
                  <li key={i}>· {e}</li>
                ))}
              </ul>
            )}
          </div>
          <Button className="w-full" onClick={onClose}>
            Done
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Status badge colours ──────────────────────────────────────────────────────

const statusColors: Record<string, string> = {
  available: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  sold: "bg-green-500/15 text-green-300 border-green-500/30",
  unsold: "bg-red-500/15 text-red-300 border-red-500/30",
  retained: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  withdrawn: "bg-amber-500/15 text-amber-300 border-amber-500/30",
};

const statusLabels: Record<string, string> = {
  available: "Available",
  sold: "Sold",
  retained: "Retained",
  unsold: "Unsold",
  withdrawn: "Withdrawn",
};

const statusBadgeConfig: Record<string, { label: string; bg: string; text: string; border: string; dot: string }> = {
  available: {
    label: "Available",
    bg: "bg-blue-500/10",
    text: "text-blue-300",
    border: "border-blue-500/25",
    dot: "bg-blue-400",
  },
  sold: {
    label: "Sold",
    bg: "bg-emerald-500/10",
    text: "text-emerald-300",
    border: "border-emerald-500/25",
    dot: "bg-emerald-400",
  },
  unsold: {
    label: "Unsold",
    bg: "bg-rose-500/10",
    text: "text-rose-300",
    border: "border-rose-500/25",
    dot: "bg-rose-400",
  },
  retained: {
    label: "Retained",
    bg: "bg-purple-500/10",
    text: "text-purple-300",
    border: "border-purple-500/25",
    dot: "bg-purple-400",
  },
  withdrawn: {
    label: "Withdrawn",
    bg: "bg-amber-500/10",
    text: "text-amber-300",
    border: "border-amber-500/25",
    dot: "bg-amber-400",
  },
};

function StatusBadge({ status, className }: { status: string; className?: string }) {
  const cfg = statusBadgeConfig[status] || {
    label: status,
    bg: "bg-muted/30",
    text: "text-muted-foreground",
    border: "border-border/40",
    dot: "bg-muted-foreground",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 tracking-wide",
        cfg.bg,
        cfg.text,
        className,
      )}
    >
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", cfg.dot)} aria-hidden />
      <span>{cfg.label}</span>
    </span>
  );
}

function formatPlayerBaseValue(
  player: { basePrice?: number | null },
  unit: AuctionUnit = "points",
): { text: string; className: string } {
  if (player.basePrice != null && player.basePrice > 0) {
    return { text: formatIndianRupee(player.basePrice, unit), className: "text-foreground font-mono font-medium" };
  }
  return { text: "", className: "" };
}

function formatSoldAtAmount(
  player: {
    status?: string | null;
    soldPrice?: number | null;
    retainedPrice?: number | null;
  },
  unit: AuctionUnit = "points",
): { text: string; className: string } {
  if (player.status === "sold" && player.soldPrice) {
    return { text: formatIndianRupee(player.soldPrice, unit), className: "text-emerald-300 font-mono font-semibold" };
  }
  if (player.status === "retained" && player.retainedPrice) {
    return { text: formatIndianRupee(player.retainedPrice, unit), className: "text-purple-300 font-mono font-semibold" };
  }
  return { text: "", className: "" };
}

function playerBaseValueForSort(player: { basePrice?: number | null }) {
  return player.basePrice ?? 0;
}

function playerSoldAtForSort(player: {
  status?: string | null;
  soldPrice?: number | null;
  retainedPrice?: number | null;
}) {
  if (player.status === "sold") return player.soldPrice ?? 0;
  if (player.status === "retained") return player.retainedPrice ?? 0;
  return 0;
}

function playerMatchesSearch(
  player: { id: number; serialNo?: number; name: string; mobileNumber?: string | null },
  rawQuery: string,
): boolean {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  // Numeric: exact tournament serial first; partial mobile only for 4+ digits (avoids "3" matching names/mobiles loosely)
  if (/^\d+$/.test(query)) {
    const serial = player.serialNo ?? player.id;
    if (String(serial) === query) return true;
    if (query.length >= 4 && (player.mobileNumber || "").includes(query)) return true;
    return false;
  }

  if (player.name.toLowerCase().includes(query)) return true;
  if ((player.mobileNumber || "").includes(query)) return true;
  return false;
}

type PlayerSortKey = "id" | "name" | "status" | "category" | "baseValue" | "amount" | "team" | "payment";
type SortDir = "asc" | "desc";

type PlayersFilterPersist = {
  tab: string;
  search: string;
  categoryIds: number[];
  teamIds: number[];
  tagFilters: string[];
  genderFilters: string[];
  sortKey: PlayerSortKey;
  sortDir: SortDir;
};

const FILTER_STORAGE_VERSION = "v4";
const VALID_GENDER_FILTER_KEYS = new Set(["M", "F", "_unset"]);
function filterStorageKey(tournamentId: number) {
  return `players-filters:${FILTER_STORAGE_VERSION}:${tournamentId}`;
}

function loadPersistedFilters(tournamentId: number): PlayersFilterPersist | null {
  try {
    const raw = sessionStorage.getItem(filterStorageKey(tournamentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlayersFilterPersist;
    return {
      ...parsed,
      genderFilters: (parsed.genderFilters ?? []).filter((g) => VALID_GENDER_FILTER_KEYS.has(g)),
    };
  } catch {
    return null;
  }
}

function savePersistedFilters(tournamentId: number, state: PlayersFilterPersist) {
  try {
    sessionStorage.setItem(filterStorageKey(tournamentId), JSON.stringify(state));
  } catch {
    // quota / private browsing
  }
}

const STATUS_SORT_ORDER: Record<string, number> = {
  available: 0,
  retained: 1,
  sold: 2,
  unsold: 3,
};

function playersHaveSerialGaps(players: { serialNo?: number | null }[]): boolean {
  const n = players.length;
  if (n <= 1) return false;
  const serials = players
    .map((p) => p.serialNo)
    .filter((s): s is number => typeof s === "number" && s > 0)
    .sort((a, b) => a - b);
  if (serials.length !== n) return true;
  for (let i = 0; i < n; i++) {
    if (serials[i] !== i + 1) return true;
  }
  return false;
}

function sortPlayers(
  list: any[],
  sortKey: PlayerSortKey,
  sortDir: SortDir,
  catMap: Record<number, { name: string }>,
  teamMap: Record<number, { name: string }>,
) {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    let cmp = 0;
    switch (sortKey) {
      case "id":
        cmp = (a.serialNo ?? a.id) - (b.serialNo ?? b.id);
        break;
      case "name":
        cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        break;
      case "status":
        cmp = (STATUS_SORT_ORDER[a.status] ?? 99) - (STATUS_SORT_ORDER[b.status] ?? 99);
        break;
      case "category": {
        const ca = a.categoryId ? (catMap[a.categoryId]?.name ?? "") : "";
        const cb = b.categoryId ? (catMap[b.categoryId]?.name ?? "") : "";
        cmp = ca.localeCompare(cb, undefined, { sensitivity: "base" });
        break;
      }
      case "baseValue":
        cmp = playerBaseValueForSort(a) - playerBaseValueForSort(b);
        break;
      case "amount":
        cmp = playerSoldAtForSort(a) - playerSoldAtForSort(b);
        break;
      case "payment": {
        const pa = a.registrationPaymentStatus || "";
        const pb = b.registrationPaymentStatus || "";
        cmp = pa.localeCompare(pb, undefined, { sensitivity: "base" });
        break;
      }
      case "team": {
        const ta = (a.status === "sold" || a.status === "retained") && a.teamId ? (teamMap[a.teamId]?.name ?? "") : "";
        const tb = (b.status === "sold" || b.status === "retained") && b.teamId ? (teamMap[b.teamId]?.name ?? "") : "";
        cmp = ta.localeCompare(tb, undefined, { sensitivity: "base" });
        if (cmp === 0) {
          cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        }
        break;
      }
    }
    if (cmp !== 0) return cmp * dir;
    return (a.serialNo ?? a.id) - (b.serialNo ?? b.id);
  });
}

function toggleSetItem<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

function playerPassesAdvancedFilters(
  player: any,
  opts: {
    categoryIds: Set<number>;
    teamIds: Set<number>;
    tagFilters: Set<string>;
    genderFilters: Set<string>;
    teamFilterActive: boolean;
    catMap: Record<number, { name: string }>;
  },
) {
  if (opts.categoryIds.size > 0 && (!player.categoryId || !opts.categoryIds.has(player.categoryId))) {
    return false;
  }
  if (
    opts.teamFilterActive &&
    opts.teamIds.size > 0 &&
    ((player.status !== "sold" && player.status !== "retained") || !player.teamId || !opts.teamIds.has(player.teamId))
  ) {
    return false;
  }
  if (opts.tagFilters.size > 0 && (!player.playerTag || !opts.tagFilters.has(player.playerTag))) {
    return false;
  }
  if (opts.genderFilters.size > 0) {
    const categoryName = player.categoryId ? opts.catMap[player.categoryId]?.name : null;
    const genderKey = resolvePlayerGenderFilterKey(player.gender, categoryName);
    if (!opts.genderFilters.has(genderKey)) return false;
  }
  return true;
}

function MultiFilterPopover({
  label,
  options,
  selected,
  onToggle,
  onClear,
  disabled,
}: {
  label: string;
  options: { value: string | number; label: string; color?: string | null }[];
  selected: Set<string | number>;
  onToggle: (value: string | number) => void;
  onClear: () => void;
  disabled?: boolean;
}) {
  const activeCount = selected.size;
  const selectedLabels = options.filter((opt) => selected.has(opt.value)).map((opt) => opt.label);
  const isActive = activeCount > 0;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant={isActive ? "secondary" : "outline"}
          size="sm"
          className={cn(
            "h-7 gap-1 px-2 text-[11px] max-w-[200px] border-0 bg-transparent shadow-none hover:bg-white/[0.05]",
            isActive && "bg-primary/12 text-primary font-semibold",
          )}
          disabled={disabled}
          title={isActive ? `${label}: ${selectedLabels.join(", ")}` : label}
        >
          <Filter className={cn("w-3.5 h-3.5 shrink-0", isActive && "text-primary")} />
          {isActive ? (
            <span className="truncate">
              <span className="font-semibold">{label}:</span>{" "}
              {selectedLabels.join(", ")}
            </span>
          ) : (
            label
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-2" align="start">
        <div className="flex items-center justify-between px-2 py-1.5 mb-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
          {activeCount > 0 && (
            <button type="button" className="text-[10px] text-primary hover:underline" onClick={onClear}>
              Clear
            </button>
          )}
        </div>
        <div className="max-h-52 overflow-y-auto space-y-0.5">
          {options.length === 0 ? (
            <p className="text-xs text-muted-foreground px-2 py-3">No options</p>
          ) : (
            options.map(opt => (
              <label
                key={String(opt.value)}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-accent cursor-pointer text-sm"
              >
                <Checkbox
                  checked={selected.has(opt.value)}
                  onCheckedChange={() => onToggle(opt.value)}
                />
                {opt.color && (
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                )}
                <span className="truncate">{opt.label}</span>
              </label>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

type StatusFilterValue = "all" | "available" | "sold" | "retained" | "unsold" | "withdrawn";

const STATUS_FILTER_TABS: {
  value: StatusFilterValue;
  label: string;
  dotClass?: string;
}[] = [
  { value: "all", label: "All" },
  { value: "available", label: "Available", dotClass: "bg-[var(--ops-available)]" },
  { value: "retained", label: "Retained", dotClass: "bg-[var(--ops-retained)]" },
  { value: "sold", label: "Sold", dotClass: "bg-[var(--ops-sold)]" },
  { value: "unsold", label: "Unsold", dotClass: "bg-[var(--ops-unsold)]" },
  { value: "withdrawn", label: "Withdrawn", dotClass: "bg-[var(--ops-withdrawn)]" },
];

function CombinedPlayersFiltersPopover({
  teamOptions,
  teamIds,
  setTeamIds,
  teamFilterEnabled,
  tagOptions,
  tagFilters,
  setTagFilters,
  genderOptions,
  genderFilters,
  setGenderFilters,
  hasCategories,
  categoryOptions,
  categoryIds,
  setCategoryIds,
  onClearAll,
  activeCount,
  triggerClassName,
}: {
  teamOptions: { value: string | number; label: string; color?: string | null }[];
  teamIds: Set<number>;
  setTeamIds: Dispatch<SetStateAction<Set<number>>>;
  teamFilterEnabled: boolean;
  tagOptions: { value: string | number; label: string }[];
  tagFilters: Set<string>;
  setTagFilters: Dispatch<SetStateAction<Set<string>>>;
  genderOptions: { value: string | number; label: string }[];
  genderFilters: Set<string>;
  setGenderFilters: Dispatch<SetStateAction<Set<string>>>;
  hasCategories: boolean;
  categoryOptions: { value: string | number; label: string }[];
  categoryIds: Set<number>;
  setCategoryIds: Dispatch<SetStateAction<Set<number>>>;
  onClearAll: () => void;
  activeCount: number;
  triggerClassName?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(
            "h-10 w-auto gap-1.5 text-xs shrink-0 org-data-toolbar__filter-btn",
            activeCount > 0 && "border-primary/50 bg-primary/10 text-primary",
            triggerClassName,
          )}
        >
          <Filter className="w-3.5 h-3.5" />
          Filters
          {activeCount > 0 ? (
            <span className="font-mono text-[10px] px-1 rounded bg-primary/20">{activeCount}</span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="end">
        <div className="flex items-center justify-between px-3 py-2 border-b border-border/40">
          <span className="text-xs font-semibold">Filter players</span>
          {activeCount > 0 ? (
            <button type="button" className="text-[11px] text-primary hover:underline" onClick={onClearAll}>
              Clear all
            </button>
          ) : null}
        </div>
        <div className="max-h-[min(60vh,320px)] overflow-y-auto p-2 space-y-3">
          <FilterCheckboxSection
            title="Team"
            options={teamOptions}
            selected={teamIds}
            onToggle={(v) => setTeamIds((prev) => toggleSetItem(prev, v as number))}
            disabled={!teamFilterEnabled}
          />
          <FilterCheckboxSection
            title="Tag"
            options={tagOptions}
            selected={tagFilters}
            onToggle={(v) => setTagFilters((prev) => toggleSetItem(prev, v as string))}
          />
          <FilterCheckboxSection
            title="Gender"
            options={genderOptions}
            selected={genderFilters}
            onToggle={(v) => setGenderFilters((prev) => toggleSetItem(prev, v as string))}
          />
          {hasCategories ? (
            <FilterCheckboxSection
              title="Category"
              options={categoryOptions}
              selected={categoryIds}
              onToggle={(v) => setCategoryIds((prev) => toggleSetItem(prev, v as number))}
            />
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FilterCheckboxSection({
  title,
  options,
  selected,
  onToggle,
  disabled,
}: {
  title: string;
  options: { value: string | number; label: string; color?: string | null }[];
  selected: Set<string | number>;
  onToggle: (value: string | number) => void;
  disabled?: boolean;
}) {
  if (disabled) {
    return (
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 px-1 mb-1">{title}</p>
        <p className="text-[11px] text-muted-foreground px-1">Add teams to filter by team.</p>
      </div>
    );
  }
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60 px-1 mb-1">{title}</p>
      <div className="space-y-0.5">
        {options.length === 0 ? (
          <p className="text-[11px] text-muted-foreground px-1 py-1">No options</p>
        ) : (
          options.map((opt) => (
            <label
              key={String(opt.value)}
              className="flex items-center gap-2 px-1 py-1 rounded hover:bg-accent/50 cursor-pointer text-xs"
            >
              <Checkbox checked={selected.has(opt.value)} onCheckedChange={() => onToggle(opt.value)} />
              {opt.color ? <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: opt.color }} /> : null}
              <span className="truncate">{opt.label}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}

function StatusInventoryTab({
  label,
  count,
  active,
  dotClass,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  dotClass?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "ops-status-tab inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium transition-colors shrink-0 cursor-pointer",
        active ? "ops-status-tab--active" : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]",
      )}
    >
      {dotClass && (
        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotClass)} aria-hidden />
      )}
      <span>{label}</span>
      <span
        className={cn(
          "font-mono text-[10px] tabular-nums leading-none opacity-80",
          active ? "text-foreground font-semibold" : "text-muted-foreground/70",
        )}
      >
        {count}
      </span>
    </button>
  );
}

function SortableTableHead({
  label,
  sortKey,
  activeKey,
  sortDir,
  onSort,
  className,
  title,
}: {
  label: string;
  sortKey: PlayerSortKey;
  activeKey: PlayerSortKey;
  sortDir: SortDir;
  onSort: (key: PlayerSortKey) => void;
  className?: string;
  title?: string;
}) {
  const active = activeKey === sortKey;
  const isRight = className?.includes("text-right");
  const isCenter = className?.includes("text-center");
  return (
    <TableHead className={className}>
      <button
        type="button"
        title={title}
        className={cn(
          "inline-flex items-center gap-1 font-semibold hover:text-foreground transition-colors cursor-pointer",
          isRight && "w-full justify-end",
          isCenter && "w-full justify-center",
        )}
        onClick={() => onSort(sortKey)}
      >
        <span>{label}</span>
        {active ? (
          sortDir === "asc" ? (
            <ArrowUp className="w-3.5 h-3.5 text-primary" />
          ) : (
            <ArrowDown className="w-3.5 h-3.5 text-primary" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 opacity-35" />
        )}
      </button>
    </TableHead>
  );
}

const statusBorderAccent: Record<string, string> = {
  available: "border-l-blue-500/60",
  sold: "border-l-emerald-500/60",
  unsold: "border-l-rose-500/60",
  retained: "border-l-purple-500/60",
  withdrawn: "border-l-amber-500/60",
};

type PlayerRowActionTarget = { id: number; name: string; status: string };

function PlayerRowActionsMenu({
  player,
  onEdit,
  onWithdraw,
  onReinstate,
  onDelete,
  triggerClassName,
}: {
  player: PlayerRowActionTarget;
  onEdit: () => void;
  onWithdraw: () => void;
  onReinstate: () => void;
  onDelete: () => void;
  triggerClassName?: string;
  labeled?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "h-7 w-7 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer",
            triggerClassName,
          )}
          title="Player actions"
          aria-label={`Actions for ${player.name}`}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="w-4 h-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40 z-50" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={onEdit} className="cursor-pointer text-xs">
          <Pencil className="w-3.5 h-3.5 mr-2 text-slate-500" /> Edit player
        </DropdownMenuItem>
        {player.status === "withdrawn" ? (
          <DropdownMenuItem onClick={onReinstate} className="cursor-pointer text-xs text-emerald-600 focus:text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5 mr-2 text-emerald-600" /> Reinstate
          </DropdownMenuItem>
        ) : player.status !== "sold" && player.status !== "retained" ? (
          <DropdownMenuItem className="cursor-pointer text-xs text-amber-700 focus:text-amber-800" onClick={onWithdraw}>
            <CalendarX className="w-3.5 h-3.5 mr-2" /> Withdraw
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem className="cursor-pointer text-xs text-rose-600 focus:text-rose-700 focus:bg-rose-50" onClick={onDelete}>
          <Trash2 className="w-3.5 h-3.5 mr-2" /> Delete player
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PlayerPhoto({
  photoUrl,
  name,
  gender,
  size = "sm",
  onClick,
}: {
  photoUrl?: string | null;
  name: string;
  gender?: string | null;
  size?: "sm" | "md" | "lg";
  onClick?: () => void;
}) {
  const dim = size === "lg" ? "w-12 h-12" : size === "md" ? "w-10 h-10" : "w-8 h-8";
  const iconDim = size === "lg" ? "w-5 h-5" : size === "md" ? "w-4 h-4" : "w-3.5 h-3.5";
  const portraitGender = mapStoredGenderToPortrait(gender);

  const inner = (
    <div
      className={cn(
        dim,
        "rounded-full bg-slate-100 dark:bg-muted/30 border border-slate-200 dark:border-border/40 flex items-center justify-center overflow-hidden shrink-0 transition-transform duration-150",
        photoUrl && onClick && "hover:scale-105 hover:ring-2 hover:ring-amber-500/70 cursor-pointer shadow-2xs",
      )}
    >
      {photoUrl ? (
        <img
          src={cldUrl(photoUrl, "thumbnail")}
          alt={name}
          className="w-full h-full object-cover"
          loading="lazy"
          decoding="async"
        />
      ) : portraitGender === "female" ? (
        <UserRound className={`${iconDim} text-slate-400 dark:text-muted-foreground/40`} aria-hidden />
      ) : (
        <User className={`${iconDim} text-slate-400 dark:text-muted-foreground/40`} aria-hidden />
      )}
    </div>
  );

  if (photoUrl && onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title={`Click to preview photo of ${name}`}
        aria-label={`Preview photograph of ${name}`}
        className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer inline-flex shrink-0"
      >
        {inner}
      </button>
    );
  }

  return inner;
}

function CopyTextButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  async function handleCopy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-6 px-1.5 gap-1 text-[11px] text-slate-600 hover:text-slate-900 border-slate-200 cursor-pointer"
      onClick={() => void handleCopy()}
      title="Copy to clipboard"
    >
      {copied ? <Check className="w-2.5 h-2.5 text-emerald-600" /> : <Copy className="w-2.5 h-2.5" />}
      {copied ? "Copied" : (label ?? "Copy")}
    </Button>
  );
}

function formatMatchAvailability(datesStr: string | null | undefined): string | null {
  if (!datesStr) return null;
  const raw = datesStr.trim();
  if (!raw || /^(none|null|n\/a|nil|-)$/i.test(raw)) return null;

  if (raw.includes(",") || /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const parsed = parts.map((d) => {
      const match = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (match) {
        const [, year, month, day] = match;
        const mIdx = parseInt(month, 10) - 1;
        return `${parseInt(day, 10)} ${monthNames[mIdx] || month} ${year}`;
      }
      return d;
    });
    return parsed.join(", ");
  }

  return raw;
}

function PlayerDetailPanel({
  player,
  cat,
  team,
  tagTeam,
  roleSpecGroups,
  tournamentId,
  tournament,
  categories,
  onEdit,
  onDelete,
  onWithdraw,
  onReinstate,
  auctionUnit = "points",
  onPreviewImage,
}: {
  player: any;
  cat: { name: string; colorCode?: string | null } | null;
  team: { name: string; color?: string | null } | null;
  tagTeam: { name: string; color?: string | null } | null;
  roleSpecGroups: { groupName: string }[];
  tournamentId: number;
  tournament?: { enableRegistrationPayment?: boolean; registrationFee?: number | null; sport?: string | null; registrationFields?: any };
  categories?: PlayerCategoryOption[];
  onEdit: () => void;
  onDelete: () => void;
  onWithdraw: () => void;
  onReinstate: () => void;
  auctionUnit?: AuctionUnit;
  onPreviewImage?: (url: string, title?: string, subtitle?: string) => void;
}) {
  const { data: auctionHistory, isLoading: isHistoryLoading } = usePlayerAuctionHistory({
    tournamentId,
    playerId: player?.id,
    mobile: player?.mobileNumber,
    globalPlayerId: player?.globalPlayerId,
  });

  const tagTheme = getTagTheme(player.playerTag);
  const sportCaps = getSportCapabilities(tournament?.sport);
  const customQuestions = (tournament as any)?.registrationFields?.customQuestions as RegistrationCustomQuestion[] | undefined;
  const customAnswers = (player.customAnswers || {}) as Record<string, unknown>;
  const customAnswersList = useMemo(() => {
    const result: { label: string; value: string }[] = [];
    if (!customAnswers || typeof customAnswers !== "object") return result;

    if (Array.isArray(customQuestions) && customQuestions.length > 0) {
      for (const q of customQuestions) {
        if (customAnswers[q.id] !== undefined && customAnswers[q.id] !== null && customAnswers[q.id] !== "") {
          const raw = customAnswers[q.id];
          const valStr = Array.isArray(raw) ? raw.join(", ") : String(raw);
          result.push({ label: q.label, value: valStr });
        }
      }
    } else {
      for (const [k, v] of Object.entries(customAnswers)) {
        if (v !== undefined && v !== null && v !== "") {
          const valStr = Array.isArray(v) ? v.join(", ") : String(v);
          result.push({ label: k, value: valStr });
        }
      }
    }
    return result;
  }, [customQuestions, customAnswers]);

  const cleanAchievements = useMemo(() => {
    if (!player.achievements) return null;
    const trimmed = String(player.achievements).trim();
    if (!trimmed || /^(none|null|n\/a|nil|no|na|-)$/i.test(trimmed)) return null;
    return trimmed;
  }, [player.achievements]);

  const formattedAvailability = useMemo(() => {
    return formatMatchAvailability(player.availabilityDates);
  }, [player.availabilityDates]);

  const specParts = [player.battingStyle, player.bowlingStyle, player.specialization]
    .map((val, i) => (val ? { label: roleSpecGroups[i]?.groupName || "Spec", value: String(val) } : null))
    .filter((part): part is { label: string; value: string } => part != null);
  const contact = [
    player.mobileNumber,
    player.email,
    player.city,
    player.age != null && player.age > 0 ? `${player.age} yrs` : null,
    formatPlayerGender(player.gender) || null,
  ].filter(Boolean).join(" · ");
  const jersey = [
    player.jerseyNumber ? `#${player.jerseyNumber}` : null,
    player.jerseySize ? jerseySizeLabel(player.jerseySize) : null,
    player.lowerSize ? `Lower: ${lowerSizeLabel(player.lowerSize)}` : null,
  ].filter(Boolean).join(" · ");
  const auctionDisplay = resolvePlayerAuctionDisplay(player, team, auctionUnit);

  const showSpecs = Boolean(player.role) || specParts.length > 0 || Boolean(jersey) || Boolean(cat) || Boolean(categories?.length) || Boolean(tagTeam) || Boolean(formattedAvailability) || Boolean(cleanAchievements) || Boolean(sportCaps.hasLegacyCricketSpecs && player.cricheroUrl);

  return (
    <div className="ops-detail space-y-2.5">
      {/* 1. Registration Payment — FIRST when applicable */}
      {tournament?.enableRegistrationPayment ? (
        <section className="ops-detail__payment">
          <RegistrationPaymentReview
            tournamentId={tournamentId}
            playerId={player.id}
            playerName={player.name}
            registrationFee={tournament.registrationFee}
            utrNumber={player.utrNumber}
            paymentScreenshotUrl={player.paymentScreenshotUrl}
            registrationPaymentStatus={player.registrationPaymentStatus as RegistrationPaymentStatus | null}
            onPreviewScreenshot={
              onPreviewImage
                ? (url, title) => onPreviewImage(url, title ?? `Payment Proof: ${player.name}`, player.utrNumber ? `UTR: ${player.utrNumber}` : undefined)
                : undefined
            }
            statusControl={(
              <PlayerPaymentStatusSelect
                tournamentId={tournamentId}
                playerId={player.id}
                status={player.registrationPaymentStatus as RegistrationPaymentStatus | null}
              />
            )}
          />
        </section>
      ) : null}

      {/* 2. Player Identity Header */}
      <div className="flex items-center gap-2.5 min-w-0 bg-slate-50/70 p-2 rounded-md border border-slate-200/60">
        <PlayerPhoto
          photoUrl={player.photoUrl}
          name={player.name}
          gender={player.gender}
          onClick={
            onPreviewImage && player.photoUrl
              ? () => onPreviewImage(player.photoUrl, player.name, player.serialNo != null ? `Serial #${player.serialNo}` : undefined)
              : undefined
          }
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] font-bold text-slate-500 tabular-nums">#{player.serialNo ?? player.id}</span>
            <span className="font-semibold text-slate-900 text-sm truncate">{player.name}</span>
            <StatusBadge status={player.status} />
            {tagTheme ? (
              <span
                className="text-[9px] font-bold px-1.5 py-px rounded-full"
                style={{ background: tagTheme.bg, border: `1px solid ${tagTheme.border}`, color: tagTheme.color }}
              >
                {tagTheme.label}
              </span>
            ) : null}
            {cat ? (
              <Badge variant="outline" className="text-[10px] h-5 font-semibold" style={{ color: cat.colorCode || undefined, borderColor: cat.colorCode || undefined }}>
                {cat.name}
              </Badge>
            ) : null}
            {player.whatsappConsent ? (
              <span title="WhatsApp notifications opted-in" className="inline-flex items-center text-emerald-600">
                <MessageSquare className="w-3.5 h-3.5" />
              </span>
            ) : null}
            {player.isNonPlayingMember ? (
              <Badge variant="outline" className="text-[10px] h-5">Non-playing</Badge>
            ) : null}
          </div>
          {contact ? <p className="text-[11px] text-slate-600 truncate mt-0.5">{contact}</p> : null}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs gap-1 text-slate-700 hover:text-slate-900" onClick={onEdit}>
            <Pencil className="w-3 h-3" /> Edit
          </Button>
          {player.status === "withdrawn" ? (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-emerald-700 font-semibold" onClick={onReinstate}>Reinstate</Button>
          ) : player.status !== "sold" && player.status !== "retained" ? (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-amber-800 font-semibold hover:text-amber-950" onClick={onWithdraw}>Withdraw</Button>
          ) : null}
          <Button size="sm" variant="ghost" className="h-7 w-7 px-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50" onClick={onDelete} aria-label={`Delete ${player.name}`}>
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* 3 & 4. Auction & Specifications Sections */}
      <div className="ops-detail__sections">
        <section>
          <h3 className="ops-detail__label">Auction</h3>
          <dl>
            <dt>Base</dt>
            <dd className="font-mono font-semibold tabular-nums text-foreground">
              {player.basePrice ? formatIndianRupee(player.basePrice, auctionUnit) : "—"}
            </dd>
            <dt>{auctionDisplay.amountLabel}</dt>
            <dd className={`font-mono font-semibold tabular-nums ${auctionDisplay.amountToneClass}`}>
              {auctionDisplay.amountText}
            </dd>
            <dt>Team</dt>
            <dd className="truncate">
              {auctionDisplay.hasAssignedTeam ? (
                <span className="font-medium" style={{ color: auctionDisplay.teamColor }}>{auctionDisplay.teamName}</span>
              ) : (
                <span className="text-muted-foreground">{auctionDisplay.teamName}</span>
              )}
            </dd>
          </dl>
        </section>

        {showSpecs ? (
          <section>
            <h3 className="ops-detail__label">Specifications</h3>
            <dl>
              {player.role ? (
                <>
                  <dt>Role</dt>
                  <dd className="capitalize truncate font-medium text-slate-800">{player.role}</dd>
                </>
              ) : null}
              {specParts.map(part => (
                <Fragment key={part.label}>
                  <dt className="truncate">{part.label}</dt>
                  <dd className="truncate">{part.value}</dd>
                </Fragment>
              ))}
              {jersey ? (
                <>
                  <dt>Jersey</dt>
                  <dd className="truncate">{jersey}</dd>
                </>
              ) : null}
              {formattedAvailability ? (
                <>
                  <dt className="flex items-center gap-1">
                    <CalendarDays className="w-3 h-3 text-slate-400" />
                    <span>Availability</span>
                  </dt>
                  <dd className="text-slate-700 font-medium truncate" title={formattedAvailability}>{formattedAvailability}</dd>
                </>
              ) : null}
              {cleanAchievements ? (
                <>
                  <dt className="flex items-center gap-1">
                    <Trophy className="w-3 h-3 text-amber-500" />
                    <span>Achievements</span>
                  </dt>
                  <dd className="text-slate-700 italic truncate" title={cleanAchievements}>{cleanAchievements}</dd>
                </>
              ) : null}
              {sportCaps.hasLegacyCricketSpecs && player.cricheroUrl ? (
                <>
                  <dt>Crichero</dt>
                  <dd>
                    <a
                      href={player.cricheroUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 hover:underline font-medium"
                    >
                      <span>Profile</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </dd>
                </>
              ) : null}
              {categories && categories.length > 0 ? (
                <>
                  <dt>Category</dt>
                  <dd>
                    <PlayerCategorySelect
                      tournamentId={tournamentId}
                      playerId={player.id}
                      categoryId={player.categoryId}
                      categories={categories}
                      triggerClassName="h-7 min-h-7 w-full max-w-[11rem] text-[11px]"
                    />
                  </dd>
                </>
              ) : cat ? (
                <>
                  <dt>Category</dt>
                  <dd className="truncate">{cat.name}</dd>
                </>
              ) : null}
              {tagTeam ? (
                <>
                  <dt>Tag team</dt>
                  <dd className="truncate" style={{ color: tagTeam.color || undefined }}>{tagTeam.name}</dd>
                </>
              ) : null}
            </dl>
          </section>
        ) : null}

        {customAnswersList.length > 0 ? (
          <section className="ops-detail__payment">
            <h3 className="ops-detail__label">Registration Questions</h3>
            <dl className="grid sm:grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
              {customAnswersList.map((item) => (
                <Fragment key={item.label}>
                  <dt className="text-muted-foreground truncate" title={item.label}>{item.label}</dt>
                  <dd className="font-medium text-foreground break-words">{item.value}</dd>
                </Fragment>
              ))}
            </dl>
          </section>
        ) : null}
      </div>

      {/* 5. Historical Auction Performance */}
      <PlayerAuctionHistorySection
        history={auctionHistory}
        isLoading={isHistoryLoading}
        fallbackAuctionUnit={auctionUnit}
        emptyState="neutral"
        emptyMessage="No previous auction history"
      />
    </div>
  );
}

// ─── Inline category assign (organizer list) ───────────────────────────────────

const PAYMENT_STATUS_OPTIONS: { value: RegistrationPaymentStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

function PlayerPaymentStatusSelect({
  tournamentId,
  playerId,
  status,
}: {
  tournamentId: number;
  playerId: number;
  status: RegistrationPaymentStatus | null | undefined;
}) {
  const approve = useApproveRegistrationPayment();
  const reject = useRejectRegistrationPayment();
  const resetPending = useResetRegistrationPaymentPending();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const current = status ?? "pending";

  async function handleChange(value: string) {
    const next = value as RegistrationPaymentStatus;
    if (next === current) return;
    setSaving(true);
    try {
      if (next === "approved") {
        await approve.mutateAsync({ tournamentId, playerId });
      } else if (next === "rejected") {
        await reject.mutateAsync({ tournamentId, playerId });
      } else {
        await resetPending.mutateAsync({ tournamentId, playerId });
      }
      await qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: string } }; data?: { error?: string }; message?: string })?.response?.data?.error
        || (err as { data?: { error?: string } })?.data?.error
        || (err as { message?: string })?.message
        || "Please try again";
      toast({ title: "Could not update payment status", description: message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  const statusTone: Record<RegistrationPaymentStatus, string> = {
    approved: "text-[var(--ops-approved)]",
    pending: "text-[var(--ops-pending)]",
    rejected: "text-[var(--ops-rejected)]",
  };

  return (
    <Select value={current} onValueChange={handleChange} disabled={saving}>
      <SelectTrigger
        className={`ops-payment-select ${statusTone[current]}`}
        onClick={e => e.stopPropagation()}
      >
        {saving ? (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Saving…
          </span>
        ) : (
          <SelectValue />
        )}
      </SelectTrigger>
      <SelectContent onClick={e => e.stopPropagation()}>
        {PAYMENT_STATUS_OPTIONS.map(opt => (
          <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const SORT_LABEL_MAP: Record<string, string> = {
  "id:asc": "Serial # (1, 2, 3…)",
  "id:desc": "Serial # (High to Low)",
  "name:asc": "Name (A → Z)",
  "name:desc": "Name (Z → A)",
  "status:asc": "Status",
  "category:asc": "Category",
  "baseValue:desc": "Base value (High to Low)",
  "amount:desc": "Sold amount (High to Low)",
  "team:asc": "Team name",
};

// ─── Players Page ──────────────────────────────────────────────────────────────

export default function Players() {
  const [, params] = useRoute("/tournament/:id/players");
  const tournamentId = parseInt(params?.id || "0");
  const qc = useQueryClient();

  const { data: players, isLoading } = useListPlayers(tournamentId, {
    query: { queryKey: getListPlayersQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { data: categories, isFetched: categoriesFetched } = useListCategories(tournamentId, {
    query: { queryKey: getListCategoriesQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { data: teams } = useListTeams(tournamentId, {
    query: { queryKey: getListTeamsQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { data: tournament } = useGetTournament(tournamentId, {
    query: { queryKey: getGetTournamentQueryKey(tournamentId), enabled: !!tournamentId },
  });
  const { data: regStatus } = useGetRegistrationStatus(tournamentId, {
    query: {
      queryKey: getGetRegistrationStatusQueryKey(tournamentId),
      enabled: !!tournamentId,
      refetchInterval: 15000,
    },
  });
  const deletePlayer = useDeletePlayer();
  const [regSettingsOpen, setRegSettingsOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [tab, setTab] = useState<StatusFilterValue>("all");
  const [search, setSearch] = useState("");
  const [categoryIds, setCategoryIds] = useState<Set<number>>(new Set());
  const [teamIds, setTeamIds] = useState<Set<number>>(new Set());
  const [tagFilters, setTagFilters] = useState<Set<string>>(new Set());
  const [genderFilters, setGenderFilters] = useState<Set<string>>(new Set());
  const [sortKey, setSortKey] = useState<PlayerSortKey>("id");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [filtersHydrated, setFiltersHydrated] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; name: string } | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [drawerPlayer, setDrawerPlayer] = useState<any | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string; subtitle?: string } | null>(null);
  const [exportingTarget, setExportingTarget] = useState<"excel" | "csv" | null>(null);
  const [renumberingSerial, setRenumberingSerial] = useState(false);
  const { toast } = useToast();

  const {
    googleSheetsStatus,
    sheetsConnected,
    sheetsNeedsReconnect,
    sheetsIsSyncing,
    isConnecting,
    syncSuccessFlash,
    showDisconnectDialog,
    setShowDisconnectDialog,
    handleConnectGoogleSheets,
    handleSyncGoogleSheetsNow,
    handleOpenGoogleSheet,
    handleReconnectGoogleSheets,
    confirmDisconnectGoogleSheet,
  } = useGoogleSheetsExport(tournamentId, filtersHydrated);

  useEffect(() => {
    setFiltersHydrated(false);
    const saved = loadPersistedFilters(tournamentId);
    if (saved) {
      setTab((saved.tab as StatusFilterValue) ?? "all");
      setSearch(saved.search ?? "");
      setCategoryIds(new Set(saved.categoryIds ?? []));
      setTeamIds(new Set(saved.teamIds ?? []));
      setTagFilters(new Set(saved.tagFilters ?? []));
      setGenderFilters(new Set(saved.genderFilters ?? []));
      setSortKey(saved.sortKey ?? "id");
      setSortDir(saved.sortDir ?? "asc");
    } else {
      setTab("all");
      setSearch("");
      setCategoryIds(new Set());
      setTeamIds(new Set());
      setTagFilters(new Set());
      setGenderFilters(new Set());
      setSortKey("id");
      setSortDir("asc");
    }
    setExpandedId(null);
    setDrawerPlayer(null);
    setFiltersHydrated(true);
  }, [tournamentId]);

  useEffect(() => {
    if (!filtersHydrated || !tournamentId) return;
    savePersistedFilters(tournamentId, {
      tab,
      search,
      categoryIds: [...categoryIds],
      teamIds: [...teamIds],
      tagFilters: [...tagFilters],
      genderFilters: [...genderFilters],
      sortKey,
      sortDir,
    });
  }, [filtersHydrated, tournamentId, tab, search, categoryIds, teamIds, tagFilters, genderFilters, sortKey, sortDir]);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deletePlayer.mutateAsync({ tournamentId, playerId: deleteTarget.id });
      qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getGetRegistrationStatusQueryKey(tournamentId) });
      setDeleteTarget(null);
      setExpandedId(null);
      setDrawerPlayer(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not delete player.";
      toast({ title: "Delete failed", description: message, variant: "destructive" });
    }
  }

  async function handleWithdraw(player: { id: number; name: string }) {
    try {
      await withdrawTournamentPlayer(tournamentId, player.id);
      qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getGetRegistrationStatusQueryKey(tournamentId) });
      toast({ title: "Player withdrawn", description: `${player.name} is no longer in the auction pool.` });
      setDrawerPlayer(null);
      setExpandedId(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not withdraw player.";
      toast({ title: "Withdraw failed", description: message, variant: "destructive" });
    }
  }

  async function handleReinstate(player: { id: number; name: string }) {
    try {
      await reinstateTournamentPlayer(tournamentId, player.id);
      qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      qc.invalidateQueries({ queryKey: getGetRegistrationStatusQueryKey(tournamentId) });
      toast({ title: "Player reinstated", description: `${player.name} is available for auction again.` });
      setDrawerPlayer(null);
      setExpandedId(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not reinstate player.";
      toast({ title: "Reinstate failed", description: message, variant: "destructive" });
    }
  }

  function openEdit(player: any) {
    setEditing(player);
    setOpen(true);
    setDrawerPlayer(null);
  }

  function openDelete(player: { id: number; name: string }) {
    setDeleteTarget(player);
    setDrawerPlayer(null);
  }

  function toggleExpand(playerId: number) {
    setExpandedId(prev => (prev === playerId ? null : playerId));
  }

  function handleSort(key: PlayerSortKey) {
    if (sortKey === key) {
      setSortDir(prev => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "amount" ? "desc" : "asc");
    }
  }

  function clearAdvancedFilters() {
    setCategoryIds(new Set());
    setTeamIds(new Set());
    setTagFilters(new Set());
    setGenderFilters(new Set());
  }

  const catMap = useMemo(
    () => Object.fromEntries((categories || []).map(c => [c.id, c])) as Record<number, { name: string; colorCode?: string | null }>,
    [categories],
  );
  const teamMap = useMemo(
    () => Object.fromEntries((teams || []).map(t => [t.id, t])) as Record<number, { name: string; color?: string | null }>,
    [teams],
  );

  const roleSpecMap = useRoleSpecMap(tournament?.sport, players || []);

  const statusCounts: Record<StatusFilterValue, number> = useMemo(() => {
    const list = players || [];
    return {
      all: list.length,
      available: list.filter(p => p.status === "available").length,
      sold: list.filter(p => p.status === "sold").length,
      retained: list.filter(p => p.status === "retained").length,
      unsold: list.filter(p => p.status === "unsold").length,
      withdrawn: list.filter(p => (p.status as string) === "withdrawn").length,
    };
  }, [players]);

  const teamFilterEnabled = tab === "all" || tab === "sold" || tab === "retained";

  const categoryOptions = (categories || []).map(c => ({
    value: c.id,
    label: c.name,
    color: c.colorCode,
  }));
  const hasCategories = categoriesFetched && categoryOptions.length > 0;

  useEffect(() => {
    if (!categoriesFetched || hasCategories) return;
    if (categoryIds.size > 0) setCategoryIds(new Set());
    if (sortKey === "category") {
      setSortKey("id");
      setSortDir("asc");
    }
  }, [categoriesFetched, hasCategories, categoryIds.size, sortKey]);

  useEffect(() => {
    if (!categoriesFetched || !filtersHydrated) return;
    const validCategoryIds = new Set((categories || []).map((c) => c.id));
    setCategoryIds((prev) => {
      if (prev.size === 0) return prev;
      const pruned = new Set([...prev].filter((id) => validCategoryIds.has(id)));
      return pruned.size === prev.size ? prev : pruned;
    });
  }, [categories, categoriesFetched, filtersHydrated]);

  const hasAdvancedFilters =
    (hasCategories && categoryIds.size > 0)
    || (teamFilterEnabled && teamIds.size > 0)
    || tagFilters.size > 0
    || genderFilters.size > 0;

  const advancedFilterCount =
    (teamFilterEnabled ? teamIds.size : 0)
    + tagFilters.size
    + genderFilters.size
    + (hasCategories ? categoryIds.size : 0);

  const paymentEnabled = tournament?.enableRegistrationPayment === true;

  useEffect(() => {
    if (drawerPlayer == null || !players) return;
    const fresh = players.find((p) => p.id === drawerPlayer.id);
    if (!fresh) return;
    if (
      fresh.registrationPaymentStatus !== drawerPlayer.registrationPaymentStatus
      || fresh.status !== drawerPlayer.status
      || fresh.soldPrice !== drawerPlayer.soldPrice
      || fresh.retainedPrice !== drawerPlayer.retainedPrice
      || fresh.teamId !== drawerPlayer.teamId
      || fresh.categoryId !== drawerPlayer.categoryId
      || fresh.name !== drawerPlayer.name
    ) {
      setDrawerPlayer(fresh);
    }
  }, [players, drawerPlayer]);

  const serialGaps = useMemo(
    () => playersHaveSerialGaps(players || []),
    [players],
  );

  async function handleCompactSerialNumbers() {
    setRenumberingSerial(true);
    try {
      const result = await compactTournamentPlayerSerialNumbers(tournamentId);
      await qc.invalidateQueries({ queryKey: getListPlayersQueryKey(tournamentId) });
      toast({
        title: result.updated > 0 ? "Auction order fixed" : "Already in order",
        description: result.message,
      });
    } catch (err) {
      toast({
        title: "Could not renumber",
        description: err instanceof Error ? err.message : "Try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setRenumberingSerial(false);
    }
  }

  const filtered = useMemo(() => {
    const list = (players || []).filter(p => {
      const matchesTab = tab === "all" || p.status === tab;
      if (!matchesTab || !playerMatchesSearch(p, search)) return false;
      return playerPassesAdvancedFilters(p, {
        categoryIds,
        teamIds,
        tagFilters,
        genderFilters,
        teamFilterActive: teamFilterEnabled,
        catMap,
      });
    });
    return sortPlayers(list, sortKey, sortDir, catMap, teamMap);
  }, [players, tab, search, categoryIds, teamIds, tagFilters, genderFilters, teamFilterEnabled, sortKey, sortDir, catMap, teamMap]);

  async function handleExportExcel() {
    if (!filtered.length) return;
    setExportingTarget("excel");
    try {
      const fileStem = (tournament?.name || `tournament_${tournamentId}`).replace(/[^a-zA-Z0-9]+/g, "_");
      const customQuestions = (tournament as { registrationFields?: { customQuestions?: RegistrationCustomQuestion[] } } | null)?.registrationFields?.customQuestions;
      await exportPlayersToExcel(filtered, catMap, teamMap, `${fileStem}_Players_Master`, tournament?.sport, customQuestions);
      toast({ title: "Excel exported", description: `${filtered.length} players downloaded.` });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not export players.";
      toast({ title: "Export failed", description: message, variant: "destructive" });
    } finally {
      setExportingTarget(null);
    }
  }

  async function handleExportCsv() {
    if (!filtered.length) return;
    setExportingTarget("csv");
    try {
      const fileStem = (tournament?.name || `tournament_${tournamentId}`).replace(/[^a-zA-Z0-9]+/g, "_");
      const customQuestions = (tournament as { registrationFields?: { customQuestions?: RegistrationCustomQuestion[] } } | null)?.registrationFields?.customQuestions;
      exportPlayersToCsv(filtered, catMap, teamMap, `${fileStem}_Players_Master`, tournament?.sport, customQuestions);
      toast({ title: "CSV exported", description: `${filtered.length} players downloaded.` });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not export players.";
      toast({ title: "Export failed", description: message, variant: "destructive" });
    } finally {
      setExportingTarget(null);
    }
  }

  const teamCount = teams?.length ?? 0;
  const auctionUnit = normalizeAuctionUnit(tournament?.auctionUnit);

  const tableColCount = 9 + (hasCategories ? 1 : 0) + (paymentEnabled ? 1 : 0);
  const teamOptions = (teams || []).map(t => ({
    value: t.id,
    label: t.name,
    color: t.color,
  }));
  const listSportCaps = getSportCapabilities(tournament?.sport);
  const tagOptions = filterPlayerTagOptions(listSportCaps, PLAYER_TAGS).map((t) => ({
    value: t.value,
    label: t.label,
  }));
  const genderOptions = [
    { value: "M", label: "Male" },
    { value: "F", label: "Female" },
    { value: "_unset", label: "Not specified" },
  ];

  const regUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    const code = tournament?.auctionCode;
    if (!code) return "";
    return playerRegistrationShareUrl(window.location.origin, code);
  }, [tournament?.auctionCode]);

  return (
    <AppLayout tournamentId={tournamentId}>
      <div className="space-y-3">
        {/* Phase 4: flow guard — need 2+ teams before adding players makes sense */}
        {!isLoading && teamCount < 2 && (players?.length ?? 0) === 0 && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 flex items-start gap-3 max-w-xl">
            <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-300 text-sm">Add at least 2 teams first</p>
              <p className="text-xs text-muted-foreground mt-1">
                You need at least 2 franchise teams before adding players — otherwise there is no one to bid against each other. Go to the <strong className="text-foreground">Teams</strong> page in the sidebar to add them.
              </p>
            </div>
          </div>
        )}

        {/* 1. Context & Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 pb-2.5 border-b border-border/30">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Players
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Manage registered, retained and auction players.
            </p>
          </div>

          <div className="shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  className="h-10 px-3.5 bg-primary text-primary-foreground hover:bg-primary/90 font-semibold text-sm gap-2 rounded-lg cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Players</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={6}
                collisionPadding={12}
                className="w-72 max-h-[min(28rem,var(--radix-dropdown-menu-content-available-height))] p-1.5 border-border/60 bg-popover shadow-md"
              >
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">
                  Add Players
                </div>
                <div className="h-px bg-border/30 my-1 -mx-1" />

                <DropdownMenuItem
                  onClick={() => { setEditing(null); setOpen(true); }}
                  className="flex items-start gap-2.5 p-2 rounded-md cursor-pointer hover:bg-accent/60 transition-colors"
                >
                  <div className="w-7 h-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0 mt-0.5 text-primary">
                    <Plus className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-xs text-foreground leading-tight">Add manually</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Enter one player&apos;s details</p>
                  </div>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={() => setBulkOpen(true)}
                  className="flex items-start gap-2.5 p-2 rounded-md cursor-pointer hover:bg-accent/60 transition-colors"
                >
                  <div className="w-7 h-7 rounded-md bg-blue-500/10 flex items-center justify-center shrink-0 mt-0.5 text-blue-400">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-xs text-foreground leading-tight">Upload Excel</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Add multiple players from spreadsheet</p>
                  </div>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={() => setRegSettingsOpen(true)}
                  className="flex items-start gap-2.5 p-2 rounded-md cursor-pointer hover:bg-accent/60 transition-colors"
                >
                  <div className="w-7 h-7 rounded-md bg-emerald-500/10 flex items-center justify-center shrink-0 mt-0.5 text-emerald-400">
                    <ExternalLink className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-xs text-foreground leading-tight">Share registration link</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Let players register themselves</p>
                  </div>
                </DropdownMenuItem>

                <DropdownMenuItem
                  onClick={() => setImportOpen(true)}
                  className="flex items-start gap-2.5 p-2 rounded-md cursor-pointer hover:bg-accent/60 transition-colors"
                >
                  <div className="w-7 h-7 rounded-md bg-amber-500/10 flex items-center justify-center shrink-0 mt-0.5 text-amber-400">
                    <Download className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-xs text-foreground leading-tight">Import from tournament</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Reuse players from another tournament</p>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Serial gaps warning banner */}
        {!isLoading && serialGaps && (players?.length ?? 0) > 0 ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <ListOrdered className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-xs text-amber-100">Auction order (#) has gaps</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Renumber players to continuous 1, 2, 3… preserving relative order.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0 h-7 text-xs border-amber-500/40 hover:bg-amber-500/15 cursor-pointer"
              disabled={renumberingSerial}
              onClick={() => void handleCompactSerialNumbers()}
            >
              {renumberingSerial ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
              ) : (
                <ListOrdered className="w-3.5 h-3.5 mr-1.5" />
              )}
              Fix serial numbers
            </Button>
          </div>
        ) : null}

        {/* List controls — status strip + search + filter/sort/export */}
        <div className="org-data-toolbar">
          <div className="org-data-toolbar__strip" role="tablist" aria-label="Filter by player status">
            {STATUS_FILTER_TABS.map(tabItem => (
              <StatusInventoryTab
                key={tabItem.value}
                label={tabItem.label}
                count={statusCounts[tabItem.value]}
                active={tab === tabItem.value}
                dotClass={tabItem.dotClass}
                onClick={() => setTab(tabItem.value)}
              />
            ))}
          </div>

          <div className="org-data-toolbar__row">
            <div className="org-data-toolbar__search">
              <Label htmlFor="players-search" className="sr-only">
                Search by serial number, name, or mobile
              </Label>
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50 pointer-events-none" aria-hidden />
              <Input
                id="players-search"
                type="search"
                placeholder="Search #, name, or mobile"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-10 pl-9 pr-8 text-sm"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 rounded"
                  title="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : null}
            </div>

            <div className="org-data-toolbar__actions">
              <CombinedPlayersFiltersPopover
                teamOptions={teamOptions}
                teamIds={teamIds}
                setTeamIds={setTeamIds}
                teamFilterEnabled={teamFilterEnabled}
                tagOptions={tagOptions}
                tagFilters={tagFilters}
                setTagFilters={setTagFilters}
                genderOptions={genderOptions}
                genderFilters={genderFilters}
                setGenderFilters={setGenderFilters}
                hasCategories={hasCategories}
                categoryOptions={categoryOptions}
                categoryIds={categoryIds}
                setCategoryIds={setCategoryIds}
                onClearAll={clearAdvancedFilters}
                activeCount={advancedFilterCount}
              />
              <Select
                value={`${sortKey}:${sortDir}`}
                onValueChange={v => {
                  const [k, d] = v.split(":") as [PlayerSortKey, SortDir];
                  setSortKey(k);
                  setSortDir(d);
                }}
              >
                <SelectTrigger
                  className="org-data-toolbar__sort-trigger lg:!w-[11.5rem] lg:!min-w-[11.5rem] lg:!max-w-[11.5rem] lg:!flex-none"
                  aria-label="Sort players"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="min-w-[200px]">
                  <SelectItem value="id:asc">Serial # (1, 2, 3…)</SelectItem>
                  <SelectItem value="id:desc">Serial # (High to Low)</SelectItem>
                  <SelectItem value="name:asc">Name (A → Z)</SelectItem>
                  <SelectItem value="name:desc">Name (Z → A)</SelectItem>
                  <SelectItem value="status:asc">Status</SelectItem>
                  {hasCategories ? <SelectItem value="category:asc">Category</SelectItem> : null}
                  <SelectItem value="baseValue:desc">Base value (High to Low)</SelectItem>
                  <SelectItem value="amount:desc">Sold amount (High to Low)</SelectItem>
                  <SelectItem value="team:asc">Team name</SelectItem>
                </SelectContent>
              </Select>
              <PlayersExportMenu
                filteredCount={filtered.length}
                exportingTarget={exportingTarget}
                onExportExcel={() => void handleExportExcel()}
                onExportCsv={() => void handleExportCsv()}
                googleSheetsStatus={googleSheetsStatus}
                sheetsConnected={sheetsConnected}
                sheetsNeedsReconnect={sheetsNeedsReconnect}
                sheetsIsSyncing={sheetsIsSyncing}
                isConnecting={isConnecting}
                syncSuccessFlash={syncSuccessFlash}
                showDisconnectDialog={showDisconnectDialog}
                onShowDisconnectDialog={setShowDisconnectDialog}
                onConnect={() => void handleConnectGoogleSheets()}
                onSyncNow={() => void handleSyncGoogleSheetsNow()}
                onOpenSheet={() => void handleOpenGoogleSheet()}
                onReconnect={() => handleReconnectGoogleSheets()}
                onConfirmDisconnect={() => void confirmDisconnectGoogleSheet()}
                className="org-data-toolbar__export-btn"
              />
            </div>
          </div>

          {filtered.length !== statusCounts[tab] ? (
            <p className="org-data-toolbar__hint">
              Showing {filtered.length} of {statusCounts[tab]} in this tab.
            </p>
          ) : null}
        </div>

        {sheetsNeedsReconnect && googleSheetsStatus?.sheetConfigured ? (
          <GoogleSheetsReconnectBanner
            lastError={googleSheetsStatus.lastError}
            onReconnect={() => handleReconnectGoogleSheets()}
          />
        ) : null}

        {/* 5. Work: Player Table */}
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : filtered.length === 0 && (players?.length ?? 0) === 0 ? (
          <div className="org-surface-card border-dashed py-16 px-8 text-center max-w-xl mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mx-auto mb-4">
              <User className="w-8 h-8 text-blue-500/60" />
            </div>
            <h3 className="font-display font-bold text-xl mb-2">Add your first player</h3>
            <p className="text-muted-foreground text-sm mb-1">
              Players are the athletes who will be auctioned off to the teams. Add them one by one, or use Bulk Upload to paste a list.
            </p>
            <p className="text-xs text-muted-foreground mb-6">
              Make sure you have added at least 2 teams first — players cannot be sold without teams to buy them.
            </p>
            <Button className="gap-2 cursor-pointer" onClick={() => setOpen(true)}>
              <Plus className="w-4 h-4" /> Add First Player
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <User className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p>No players match your filters</p>
            {(players?.length ?? 0) > 0 && (
              <p className="text-xs mt-2 max-w-md mx-auto">
                {players!.length} players are in this tournament
                {hasAdvancedFilters
                  ? " — try clearing Gender / Category filters (category name and gender field are separate)."
                  : " — try a different status tab or search."}
              </p>
            )}
            {hasAdvancedFilters && (
              <Button variant="outline" size="sm" className="mt-4 cursor-pointer" onClick={clearAdvancedFilters}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <>
            <style>{TAG_PULSE_KEYFRAMES}</style>
            {/* Desktop: scannable table + inline expand */}
            <div className="hidden lg:block org-table-wrapper">
              <Table className="ops-player-table">
                <TableHeader className="bg-slate-50/80 border-b border-border">
                  <TableRow className="hover:bg-transparent border-0">
                    <SortableTableHead
                      label="#"
                      sortKey="id"
                      activeKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      className="text-center text-[11px] font-mono font-bold text-slate-700 w-12"
                    />
                    <TableHead className="text-center text-[11px] font-bold text-slate-700 uppercase tracking-wider w-12">Photo</TableHead>
                    <SortableTableHead
                      label="Player"
                      sortKey="name"
                      activeKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      className="ops-col-player text-xs font-bold text-slate-900"
                    />
                    {hasCategories && (
                      <SortableTableHead
                        label="Category"
                        sortKey="category"
                        activeKey={sortKey}
                        sortDir={sortDir}
                        onSort={handleSort}
                        className="text-[11px] font-bold text-slate-700 uppercase tracking-wider"
                      />
                    )}
                    {paymentEnabled && (
                      <SortableTableHead
                        label="Payment"
                        sortKey="payment"
                        activeKey={sortKey}
                        sortDir={sortDir}
                        onSort={handleSort}
                        className="text-[11px] font-bold text-slate-700 uppercase tracking-wider"
                      />
                    )}
                    <SortableTableHead
                      label="Status"
                      sortKey="status"
                      activeKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      className="text-[11px] font-bold text-slate-700 uppercase tracking-wider"
                    />
                    <SortableTableHead
                      label="Base"
                      title="Starting bid value"
                      sortKey="baseValue"
                      activeKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      className="text-right text-[11px] font-bold text-slate-700 uppercase tracking-wider tabular-nums"
                    />
                    <SortableTableHead
                      label="Sold"
                      title="Final sold or retained price"
                      sortKey="amount"
                      activeKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      className="text-right text-[11px] font-bold text-slate-700 uppercase tracking-wider tabular-nums"
                    />
                    <SortableTableHead
                      label="Team"
                      sortKey="team"
                      activeKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      className="text-[11px] font-bold text-slate-700 uppercase tracking-wider"
                    />
                    <TableHead className="text-center text-[11px] font-bold text-slate-700 w-12">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                    <TableHead className="text-center text-[11px] font-bold text-slate-700 w-10">
                      <span className="sr-only">Toggle details</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map(player => {
                    const cat = player.categoryId ? catMap[player.categoryId] : null;
                    const team = player.teamId ? teamMap[player.teamId] : null;
                    const tagTeam = player.playerTagTeamId ? teamMap[player.playerTagTeamId] : null;
                    const baseValue = formatPlayerBaseValue(player, auctionUnit);
                    const soldAt = formatSoldAtAmount(player, auctionUnit);
                    const showTeam = player.status === "sold" || player.status === "retained";
                    const isExpanded = expandedId === player.id;
                    const roleSpecGroups = roleSpecMap.get((player.role || "").toLowerCase().trim()) || [];
                    const tagTheme = getTagTheme(player.playerTag);
                    return (
                      <Fragment key={player.id}>
                        <TableRow
                          role="button"
                          tabIndex={0}
                          aria-expanded={isExpanded}
                          aria-label={`${player.name}, ${player.status}. Open details`}
                          data-expanded={isExpanded ? "true" : "false"}
                          title="Open player details"
                          className={cn(
                            "group org-table-row-interactive border-b border-border/40 last:border-0",
                            statusBorderAccent[player.status] || "border-l-transparent",
                          )}
                          onClick={() => toggleExpand(player.id)}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter" && e.key !== " ") return;
                            const target = e.target as HTMLElement;
                            if (target.closest("[data-row-control]")) return;
                            e.preventDefault();
                            toggleExpand(player.id);
                          }}
                        >
                          <TableCell className="text-center font-mono text-[11px] text-slate-600 font-semibold tabular-nums py-1.5 align-middle w-12">
                            {player.serialNo ?? player.id}
                          </TableCell>
                          <TableCell className="py-1.5 align-middle w-12" data-row-control="" onClick={(e) => e.stopPropagation()}>
                            <PlayerPhoto
                              photoUrl={player.photoUrl}
                              name={player.name}
                              gender={player.gender}
                              onClick={
                                player.photoUrl
                                  ? () => setPreviewImage({ url: player.photoUrl, title: player.name, subtitle: player.serialNo != null ? `Serial #${player.serialNo}` : undefined })
                                  : undefined
                              }
                            />
                          </TableCell>
                          <TableCell className="ops-col-player py-1.5 align-middle">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-slate-900 text-sm leading-snug truncate" title={player.name}>
                                {player.name}
                              </span>
                              {player.whatsappConsent ? (
                                <span title="WhatsApp notifications enabled" className="inline-flex items-center text-emerald-600 shrink-0">
                                  <MessageSquare className="w-3 h-3" />
                                </span>
                              ) : null}
                              {tagTheme ? (
                                <Badge
                                  variant="outline"
                                  className="text-[9px] font-bold tracking-wider shrink-0 hidden xl:inline-flex"
                                  style={{
                                    color: tagTheme.color,
                                    borderColor: tagTheme.border,
                                    background: tagTheme.bg,
                                  }}
                                >
                                  {tagTheme.label}
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          {hasCategories && (
                            <TableCell
                              className="py-1 align-middle"
                              data-row-control=""
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                            >
                              <PlayerCategorySelect
                                tournamentId={tournamentId}
                                playerId={player.id}
                                categoryId={player.categoryId}
                                categories={categories || []}
                                triggerClassName="h-7 min-h-7 py-0 px-2 w-[9.5rem] max-w-[11rem] text-[11px]"
                              />
                            </TableCell>
                          )}
                          {paymentEnabled && (
                            <TableCell className="py-1.5 align-middle">
                              <PaymentStatusBadge
                                status={player.registrationPaymentStatus as RegistrationPaymentStatus | null}
                                compact
                              />
                            </TableCell>
                          )}
                          <TableCell className="py-1.5 align-middle">
                            <StatusBadge status={player.status} />
                          </TableCell>
                          <TableCell className={`text-right text-xs font-mono tabular-nums py-2 align-middle ${baseValue.className}`}>
                            {baseValue.text}
                          </TableCell>
                          <TableCell className={`text-right text-xs font-mono tabular-nums font-semibold py-2 align-middle ${soldAt.className}`}>
                            {soldAt.text}
                          </TableCell>
                          <TableCell className="py-1.5 align-middle">
                            {showTeam && team ? (
                              <span className="text-xs font-medium" style={{ color: team.color || undefined }}>
                                {team.name}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="py-1.5 align-middle text-center w-12" data-row-control="" onClick={(e) => e.stopPropagation()}>
                            <PlayerRowActionsMenu
                              player={player}
                              labeled={false}
                              onEdit={() => openEdit(player)}
                              onWithdraw={() => void handleWithdraw({ id: player.id, name: player.name })}
                              onReinstate={() => void handleReinstate({ id: player.id, name: player.name })}
                              onDelete={() => openDelete({ id: player.id, name: player.name })}
                            />
                          </TableCell>
                          <TableCell className="py-1.5 align-middle text-center w-10">
                            <span
                              className="inline-flex items-center justify-center h-7 w-7 text-slate-400 group-hover:text-slate-700 rounded-md transition-colors"
                              aria-hidden="true"
                            >
                              <ChevronDown className={cn("w-4 h-4 transition-transform duration-200", isExpanded && "rotate-180 text-amber-600")} />
                            </span>
                          </TableCell>
                        </TableRow>
                        {isExpanded && (
                          <TableRow className="hover:bg-transparent border-0">
                            <TableCell colSpan={tableColCount} className="p-0 bg-transparent">
                              <div className="ops-player-expand">
                                <PlayerDetailPanel
                                  player={player}
                                  cat={cat}
                                  team={team}
                                  tagTeam={tagTeam}
                                  roleSpecGroups={roleSpecGroups}
                                  tournamentId={tournamentId}
                                  tournament={tournament}
                                  categories={hasCategories ? categories || [] : undefined}
                                  onEdit={() => openEdit(player)}
                                  onDelete={() => openDelete({ id: player.id, name: player.name })}
                                  onWithdraw={() => handleWithdraw({ id: player.id, name: player.name })}
                                  onReinstate={() => handleReinstate({ id: player.id, name: player.name })}
                                  auctionUnit={auctionUnit}
                                  onPreviewImage={(url, title, subtitle) => setPreviewImage({ url, title: title ?? player.name, subtitle })}
                                />
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile: compact cards + bottom drawer */}
            <div className="lg:hidden space-y-1.5">
              {filtered.map(player => {
                const cat = player.categoryId ? catMap[player.categoryId] : null;
                const team = player.teamId ? teamMap[player.teamId] : null;
                const baseValue = formatPlayerBaseValue(player, auctionUnit);
                const soldAt = formatSoldAtAmount(player, auctionUnit);
                const showTeam = player.status === "sold" || player.status === "retained";
                const tagTheme = getTagTheme(player.playerTag);
                const meta = [
                  hasCategories ? cat?.name : null,
                  showTeam && team ? team.name : null,
                ].filter(Boolean).join(" · ");
                const price = soldAt.text ? soldAt : baseValue.text ? baseValue : null;
                return (
                  <div
                    key={player.id}
                    className={cn("org-mobile-player-card", statusBorderAccent[player.status] || "")}
                  >
                    <div className="absolute top-1/2 right-0 z-10 -translate-y-1/2">
                      <PlayerRowActionsMenu
                        player={player}
                        onEdit={() => openEdit(player)}
                        onWithdraw={() => void handleWithdraw({ id: player.id, name: player.name })}
                        onReinstate={() => void handleReinstate({ id: player.id, name: player.name })}
                        onDelete={() => openDelete({ id: player.id, name: player.name })}
                        triggerClassName="h-11 w-11"
                      />
                    </div>
                    <button
                      type="button"
                      className="org-mobile-player-card__tap"
                      onClick={() => setDrawerPlayer(player)}
                      aria-label={`Open details for ${player.name}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-muted-foreground min-w-[1.5rem] text-right shrink-0 tabular-nums">
                          {player.serialNo ?? player.id}
                        </span>
                        <PlayerPhoto photoUrl={player.photoUrl} name={player.name} gender={player.gender} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5 min-w-0">
                            <p className="font-semibold text-sm leading-tight truncate min-w-0 flex-1">{player.name}</p>
                            {price ? (
                              <p className={`text-xs sm:text-sm font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 ${price.className}`}>
                                {price.text}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1 min-w-0">
                            <StatusBadge status={player.status} />
                            {tagTheme ? (
                              <Badge
                                variant="outline"
                                className="text-[9px] font-bold shrink-0"
                                style={{ color: tagTheme.color, borderColor: tagTheme.border, background: tagTheme.bg }}
                              >
                                {tagTheme.label}
                              </Badge>
                            ) : null}
                            {paymentEnabled ? (
                              <PaymentStatusBadge
                                status={player.registrationPaymentStatus as RegistrationPaymentStatus | null}
                                compact
                              />
                            ) : null}
                            {meta ? (
                              <span className="text-[11px] text-muted-foreground truncate">{meta}</span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Share Registration Link Dialog */}
      <Dialog open={regSettingsOpen} onOpenChange={setRegSettingsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Share registration link</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground -mt-2">
            Share this link before auction day. Players register themselves and appear in your list automatically.
          </p>
          {regStatus && (
            <div className="pt-1">
              {regStatus.open ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-green-400 bg-green-500/10 border border-green-500/30 rounded-full px-2.5 py-0.5">
                  <CheckCircle2 className="w-3 h-3" /> Open — {regStatus.currentCount}{regStatus.limit != null ? ` / ${regStatus.limit}` : ""} registered
                </span>
              ) : regStatus.reason === "deadline_passed" ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-destructive bg-destructive/10 border border-destructive/30 rounded-full px-2.5 py-0.5">
                  <CalendarX className="w-3 h-3" /> Closed — deadline passed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-destructive bg-destructive/10 border border-destructive/30 rounded-full px-2.5 py-0.5">
                  <Lock className="w-3 h-3" /> Closed — limit reached
                </span>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/20 p-3">
            {regUrl ? (
              <>
                <p className="text-xs font-mono text-primary truncate flex-1 min-w-0">{regUrl}</p>
                <CopyTextButton text={regUrl} label="Copy link" />
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" asChild>
                  <a href={`https://wa.me/?text=${encodeURIComponent(`Register for our auction: ${regUrl}`)}`} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="w-3 h-3" /> WhatsApp
                  </a>
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => window.open(regUrl, "_blank")}>
                  <ExternalLink className="w-3 h-3" /> Open
                </Button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Registration link is unavailable until this tournament has an auction code.
              </p>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground border-t border-border/50 pt-3">
            Configure registration deadline, payment, and declaration in{" "}
            <a
              href={settingsPath(tournamentId, "playerRegistration")}
              className="text-primary font-medium hover:underline"
            >
              Tournament Settings → Player Registration
            </a>
            .
          </p>
          <DialogFooter>
            <Button type="button" onClick={() => setRegSettingsOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Player Dialog */}
      <Dialog open={open} onOpenChange={v => { setOpen(v); if (!v) setEditing(null); }}>
        <DialogContent
          className="max-w-3xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4"
          onPointerDownOutside={e => e.preventDefault()}
          onEscapeKeyDown={e => e.preventDefault()}
        >
          <OrganizerFormDialogHeader
            tournament={tournament}
            title={editing ? "Edit Player" : "Add Player"}
            description={editing ? "Update details, role, valuation, and category for this player." : "Add a new player to this tournament's player roster."}
          />
          <PlayerForm
            key={editing?.id ?? "new"}
            tournamentId={tournamentId}
            player={editing}
            tournamentPlayers={players || []}
            categories={categories || []}
            teams={teams || []}
            tournament={tournament}
            onClose={() => { setOpen(false); setEditing(null); }}
          />
        </DialogContent>
      </Dialog>

      {/* Bulk Upload Dialog */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <OrganizerFormDialogHeader
            tournament={tournament}
            title={<span className="flex items-center gap-2"><Upload className="w-5 h-5 text-primary" /> Bulk Player Upload</span>}
          />
          <BulkUploadDialog
            tournamentId={tournamentId}
            sportSlug={tournament?.sport ?? "cricket"}
            categories={categories || []}
            teams={teams || []}
            tournament={tournament}
            onClose={() => setBulkOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Import Players Dialog */}
      <Dialog open={importOpen} onOpenChange={v => { setImportOpen(v); }}>
        <DialogContent className="max-w-2xl max-h-[92vh]">
          <OrganizerFormDialogHeader
            tournament={tournament}
            title={<span className="flex items-center gap-2"><Upload className="w-5 h-5" /> Import Players from Other Tournaments</span>}
          />
          <TournamentImportDialog
            tournamentId={tournamentId}
            onClose={() => setImportOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <Sheet open={drawerPlayer !== null} onOpenChange={open => { if (!open) setDrawerPlayer(null); }}>
        <SheetContent side="bottom" className="ops-player-sheet gap-3">
          {drawerPlayer && (() => {
            const cat = drawerPlayer.categoryId ? catMap[drawerPlayer.categoryId] : null;
            const team = drawerPlayer.teamId ? teamMap[drawerPlayer.teamId] : null;
            const tagTeam = drawerPlayer.playerTagTeamId ? teamMap[drawerPlayer.playerTagTeamId] : null;
            const roleSpecGroups = roleSpecMap.get((drawerPlayer.role || "").toLowerCase().trim()) || [];
            return (
              <>
                <SheetHeader className="text-left mb-1 pr-8">
                  <SheetTitle className="text-sm font-semibold">Player details</SheetTitle>
                </SheetHeader>
                <PlayerDetailPanel
                  player={drawerPlayer}
                  cat={cat}
                  team={team}
                  tagTeam={tagTeam}
                  roleSpecGroups={roleSpecGroups}
                  tournamentId={tournamentId}
                  tournament={tournament}
                  categories={hasCategories ? categories || [] : undefined}
                  onEdit={() => openEdit(drawerPlayer)}
                  onDelete={() => openDelete({ id: drawerPlayer.id, name: drawerPlayer.name })}
                  onWithdraw={() => handleWithdraw({ id: drawerPlayer.id, name: drawerPlayer.name })}
                  onReinstate={() => handleReinstate({ id: drawerPlayer.id, name: drawerPlayer.name })}
                  auctionUnit={auctionUnit}
                  onPreviewImage={(url, title, subtitle) => setPreviewImage({ url, title: title ?? drawerPlayer.name, subtitle })}
                />
                <SheetFooter className="mt-4 sm:justify-start" />
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      <Dialog open={deleteTarget !== null} onOpenChange={open => { if (!open) setDeleteTarget(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Are you sure?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Remove <strong className="text-foreground">{deleteTarget?.name}</strong> from this tournament? This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deletePlayer.isPending}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={deletePlayer.isPending} onClick={() => void confirmDelete()}>
              {deletePlayer.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Removing…
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Yes, remove
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImagePreviewModal
        open={previewImage !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPreviewImage(null);
        }}
        imageUrl={previewImage?.url || ""}
        title={previewImage?.title || ""}
        subtitle={previewImage?.subtitle}
      />
      <OrganizerIdentityReportsSection tournamentId={tournamentId} />
    </AppLayout>
  );
}
