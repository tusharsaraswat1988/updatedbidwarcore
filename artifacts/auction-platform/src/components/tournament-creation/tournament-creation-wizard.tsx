import { useState, useMemo } from "react";
import { CatalogRegistry } from "@workspace/platform-core/catalog";
import { isScoringSupportedSport } from "@workspace/platform-core";
import { useSports } from "@/hooks/use-sports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CityAutocomplete } from "@/components/city-autocomplete";
import { IndianAmountHint } from "@/components/ui/indian-amount-hint";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AUCTION_UNIT_OPTIONS,
  budgetFieldLabel,
  minValueFieldLabel,
  bidIncrementFieldLabel,
  type AuctionUnit,
} from "@/lib/format";
import {
  Loader2,
  Trophy,
  MapPin,
  Building2,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Check,
  Gavel,
  Coins,
  Calendar,
  Layers,
  Sparkles,
  Radio,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import "@/styles/organizer-dashboard-premium.css";
import { resolveAuctionCreateCatalogBindings } from "./auction-create-bindings";
import {
  emptyTournamentCreationDraft,
  WIZARD_STEPS,
  type TournamentCreationDraft,
  type WizardStepId,
} from "./types";

export type TournamentCreationPayload = {
  name: string;
  sport: string;
  city: string;
  venue?: string;
  tournamentVenue?: string;
  auctionVenue?: string;
  variantId?: string;
  competitionTypeId?: string;
  ruleProfileId?: string;
  ruleProfileVersion?: string;
  presentationProfileId?: string;
  presentationProfileVersion?: string;
  auctionEnabled: boolean;
  scoringEnabled: boolean;
  basePurse?: number;
  minBid?: number;
  bidIncrement?: number;
  auctionUnit?: AuctionUnit;
  auctionDate?: string;
  auctionTime?: string;
  playerRegistrationMode?: string;
};

type TournamentCreationWizardProps = {
  mode?: "page" | "dialog";
  onCancel?: () => void;
  onCreated: (result: {
    id: number;
    name: string;
    auctionCode?: string | null;
    auctionEnabled?: boolean;
    scoringEnabled?: boolean;
    sport?: string;
  }) => void;
  submit: (payload: TournamentCreationPayload) => Promise<
    | {
        success: true;
        tournament: {
          id: number;
          name: string;
          auctionCode?: string | null;
          auctionEnabled?: boolean;
          scoringEnabled?: boolean;
          sport?: string;
        };
      }
    | { success: false; error: string }
  >;
};

function WizardSportIcon({ sportId, className }: { sportId: string; className?: string }) {
  const s = (sportId || "").toLowerCase();
  if (s.includes("cricket")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M7 20V6M12 20V6M17 20V6M5.5 6h13" />
      </svg>
    );
  }
  if (s.includes("badminton")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="18" r="2.2" />
        <path d="M9.8 15.8 6 5l6 2.2L18 5l-3.8 10.8" />
        <path d="M12 15.5V7.2" />
      </svg>
    );
  }
  if (s.includes("football") || s.includes("soccer")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="m12 7.5 3.5 2.6-1.3 4.1h-4.4L8.5 10.1 12 7.5Z" />
      </svg>
    );
  }
  return <Trophy className={className} aria-hidden />;
}

const PRIMARY_SPORT_OPTIONS = [
  { id: "cricket", displayName: "Cricket" },
  { id: "badminton", displayName: "Badminton" },
  { id: "football", displayName: "Football" },
] as const;

const PRIMARY_SPORT_IDS = new Set<string>(PRIMARY_SPORT_OPTIONS.map((s) => s.id));

export function TournamentCreationWizard({
  mode = "page",
  onCancel,
  onCreated,
  submit,
}: TournamentCreationWizardProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [draft, setDraft] = useState<TournamentCreationDraft>(() =>
    emptyTournamentCreationDraft(),
  );
  const [otherSportSelected, setOtherSportSelected] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const { sports: apiSports, fallbackSports } = useSports();
  const step = WIZARD_STEPS[stepIndex]!;
  const isDialog = mode === "dialog";

  const isPrimarySport = PRIMARY_SPORT_IDS.has(draft.sportId);
  const showOtherDropdown = otherSportSelected || (!isPrimarySport && draft.sportId !== "");

  const otherSportsOptions = useMemo(() => {
    const source = apiSports.length > 0 ? apiSports : fallbackSports;
    const filtered = source.filter((s) => !PRIMARY_SPORT_IDS.has(s.slug.toLowerCase()));
    return [...filtered].sort((a, b) => {
      if (a.slug === "other") return 1;
      if (b.slug === "other") return -1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }, [apiSports, fallbackSports]);

  const sportSupportsScoring = isScoringSupportedSport(draft.sportId);

  function patch(partial: Partial<TournamentCreationDraft>) {
    setDraft((d) => {
      const next = { ...d, ...partial };
      // If sport changed to one that doesn't support scoring, reset productMode to auction_only
      if (partial.sportId && !isScoringSupportedSport(partial.sportId) && next.productMode !== "auction_only") {
        next.productMode = "auction_only";
      }
      return next;
    });
    setError("");
  }

  function validateStep(id: WizardStepId): string | null {
    switch (id) {
      case "details":
        if (draft.name.trim().length < 3) return "Tournament name must be at least 3 characters.";
        if (!draft.sportId) return "Select a sport from the options or dropdown to continue.";
        if (!draft.city.trim()) return "City is required.";
        return null;
      case "products":
        if (!draft.productMode) return "Select a product module combination to continue.";
        if (
          (draft.productMode === "scoring_only" || draft.productMode === "both") &&
          !isScoringSupportedSport(draft.sportId)
        ) {
          return "Scoring of this sports will come soon. Choose Live Auction Only for this sport.";
        }
        return null;
      case "configuration": {
        const auctionEnabled = draft.productMode === "auction_only" || draft.productMode === "both";
        if (auctionEnabled) {
          const basePurse = parseInt(draft.basePurse || "0", 10);
          const minBid = parseInt(draft.minBid || "0", 10);
          const bidIncrement = parseInt(draft.bidIncrement || "0", 10);
          if (isNaN(basePurse) || basePurse < 1) return "Team budget (base purse) must be at least 1.";
          if (isNaN(minBid) || minBid < 1) return "Minimum player bid must be at least 1.";
          if (isNaN(bidIncrement) || bidIncrement < 1) return "Bid increment must be at least 1.";
          if (minBid > basePurse) return "Minimum bid cannot exceed the total team budget.";
        }
        if (CatalogRegistry.getSport(draft.sportId)) {
          const bindings = resolveAuctionCreateCatalogBindings(draft.sportId, draft.productMode);
          if ("error" in bindings) return bindings.error;
        }
        return null;
      }
      default:
        return null;
    }
  }

  function goNext() {
    const err = validateStep(step.id);
    if (err) {
      setError(err);
      return;
    }
    setError("");
    setStepIndex((i) => Math.min(i + 1, WIZARD_STEPS.length - 1));
  }

  function goBack() {
    setError("");
    setStepIndex((i) => Math.max(i - 1, 0));
  }

  async function handleCreate() {
    const err = validateStep("configuration");
    if (err) {
      setError(err);
      return;
    }

    let bindings: ReturnType<typeof resolveAuctionCreateCatalogBindings> | null = null;
    if (CatalogRegistry.getSport(draft.sportId)) {
      bindings = resolveAuctionCreateCatalogBindings(draft.sportId, draft.productMode);
      if ("error" in bindings) {
        setError(bindings.error);
        return;
      }
    }

    setLoading(true);
    setError("");

    const auctionEnabled = draft.productMode === "auction_only" || draft.productMode === "both";
    const scoringEnabled = draft.productMode === "scoring_only" || draft.productMode === "both";

    const effectiveTournamentVenue = (draft.tournamentVenue || draft.venue || "").trim();
    const effectiveAuctionVenue = (draft.auctionVenue || "").trim();

    const payload: TournamentCreationPayload = {
      name: draft.name.trim(),
      sport: draft.sportId,
      city: draft.city.trim(),
      venue: effectiveTournamentVenue || effectiveAuctionVenue || undefined,
      tournamentVenue: effectiveTournamentVenue || undefined,
      auctionVenue: effectiveAuctionVenue || undefined,
      ...(bindings && !("error" in bindings)
        ? {
            variantId: bindings.variantId,
            competitionTypeId: bindings.competitionTypeId,
            ruleProfileId: bindings.ruleProfileId,
            ruleProfileVersion: bindings.ruleProfileVersion,
            presentationProfileId: bindings.presentationProfileId,
            presentationProfileVersion: bindings.presentationProfileVersion,
          }
        : {}),
      auctionEnabled,
      scoringEnabled,
      basePurse: auctionEnabled ? parseInt(draft.basePurse || "10000000", 10) : undefined,
      minBid: auctionEnabled ? parseInt(draft.minBid || "100000", 10) : undefined,
      bidIncrement: auctionEnabled ? parseInt(draft.bidIncrement || "50000", 10) : undefined,
      auctionUnit: auctionEnabled ? draft.auctionUnit : undefined,
      auctionDate: auctionEnabled && draft.auctionDate ? draft.auctionDate : undefined,
      playerRegistrationMode: scoringEnabled && !auctionEnabled ? "scoring" : "auction",
    };

    const result = await submit(payload);
    setLoading(false);
    if (!result.success) {
      setError(result.error || "Failed to create tournament.");
      return;
    }
    onCreated({
      ...result.tournament,
      auctionEnabled: result.tournament.auctionEnabled ?? auctionEnabled,
      scoringEnabled: result.tournament.scoringEnabled ?? scoringEnabled,
      sport: result.tournament.sport ?? draft.sportId,
    });
  }

  return (
    <div className={cn("bw-wizard-surface", isDialog ? "flex flex-col gap-3" : "space-y-5")}>
      {/* ── Architectural Stepper Indicator ── */}
      <div className="space-y-2">
        <div className="grid grid-cols-3 gap-2">
          {WIZARD_STEPS.map((s, idx) => {
            const isPast = idx < stepIndex;
            const isCurrent = idx === stepIndex;
            return (
              <div
                key={s.id}
                className={cn(
                  "flex items-center gap-2 h-8.5 px-2.5 rounded-lg border transition-all select-none text-xs font-semibold min-w-0",
                  isCurrent
                    ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                    : isPast
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-slate-50 border-slate-200 text-slate-500",
                )}
              >
                <span
                  className={cn(
                    "w-4 h-4 rounded-sm flex items-center justify-center text-[10px] font-bold shrink-0",
                    isCurrent
                      ? "bg-white/15 text-white"
                      : isPast
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200/80 text-slate-600",
                  )}
                >
                  {isPast ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : idx + 1}
                </span>
                <span className="tracking-tight truncate">{s.title}</span>
              </div>
            );
          })}
        </div>
        <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden" aria-hidden>
          <div
            className="h-full bg-slate-900 transition-all duration-300 ease-out"
            style={{ width: `${((stepIndex + 1) / WIZARD_STEPS.length) * 100}%` }}
          />
        </div>
        {!isDialog && (
          <p className="text-xs text-slate-600 leading-relaxed">{step.job}</p>
        )}
      </div>

      {error ? (
        <div className="text-xs text-rose-800 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      ) : null}

      {/* ── Main Content Area ── */}
      <div className="min-w-0">
        {/* ════════════════════ STEP 1: TOURNAMENT SETUP ════════════════════ */}
        {step.id === "details" && (
          <div className="space-y-3">
            {/* Tournament Name */}
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <Trophy className="w-3.5 h-3.5 text-slate-500" />
                <span>Tournament Name</span>
                <span className="text-rose-600">*</span>
              </Label>
              <Input
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="e.g. Premier Cricket League 2026"
                className="h-10 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm font-medium shadow-2xs"
                autoFocus
              />
            </div>

            {/* Sport Selector: Cricket, Badminton, Football, Other */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Select Sport <span className="text-rose-600">*</span>
              </Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PRIMARY_SPORT_OPTIONS.map((sport) => {
                  const selected = !showOtherDropdown && draft.sportId === sport.id;
                  return (
                    <button
                      key={sport.id}
                      type="button"
                      onClick={() => {
                        setOtherSportSelected(false);
                        patch({ sportId: sport.id });
                      }}
                      aria-pressed={selected}
                      className={cn(
                        "flex items-center justify-center gap-2 h-10 px-3 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer select-none border",
                        selected
                          ? "bg-slate-900 border-slate-900 text-white shadow-sm font-bold"
                          : "bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-50 text-slate-700 shadow-2xs",
                      )}
                    >
                      <WizardSportIcon
                        sportId={sport.id}
                        className={cn("w-4 h-4 shrink-0", selected ? "text-sky-300" : "text-slate-500")}
                      />
                      <span className="truncate">{sport.displayName}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setOtherSportSelected(true);
                    if (isPrimarySport) {
                      patch({ sportId: "" });
                    }
                  }}
                  aria-pressed={showOtherDropdown}
                  aria-expanded={showOtherDropdown}
                  className={cn(
                    "flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer select-none border",
                    showOtherDropdown
                      ? "bg-slate-900 border-slate-900 text-white shadow-sm font-bold"
                      : "bg-white border-slate-200 hover:border-slate-400 hover:bg-slate-50 text-slate-700 shadow-2xs",
                  )}
                >
                  <Trophy
                    className={cn("w-3.5 h-3.5 shrink-0", showOtherDropdown ? "text-sky-300" : "text-slate-500")}
                    aria-hidden
                  />
                  <span>Other</span>
                  <ChevronDown
                    className={cn(
                      "w-3.5 h-3.5 shrink-0 transition-transform duration-150",
                      showOtherDropdown ? "rotate-180 text-white/80" : "text-slate-400",
                    )}
                    aria-hidden
                  />
                </button>
              </div>

              {showOtherDropdown && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
                  <Label
                    htmlFor="wizard-other-sport"
                    className="text-xs font-semibold text-slate-700 shrink-0"
                  >
                    Choose Sport
                  </Label>
                  <Select
                    value={isPrimarySport ? "" : draft.sportId}
                    onValueChange={(value) => patch({ sportId: value })}
                  >
                    <SelectTrigger
                      id="wizard-other-sport"
                      className="h-9 bg-white border-slate-300 text-sm font-medium text-slate-900 flex-1"
                    >
                      <SelectValue placeholder="Select a sport (Kabaddi, Volleyball, Tennis...)" />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      {otherSportsOptions.map((s) => (
                        <SelectItem key={s.slug} value={s.slug}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {/* City & Tournament Venue (strict baseline alignment, no helper clutter) */}
            <div className="grid gap-3 sm:grid-cols-2 items-start">
              <div className="space-y-1.5">
                <div className="min-h-[20px] flex items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    <span>City</span>
                    <span className="text-rose-600">*</span>
                  </Label>
                </div>
                <CityAutocomplete
                  value={draft.city}
                  onChange={(v) => patch({ city: v })}
                  placeholder="e.g. Varanasi"
                  showHint={false}
                  minChars={2}
                  className="h-10 rounded-lg bg-white border-slate-300 text-slate-900 text-sm shadow-2xs"
                />
              </div>

              <div className="space-y-1.5">
                <div className="min-h-[20px] flex items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                    <Building2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Tournament Venue</span>
                  </Label>
                  <span className="text-[11px] text-slate-400 font-medium">Optional</span>
                </div>
                <Input
                  value={draft.tournamentVenue || draft.venue}
                  onChange={(e) => patch({ tournamentVenue: e.target.value, venue: e.target.value })}
                  placeholder="e.g. Sigra Stadium"
                  className="h-10 rounded-lg bg-white border border-slate-300 text-slate-900 text-sm shadow-2xs"
                />
              </div>
            </div>
          </div>
        )}

        {/* ════════════════════ STEP 2: SELECT PRODUCT MODULES ════════════════════ */}
        {step.id === "products" && (
          <div className="space-y-2.5" role="radiogroup" aria-label="Select product modules">
            {/* Option 1: Live Auction Only */}
            <button
              type="button"
              role="radio"
              aria-checked={draft.productMode === "auction_only"}
              onClick={() => patch({ productMode: "auction_only" })}
              className={cn(
                "w-full text-left relative flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer",
                draft.productMode === "auction_only"
                  ? "border-2 border-slate-900 bg-slate-50/90 shadow-xs"
                  : "border border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/60 shadow-2xs",
              )}
            >
              <div
                className={cn(
                  "w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 transition-colors",
                  draft.productMode === "auction_only"
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "bg-indigo-50 border-indigo-200 text-indigo-700",
                )}
              >
                <Gavel className="w-5 h-5" aria-hidden />
              </div>
              <div className="flex-1 min-w-0 pr-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm text-slate-900">
                    Live Auction Only
                  </p>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Auction
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Host-controlled player auction console, LED big screen projector view, team owner mobile bidding, and instant purse tracking.
                </p>
              </div>
              {draft.productMode === "auction_only" ? (
                <CheckCircle2 className="w-5 h-5 text-slate-900 shrink-0 mt-0.5" aria-hidden />
              ) : (
                <div className="w-5 h-5 rounded-md border border-slate-300 bg-white shrink-0 mt-0.5" aria-hidden />
              )}
            </button>

            {/* Option 2: Standalone Sports Scoring */}
            <button
              type="button"
              role="radio"
              aria-checked={draft.productMode === "scoring_only"}
              disabled={!sportSupportsScoring}
              onClick={() => {
                if (sportSupportsScoring) patch({ productMode: "scoring_only" });
              }}
              className={cn(
                "w-full text-left relative flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border transition-all",
                sportSupportsScoring ? "cursor-pointer" : "opacity-60 cursor-not-allowed bg-slate-50 border-dashed border-slate-300",
                draft.productMode === "scoring_only"
                  ? "border-2 border-sky-600 bg-sky-50/60 shadow-xs"
                  : sportSupportsScoring
                    ? "border border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/60 shadow-2xs"
                    : "",
              )}
            >
              <div
                className={cn(
                  "w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 transition-colors",
                  draft.productMode === "scoring_only"
                    ? "bg-sky-600 border-sky-600 text-white"
                    : "bg-sky-50 border-sky-200 text-sky-700",
                )}
              >
                <Radio className="w-5 h-5" aria-hidden />
              </div>
              <div className="flex-1 min-w-0 pr-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm text-slate-900">
                    Sports Scoring Only (No Auction)
                  </p>
                  {sportSupportsScoring ? (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-sky-50 text-sky-700 border border-sky-200">
                      Live Ready
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                      Coming Soon
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {sportSupportsScoring
                    ? "Complete match scoring for leagues and tournaments. Live scoring pad, points table, standings, player stats, and public match center."
                    : "Scoring of this sports will come soon. Live match scoring is currently available for Cricket and Badminton."}
                </p>
              </div>
              {draft.productMode === "scoring_only" ? (
                <CheckCircle2 className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" aria-hidden />
              ) : (
                <div className="w-5 h-5 rounded-md border border-slate-300 bg-white shrink-0 mt-0.5" aria-hidden />
              )}
            </button>

            {/* Option 3: Both (Auction + Sports Scoring) */}
            <button
              type="button"
              role="radio"
              aria-checked={draft.productMode === "both"}
              disabled={!sportSupportsScoring}
              onClick={() => {
                if (sportSupportsScoring) patch({ productMode: "both" });
              }}
              className={cn(
                "w-full text-left relative flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border transition-all",
                sportSupportsScoring ? "cursor-pointer" : "opacity-60 cursor-not-allowed bg-slate-50 border-dashed border-slate-300",
                draft.productMode === "both"
                  ? "border-2 border-emerald-600 bg-emerald-50/60 shadow-xs"
                  : sportSupportsScoring
                    ? "border border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/60 shadow-2xs"
                    : "",
              )}
            >
              <div
                className={cn(
                  "w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 transition-colors",
                  draft.productMode === "both"
                    ? "bg-emerald-600 border-emerald-600 text-white"
                    : "bg-emerald-50 border-emerald-200 text-emerald-700",
                )}
              >
                <Layers className="w-5 h-5" aria-hidden />
              </div>
              <div className="flex-1 min-w-0 pr-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-bold text-sm text-slate-900">
                    Both: Auction + Sports Scoring
                  </p>
                  {sportSupportsScoring ? (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Full Suite
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                      Coming Soon
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {sportSupportsScoring
                    ? "Run the player auction first, then seamlessly transition sold squads into tournament fixtures, live match scoring, and leaderboards."
                    : "Scoring of this sports will come soon. Choose Live Auction Only for this sport."}
                </p>
              </div>
              {draft.productMode === "both" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden />
              ) : (
                <div className="w-5 h-5 rounded-md border border-slate-300 bg-white shrink-0 mt-0.5" aria-hidden />
              )}
            </button>
          </div>
        )}

        {/* ════════════════════ STEP 3: CONFIGURE SELECTED PRODUCTS ════════════════════ */}
        {step.id === "configuration" && (
          <div className="space-y-3">
            {/* If Auction is enabled, show Auction Economics */}
            {(draft.productMode === "auction_only" || draft.productMode === "both") && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Coins className="w-4 h-4 text-indigo-600" aria-hidden />
                    <h3 className="font-bold text-sm text-slate-900">Auction Economics</h3>
                  </div>
                  <span className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                    Required for Auction
                  </span>
                </div>

                <div className="space-y-1.5 pb-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                      Auction Units <span className="text-rose-600">*</span>
                    </Label>
                    <span className="text-[11px] text-slate-500">Points (Pt.) default &bull; Rupee (₹) optional</span>
                  </div>
                  <Select
                    value={draft.auctionUnit}
                    onValueChange={(value: AuctionUnit) => patch({ auctionUnit: value })}
                  >
                    <SelectTrigger className="h-10 text-xs bg-white border-slate-300">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AUCTION_UNIT_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">{budgetFieldLabel(draft.auctionUnit)}</Label>
                    <Input
                      type="number"
                      value={draft.basePurse}
                      onChange={(e) => patch({ basePurse: e.target.value })}
                      className="h-10 text-sm font-semibold tabular-nums bg-white"
                    />
                    <IndianAmountHint value={draft.basePurse} unit={draft.auctionUnit} className="text-[10px]" />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">{minValueFieldLabel(draft.auctionUnit)}</Label>
                    <Input
                      type="number"
                      value={draft.minBid}
                      onChange={(e) => patch({ minBid: e.target.value })}
                      className="h-10 text-sm font-semibold tabular-nums bg-white"
                    />
                    <IndianAmountHint value={draft.minBid} unit={draft.auctionUnit} className="text-[10px]" />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">{bidIncrementFieldLabel(draft.auctionUnit)}</Label>
                    <Input
                      type="number"
                      value={draft.bidIncrement}
                      onChange={(e) => patch({ bidIncrement: e.target.value })}
                      className="h-10 text-sm font-semibold tabular-nums bg-white"
                    />
                    <IndianAmountHint value={draft.bidIncrement} unit={draft.auctionUnit} className="text-[10px]" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 items-start">
                  <div className="space-y-1">
                    <div className="min-h-[20px] flex items-center justify-between gap-2">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span>Auction Date</span>
                      </Label>
                      <span className="text-[11px] text-slate-400 font-medium">Optional</span>
                    </div>
                    <Input
                      type="date"
                      value={draft.auctionDate}
                      onChange={(e) => patch({ auctionDate: e.target.value })}
                      className="h-10 text-sm font-medium bg-white tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="min-h-[20px] flex items-center justify-between gap-2">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-500" />
                        <span>Auction Venue</span>
                      </Label>
                      <span className="text-[11px] text-slate-400 font-medium">Optional</span>
                    </div>
                    <Input
                      type="text"
                      value={draft.auctionVenue}
                      onChange={(e) => patch({ auctionVenue: e.target.value })}
                      placeholder="e.g. Hotel Taj Ganges / Online"
                      className="h-10 text-sm font-medium bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* If Scoring is enabled, show Sports Scoring Overview */}
            {(draft.productMode === "scoring_only" || draft.productMode === "both") && (
              <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-sky-600" aria-hidden />
                    <h3 className="font-bold text-sm text-slate-900">Sports Scoring Setup</h3>
                  </div>
                  <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wider bg-sky-100 px-2 py-0.5 rounded-md border border-sky-200">
                    {draft.sportId.toUpperCase()}
                  </span>
                </div>

                {draft.productMode === "scoring_only" && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    No auction economics required. Teams can register complete squads directly, and match fixtures can be scheduled immediately.
                  </p>
                )}

                {draft.productMode === "both" && (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Sold players from the auction will automatically populate team squads for match scoring once the auction concludes.
                  </p>
                )}

                <div className="rounded-lg border border-sky-200/80 bg-white p-3 text-xs space-y-1.5 text-slate-600">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Sparkles className="w-3.5 h-3.5 text-sky-600" aria-hidden />
                    <span>Included Match Capabilities</span>
                  </div>
                  {draft.sportId.toLowerCase() === "cricket" ? (
                    <ul className="space-y-1 text-[11px]">
                      <li className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" /><span>Ball-by-ball digital scoring pad with overs, wickets, boundaries, and extras</span></li>
                      <li className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" /><span>Automated Net Run Rate (NRR) calculation and tournament points table</span></li>
                      <li className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" /><span>Match Center with live spectator updates and player statistics</span></li>
                    </ul>
                  ) : (
                    <ul className="space-y-1 text-[11px]">
                      <li className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" /><span>Standard BWF scoring engine with point-by-point tracking and service rotation</span></li>
                      <li className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" /><span>Category management (Singles, Doubles, Mixed) and court allocation</span></li>
                      <li className="flex items-start gap-1.5"><Check className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" /><span>Tournament draw progression, standings, and player profiles</span></li>
                    </ul>
                  )}
                  <p className="text-[11px] text-slate-500 pt-0.5">
                    Detailed match rules and squad limits can be fine-tuned inside the Match Command Center after creation.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Footer Actions ── */}
      <div className="shrink-0 pt-2.5 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-between items-center gap-2">
        <div className="w-full sm:w-auto">
          {stepIndex > 0 ? (
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto h-10 px-4 rounded-lg font-semibold gap-1.5 cursor-pointer border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
              onClick={goBack}
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
          ) : onCancel ? (
            <button
              type="button"
              className="w-full sm:w-auto h-10 px-4 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              onClick={onCancel}
            >
              Cancel
            </button>
          ) : null}
        </div>

        <div className="w-full sm:w-auto">
          {stepIndex === WIZARD_STEPS.length - 1 ? (
            <button
              type="button"
              className="bw-wizard-btn-primary w-full sm:w-auto h-10 px-6 text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={loading}
              onClick={() => void handleCreate()}
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin text-white" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              )}
              <span>Create Tournament</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              className="bw-wizard-btn-primary w-full sm:w-auto h-10 px-6 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              onClick={goNext}
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
