/**
 * Tournament Setup (Phase 2 host)
 * Route: /tournament/:id/badminton/branding
 *
 * Sections: Identity & Branding · Courts · Rules
 * Legacy /courts and /scoring-format URLs still work.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useRoute, useSearch } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormField, inputClass, HubPageShell, BtnPrimary, BtnSecondary, hubPanelClass } from "@/components/badminton/page-chrome";
import {
  BadmintonIaPageChrome,
} from "@/components/badminton/ia-workflow-chrome";
import { SetupTerm } from "@/components/badminton/setup-guide-panel";
import { badmintonFetch } from "@/lib/badminton-api";
import { toastError, toastSuccess } from "@/lib/badminton-ux";
import { getSponsorsByPriority, parseSponsorLogos, validateSponsorList, type SponsorLogo } from "@/lib/sponsor-logo";
import { SponsorLogosEditor } from "@/components/settings/sponsor-logos-editor";
import { BadmintonSetupTabs } from "@/components/badminton/badminton-subnav-tabs";
import { cn } from "@/lib/utils";
import type { BadmintonBranding, ScoreBoardSponsor } from "@/hooks/use-badminton-branding";
import { VenueMusicSettingsPanel } from "@/components/badminton/venue-music-settings-panel";
import { VenueBannerSettingsPanel } from "@/components/badminton/venue-banner-settings-panel";
import { useGetTournament, getGetTournamentQueryKey } from "@workspace/api-client-react";

const ImageEditorDialog = lazy(() =>
  import("@/components/image-editor-dialog").then((m) => ({ default: m.ImageEditorDialog })),
);
const BadmintonCourtsPanel = lazy(() =>
  import("@/pages/badminton/courts").then((m) => ({ default: m.BadmintonCourtsPanel })),
);
const BadmintonScoringFormatPanel = lazy(() =>
  import("@/pages/badminton/scoring-format").then((m) => ({ default: m.BadmintonScoringFormatPanel })),
);

import { Palette, MonitorPlay, Sparkles, Building2, Trophy, Image as ImageIcon } from "lucide-react";

const COLOR_PRESETS = [
  { name: "Championship Gold", primary: "#FFD700", accent: "#2A3566" },
  { name: "BWF Emerald", primary: "#10B981", accent: "#0F291E" },
  { name: "Electric Cyan", primary: "#06B6D4", accent: "#0B2238" },
  { name: "Crimson Pro", primary: "#EF4444", accent: "#2A0E14" },
  { name: "Royal Sapphire", primary: "#3B82F6", accent: "#0D2149" },
  { name: "Sunset Amber", primary: "#F59E0B", accent: "#2D1D0B" },
];

const SETUP_SECTIONS = ["identity", "courts", "rules"] as const;
type SetupSection = (typeof SETUP_SECTIONS)[number];

function parseSetupSection(search: string): SetupSection {
  const raw = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("section");
  if (raw === "courts" || raw === "rules" || raw === "branding" || raw === "identity") {
    return raw === "branding" ? "identity" : raw === "identity" ? "identity" : raw;
  }
  return "identity";
}

const EMPTY_SCOREBOARD_SPONSOR: ScoreBoardSponsor = {
  logoUrl: null,
  name: null,
  title: null,
};

function scoreBoardSponsorPayload(sponsor: ScoreBoardSponsor): ScoreBoardSponsor | null {
  const logoUrl = sponsor.logoUrl?.trim() || null;
  const logoPublicId = sponsor.logoPublicId?.trim() || null;
  const name = sponsor.name?.trim() || null;
  const title = sponsor.title?.trim() || null;
  if (!logoUrl && !name && !title) return null;
  return { logoUrl, logoPublicId, name, title };
}

type BrandingFormState = {
  displayName: string;
  logoUrl: string;
  logoPublicId: string;
  venue: string;
  organizerName: string;
  primaryColor: string;
  accentColor: string;
};

function brandingFromApi(branding: BadmintonBranding): {
  form: BrandingFormState;
  sponsorLogos: SponsorLogo[];
  scoreBoardSponsor: ScoreBoardSponsor;
} {
  return {
    form: {
      displayName: branding.displayName,
      logoUrl: branding.logoUrl ?? "",
      logoPublicId: "",
      venue: branding.venue ?? "",
      organizerName: branding.organizerName ?? "",
      primaryColor: branding.primaryColor,
      accentColor: branding.accentColor,
    },
    sponsorLogos: getSponsorsByPriority(parseSponsorLogos(branding.sponsorLogos)),
    scoreBoardSponsor: branding.scoreBoardSponsor ?? EMPTY_SCOREBOARD_SPONSOR,
  };
}

function buildBrandingPatchPayload(
  form: BrandingFormState,
  sponsorLogos: SponsorLogo[],
  scoreBoardSponsor: ScoreBoardSponsor,
) {
  return {
    displayName: form.displayName.trim(),
    logoUrl: form.logoUrl.trim() || null,
    logoPublicId: form.logoPublicId.trim() || null,
    sponsorLogos: JSON.stringify(
      sponsorLogos
        .filter((l) => l.url && l.url.trim())
        .map((l, idx) => ({
          url: l.url.trim(),
          publicId: l.publicId?.trim() || null,
          name: l.name?.trim() || "",
          type: l.type?.trim() || "",
          isTitleSponsor: Boolean(l.isTitleSponsor),
          isCoSponsor: Boolean(l.isCoSponsor),
          isLiveStreamingPartner: Boolean(l.isLiveStreamingPartner),
          priorityType: l.priorityType || undefined,
          sponsorPriority: l.sponsorPriority ?? idx,
          priority: (l as unknown as { priority?: number }).priority ?? idx,
          websiteUrl: l.websiteUrl?.trim() || undefined,
        })),
    ),
    venue: form.venue.trim() || null,
    organizerName: form.organizerName.trim() || null,
    primaryColor: form.primaryColor,
    accentColor: form.accentColor,
    scoreBoardSponsor: scoreBoardSponsorPayload(scoreBoardSponsor),
  };
}

function brandingPayloadSignature(
  form: BrandingFormState,
  sponsorLogos: SponsorLogo[],
  scoreBoardSponsor: ScoreBoardSponsor,
): string {
  return JSON.stringify(buildBrandingPatchPayload(form, sponsorLogos, scoreBoardSponsor));
}

function applyBrandingState(
  branding: BadmintonBranding,
  setters: {
    setForm: (form: BrandingFormState) => void;
    setSponsorLogos: (logos: SponsorLogo[]) => void;
    setScoreBoardSponsor: (sponsor: ScoreBoardSponsor) => void;
    lastSavedPayloadRef: MutableRefObject<string>;
  },
) {
  const next = brandingFromApi(branding);
  setters.setForm(next.form);
  setters.setSponsorLogos(next.sponsorLogos);
  setters.setScoreBoardSponsor(next.scoreBoardSponsor);
  setters.lastSavedPayloadRef.current = brandingPayloadSignature(
    next.form,
    next.sponsorLogos,
    next.scoreBoardSponsor,
  );
}

export default function BadmintonBrandingPage() {
  const [, params] = useRoute("/tournament/:id/badminton/branding");
  const search = useSearch();
  const tournamentId = parseInt(params?.id ?? "0");
  const qc = useQueryClient();
  const section = useMemo(() => parseSetupSection(search), [search]);

  const { data: branding, isLoading } = useQuery<BadmintonBranding>({
    queryKey: ["badminton-branding", tournamentId],
    queryFn: () => badmintonFetch(tournamentId, `/branding`),
    enabled: !!tournamentId,
  });

  const { data: tournament } = useGetTournament(tournamentId, {
    query: { queryKey: getGetTournamentQueryKey(tournamentId), enabled: !!tournamentId },
  });

  const [form, setForm] = useState({
    displayName: "",
    logoUrl: "",
    logoPublicId: "",
    venue: "",
    organizerName: "",
    primaryColor: "#FFD700",
    accentColor: "#2A3566",
  });
  const [sponsorLogos, setSponsorLogos] = useState<SponsorLogo[]>([]);
  const [scoreBoardSponsor, setScoreBoardSponsor] = useState<ScoreBoardSponsor>(EMPTY_SCOREBOARD_SPONSOR);
  const [logoEditorOpen, setLogoEditorOpen] = useState(false);
  const [scoreBoardLogoEditorOpen, setScoreBoardLogoEditorOpen] = useState(false);
  const [sponsorUploadIdx, setSponsorUploadIdx] = useState<number | "new" | null>(null);
  const [saveError, setSaveError] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const [importMessage, setImportMessage] = useState("");

  const hydratedTournamentRef = useRef(0);
  const autoSaveReadyRef = useRef(false);
  const lastSavedPayloadRef = useRef("");
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifySaveToastRef = useRef(false);

  const importBrandingMutation = useMutation({
    mutationFn: () =>
      badmintonFetch<BadmintonBranding>(tournamentId, `/import-tournament-branding`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: (data) => {
      applyBrandingState(data, {
        setForm,
        setSponsorLogos,
        setScoreBoardSponsor,
        lastSavedPayloadRef,
      });
      hydratedTournamentRef.current = tournamentId;
      qc.setQueryData(["badminton-branding", tournamentId], data);
      setImportMessage("Tournament branding imported. Edit badminton sponsors below without changing tournament settings.");
      setSaveError("");
      toastSuccess("Branding imported");
    },
    onError: (e: Error) => setImportMessage(e.message),
  });

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (savedFlashTimerRef.current) clearTimeout(savedFlashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    hydratedTournamentRef.current = 0;
    autoSaveReadyRef.current = false;
  }, [tournamentId]);

  useEffect(() => {
    if (!branding || !tournamentId) return;
    if (hydratedTournamentRef.current === tournamentId) return;

    const next = brandingFromApi(branding);
    setForm(next.form);
    setSponsorLogos(next.sponsorLogos);
    setScoreBoardSponsor(next.scoreBoardSponsor);
    lastSavedPayloadRef.current = brandingPayloadSignature(
      next.form,
      next.sponsorLogos,
      next.scoreBoardSponsor,
    );
    hydratedTournamentRef.current = tournamentId;
    autoSaveReadyRef.current = false;
    const timer = window.setTimeout(() => {
      autoSaveReadyRef.current = true;
    }, 150);
    return () => window.clearTimeout(timer);
  }, [branding, tournamentId]);

  const saveMutation = useMutation({
    mutationFn: async (payload: ReturnType<typeof buildBrandingPatchPayload>) => {
      return badmintonFetch<BadmintonBranding>(tournamentId, `/branding`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (data, variables) => {
      qc.setQueryData(["badminton-branding", tournamentId], data);
      lastSavedPayloadRef.current = JSON.stringify(variables);
      setSaveError("");
      setJustSaved(true);
      if (savedFlashTimerRef.current) clearTimeout(savedFlashTimerRef.current);
      savedFlashTimerRef.current = setTimeout(() => setJustSaved(false), 2500);
      if (notifySaveToastRef.current) {
        notifySaveToastRef.current = false;
        toastSuccess("Branding saved");
      }
    },
    onError: (e: Error) => {
      notifySaveToastRef.current = false;
      setJustSaved(false);
      setSaveError(e.message);
    },
  });

  const saveMutationRef = useRef(saveMutation);
  saveMutationRef.current = saveMutation;

  const persistBranding = useCallback(
    (immediate = false) => {
      if (!tournamentId) return;
      if (!form.displayName.trim()) {
        setSaveError("Tournament name is required");
        return;
      }
      const filtered = sponsorLogos.filter((l) => l.url.trim());
      const sponsorValidation = validateSponsorList(filtered);
      if (!sponsorValidation.ok) {
        setSaveError(sponsorValidation.error);
        return;
      }
      const payload = buildBrandingPatchPayload(form, sponsorLogos, scoreBoardSponsor);
      const signature = JSON.stringify(payload);
      if (signature === lastSavedPayloadRef.current) {
        if (immediate) {
          setJustSaved(true);
          if (savedFlashTimerRef.current) clearTimeout(savedFlashTimerRef.current);
          savedFlashTimerRef.current = setTimeout(() => setJustSaved(false), 2500);
          toastSuccess("Branding saved", "Already up to date.");
        }
        return;
      }

      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      notifySaveToastRef.current = immediate;
      const run = () => {
        lastSavedPayloadRef.current = signature;
        saveMutationRef.current.mutate(payload);
      };
      if (immediate) {
        run();
        return;
      }
      autoSaveTimerRef.current = setTimeout(run, 800);
    },
    [form, sponsorLogos, scoreBoardSponsor, tournamentId],
  );

  useEffect(() => {
    if (!autoSaveReadyRef.current || !tournamentId) return;
    persistBranding();
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [form, sponsorLogos, scoreBoardSponsor, tournamentId]);

  async function handleSponsorUpload(file: File | File[], idx: number | "new") {
    const files = Array.isArray(file) ? file : [file];
    if (idx !== "new" && files.length !== 1) return;

    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) {
        toastError("Each image must be under 5 MB", "Upload blocked");
        return;
      }
      if (!f.type.startsWith("image/")) {
        toastError("Please choose JPG, PNG, or WEBP images", "Upload blocked");
        return;
      }
    }

    setSponsorUploadIdx(idx);
    try {
      const uploadOne = async (f: File) => {
        const fd = new FormData();
        fd.append("file", f);
        const r = await fetch("/api/upload", { method: "POST", credentials: "include", body: fd });
        if (!r.ok) throw new Error("Upload failed");
        const data = (await r.json()) as { url?: string };
        if (!data.url) throw new Error("Upload failed");
        return { url: data.url, name: "", type: "" };
      };

      if (idx === "new") {
        const results = await Promise.allSettled(files.map(uploadOne));
        const uploaded = results
          .filter((r): r is PromiseFulfilledResult<{ url: string; name: string; type: string }> => r.status === "fulfilled")
          .map(r => r.value);
        if (uploaded.length > 0) {
          setSponsorLogos(prev => [...prev, ...uploaded]);
          toastSuccess(
            uploaded.length === 1 ? "Sponsor logo uploaded" : `${uploaded.length} logos uploaded`,
          );
        }
        if (uploaded.length < files.length) {
          toastError(
            uploaded.length === 0
              ? "Sponsor logo upload failed"
              : `${uploaded.length} of ${files.length} logos uploaded. Some files failed.`,
            "Upload incomplete",
          );
        }
      } else {
        const uploaded = await uploadOne(files[0]);
        setSponsorLogos(prev => prev.map((l, i) => (i === idx ? { ...l, url: uploaded.url } : l)));
        toastSuccess("Sponsor logo updated");
      }
    } catch (e) {
      toastError(e, "Sponsor logo upload failed");
    } finally {
      setSponsorUploadIdx(null);
    }
  }

  return (
    <HubPageShell tournamentId={tournamentId}>
      <BadmintonIaPageChrome
        tournamentId={tournamentId}
        stepId="setup"
        tabs={
          <BadmintonSetupTabs
            tournamentId={tournamentId}
            activeSection={section}
          />
        }
        titleOverride={
          section === "courts"
            ? "Courts"
            : section === "rules"
              ? "Rules"
              : "Identity & Branding"
        }
        purposeOverride={
          section === "courts"
            ? "Define the playing areas used for this tournament."
            : section === "rules"
              ? "Set the default scoring rules every match will use."
              : "Create the identity of your tournament before anyone arrives."
        }
        taskOverride={
          section === "courts"
            ? "Add at least one court so matches have a place to play."
            : section === "rules"
              ? "Choose a format or customize games, points, and win-by rules."
              : "Set name, venue, branding, and sponsors for displays."
        }
        headerActions={
          section === "identity" ? (
            <div className="flex flex-col items-end gap-1">
              <BtnPrimary
                onClick={() => persistBranding(true)}
                disabled={saveMutation.isPending || isLoading || !form.displayName.trim()}
              >
                {saveMutation.isPending ? "Saving…" : justSaved ? "Saved" : "Save Details"}
              </BtnPrimary>
              <p
                className={cn(
                  "text-xs",
                  saveError
                    ? "text-destructive"
                    : justSaved
                      ? "text-emerald-600 dark:text-emerald-400 font-medium"
                      : "text-muted-foreground",
                )}
              >
                {saveError
                  ? saveError
                  : saveMutation.isPending
                    ? "Saving changes…"
                    : justSaved
                      ? "All changes saved"
                      : "Changes save automatically"}
              </p>
            </div>
          ) : undefined
        }
      >
      <div className="max-w-7xl mx-auto px-6 py-6 space-y-8">
        {section === "courts" ? (
          <Suspense fallback={<div className="h-80 rounded-xl bg-muted animate-pulse" />}>
            <BadmintonCourtsPanel tournamentId={tournamentId} />
          </Suspense>
        ) : null}

        {section === "rules" ? (
          <Suspense fallback={<div className="h-80 rounded-xl bg-muted animate-pulse" />}>
            <BadmintonScoringFormatPanel tournamentId={tournamentId} />
          </Suspense>
        ) : null}

        {section === "identity" && isLoading ? (
          <div className="h-80 rounded-xl bg-muted animate-pulse" />
        ) : null}

        {section === "identity" && !isLoading ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Branding form */}
            <section className={cn(hubPanelClass, "space-y-5")}>
              <div>
                <h2 className="text-foreground font-display font-bold text-lg flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-primary" />
                  Tournament Identity
                </h2>
                <p className="text-muted-foreground text-sm mt-0.5">
                  Name, venue, and organizer used on scoreboards, TV overlays, and printed draws.
                </p>
              </div>

              <FormField label="Tournament Name" required htmlFor="branding-display-name">
                <input
                  id="branding-display-name"
                  required
                  aria-required="true"
                  value={form.displayName}
                  onChange={(e) => {
                    setForm((f) => ({ ...f, displayName: e.target.value }));
                    if (saveError === "Tournament name is required" && e.target.value.trim()) {
                      setSaveError("");
                    }
                  }}
                  placeholder="Summer Open 2026"
                  className={inputClass}
                />
              </FormField>
              <SetupTerm
                term="Tournament Name"
                meaning="required — shown on scoreboards, displays, and broadcasts."
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Venue">
                  <input
                    value={form.venue}
                    onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                    placeholder="City Sports Complex"
                    className={inputClass}
                  />
                </FormField>
                <FormField label="Organizer Name">
                  <input
                    value={form.organizerName}
                    onChange={(e) => setForm((f) => ({ ...f, organizerName: e.target.value }))}
                    placeholder="ABC Sports Association"
                    className={inputClass}
                  />
                </FormField>
              </div>

              <FormField label="Tournament Logo">
                <div className="flex items-center gap-4">
                  {form.logoUrl ? (
                    <img
                      src={form.logoUrl}
                      alt={form.displayName?.trim() ? `${form.displayName} logo` : "Tournament logo"}
                      className="w-16 h-16 rounded-xl object-contain bg-white/5 border border-white/10"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-white/30 text-xs">
                      No logo
                    </div>
                  )}
                  <div className="flex gap-2">
                    <BtnSecondary type="button" onClick={() => setLogoEditorOpen(true)}>
                      {form.logoUrl ? "Change Logo" : "Upload Logo"}
                    </BtnSecondary>
                    {form.logoUrl && (
                      <BtnSecondary type="button" onClick={() => setForm((f) => ({ ...f, logoUrl: "", logoPublicId: "" }))}>
                        Remove
                      </BtnSecondary>
                    )}
                  </div>
                </div>
              </FormField>

              {saveError && <p className="text-red-400 text-sm">{saveError}</p>}
            </section>

            {/* Broadcast & Theme Colors + Live Scoreboard Preview */}
            <section className={cn(hubPanelClass, "space-y-5")}>
              <div>
                <h2 className="text-foreground font-display font-bold text-lg flex items-center gap-2">
                  <Palette className="w-5 h-5 text-primary" />
                  Scoreboard & Broadcast Theme
                </h2>
                <p className="text-muted-foreground text-sm mt-0.5">
                  Colors applied to court LED scoreboards, spectator screens, and stream overlays.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <FormField label="Primary / Brand Color">
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={form.primaryColor}
                      onChange={(e) => setForm((f) => ({ ...f, primaryColor: e.target.value }))}
                      className="w-11 h-10 rounded-lg cursor-pointer bg-transparent border border-border p-1"
                    />
                    <span className="font-mono text-xs uppercase text-muted-foreground tracking-wider">{form.primaryColor}</span>
                  </div>
                </FormField>
                <FormField label="Accent / Court Color">
                  <div className="flex items-center gap-3">
                    <input
                      type="color"
                      value={form.accentColor}
                      onChange={(e) => setForm((f) => ({ ...f, accentColor: e.target.value }))}
                      className="w-11 h-10 rounded-lg cursor-pointer bg-transparent border border-border p-1"
                    />
                    <span className="font-mono text-xs uppercase text-muted-foreground tracking-wider">{form.accentColor}</span>
                  </div>
                </FormField>
              </div>

              {/* Color Preset Palette Quick-Pick */}
              <div>
                <span className="text-xs font-medium text-muted-foreground block mb-2">Preset Palettes</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {COLOR_PRESETS.map((preset) => {
                    const isSelected = form.primaryColor.toLowerCase() === preset.primary.toLowerCase() && form.accentColor.toLowerCase() === preset.accent.toLowerCase();
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, primaryColor: preset.primary, accentColor: preset.accent }))}
                        className={cn(
                          "flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs text-left transition-all",
                          isSelected
                            ? "border-primary bg-primary/10 text-foreground font-semibold"
                            : "border-border/60 hover:border-border bg-card/40 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <div className="flex items-center -space-x-1">
                          <span className="w-3.5 h-3.5 rounded-full border border-black/30 shadow-sm" style={{ backgroundColor: preset.primary }} />
                          <span className="w-3.5 h-3.5 rounded-full border border-black/30 shadow-sm" style={{ backgroundColor: preset.accent }} />
                        </div>
                        <span className="truncate">{preset.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Live Scoreboard Preview */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <MonitorPlay className="w-3.5 h-3.5 text-primary" />
                    Live Scoreboard Simulation
                  </span>
                  <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    Court 1 Live
                  </span>
                </div>
                <div
                  className="rounded-xl border border-border/80 p-3.5 shadow-xl relative overflow-hidden"
                  style={{
                    backgroundColor: form.accentColor || "#0B1528",
                  }}
                >
                  <div className="flex items-center justify-between pb-2 border-b border-white/10 text-xs">
                    <div className="flex items-center gap-2">
                      {form.logoUrl ? (
                        <img src={form.logoUrl} alt="" className="w-5 h-5 rounded object-contain bg-white/10" />
                      ) : (
                        <div className="w-5 h-5 rounded bg-white/10 flex items-center justify-center text-[10px] font-bold text-white/60">
                          {form.displayName?.charAt(0) || "T"}
                        </div>
                      )}
                      <span className="font-bold text-white truncate max-w-[140px] text-[11px]">
                        {form.displayName || "Tournament Name"}
                      </span>
                    </div>
                    {scoreBoardSponsor.logoUrl ? (
                      <div className="flex items-center gap-1.5 bg-black/40 px-2 py-0.5 rounded-md border border-white/10">
                        <span className="text-[9px] text-white/60 uppercase tracking-wider">{scoreBoardSponsor.title || "Partner"}</span>
                        <img src={scoreBoardSponsor.logoUrl} alt="" className="h-3.5 object-contain" />
                      </div>
                    ) : null}
                  </div>

                  <div className="pt-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between bg-black/30 rounded-lg px-2.5 py-1.5 border border-white/5">
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: form.primaryColor }} />
                        <span className="text-white font-medium">Viktor Axelsen</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-white/60 font-mono text-[11px]">1</span>
                        <span
                          className="font-mono font-black text-sm px-2 py-0.5 rounded"
                          style={{ backgroundColor: form.primaryColor, color: "#000" }}
                        >
                          21
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between bg-black/20 rounded-lg px-2.5 py-1.5 border border-white/5">
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-transparent" />
                        <span className="text-white/80 font-medium">Lee Zii Jia</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-white/60 font-mono text-[11px]">0</span>
                        <span className="font-mono font-bold text-sm px-2 py-0.5 rounded text-white/90">
                          19
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Scoreboard partner — full width */}
            <section className={cn(hubPanelClass, "space-y-5 lg:col-span-2 border-primary/20")}>
              <div>
                <h2 className="text-foreground font-display font-bold text-lg flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-amber-400" />
                  Scoreboard Partner & Broadcast Title
                </h2>
                <p className="text-muted-foreground text-sm mt-1">
                  Optional partner branding shown prominently on live LED scoreboards and streaming overlays.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField label="Title (e.g. Official Scoreboard Partner)">
                  <input
                    value={scoreBoardSponsor.title ?? ""}
                    onChange={(e) =>
                      setScoreBoardSponsor((s) => ({ ...s, title: e.target.value || null }))
                    }
                    placeholder="Official Scoreboard Partner"
                    className={inputClass}
                  />
                </FormField>

                <FormField label="Sponsor Name">
                  <input
                    value={scoreBoardSponsor.name ?? ""}
                    onChange={(e) =>
                      setScoreBoardSponsor((s) => ({ ...s, name: e.target.value || null }))
                    }
                    placeholder="Acme Sports Ltd."
                    className={inputClass}
                  />
                </FormField>
              </div>

              <FormField label="Sponsor Logo">
                <div className="flex items-center gap-4">
                  {scoreBoardSponsor.logoUrl ? (
                    <img
                      src={scoreBoardSponsor.logoUrl}
                      alt={scoreBoardSponsor.name?.trim() || "Scoreboard sponsor logo"}
                      className="w-20 h-20 rounded-xl object-contain bg-white p-2 border border-[#ffd700]/30 shadow-md"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-white/5 border border-dashed border-[#ffd700]/25 flex items-center justify-center text-white/30 text-xs">
                      No logo
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <BtnSecondary type="button" onClick={() => setScoreBoardLogoEditorOpen(true)}>
                      {scoreBoardSponsor.logoUrl ? "Change Logo" : "Upload Logo"}
                    </BtnSecondary>
                    {scoreBoardSponsor.logoUrl && (
                      <BtnSecondary type="button" onClick={() => setScoreBoardSponsor((s) => ({ ...s, logoUrl: null, logoPublicId: null }))}>
                        Remove
                      </BtnSecondary>
                    )}
                  </div>
                </div>
              </FormField>

              {scoreBoardSponsor.logoUrl || scoreBoardSponsor.name || scoreBoardSponsor.title ? (
                <button
                  type="button"
                  onClick={() => setScoreBoardSponsor(EMPTY_SCOREBOARD_SPONSOR)}
                  className="text-white/40 hover:text-white/60 text-xs underline"
                >
                  Clear scoreboard partner
                </button>
              ) : null}
            </section>

            {/* Full-width Tournament & LED Sponsors Section */}
            <section className={cn(hubPanelClass, "space-y-5 lg:col-span-2")}>
              <div>
                <h2 className="text-foreground font-display font-bold text-lg flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-primary" />
                  Tournament & LED Court Sponsors
                </h2>
                <p className="text-muted-foreground text-sm mt-0.5">
                  Logos configured here rotate across court perimeter boards, stream ticker reels, and official PDFs.
                </p>
              </div>

              <SponsorLogosEditor
                logos={sponsorLogos}
                onChange={setSponsorLogos}
                onUploadFile={handleSponsorUpload}
                uploadingIdx={sponsorUploadIdx}
              />
              <p className="text-muted-foreground text-xs mt-2">
                Used on badminton LED and OBS only — changes here do not alter auction panel sponsors.
              </p>
            </section>

            <div className="lg:col-span-2">
              <VenueMusicSettingsPanel
                tournamentId={tournamentId}
                branding={branding}
                auctionEnabled={tournament?.auctionEnabled}
                scoringEnabled={tournament?.scoringEnabled}
              />
            </div>

            <div className="lg:col-span-2">
              <VenueBannerSettingsPanel
                tournamentId={tournamentId}
                branding={branding}
                auctionEnabled={tournament?.auctionEnabled}
                scoringEnabled={tournament?.scoringEnabled}
              />
            </div>

            {/* Import tournament branding into badminton display */}
            <section className={cn(hubPanelClass, "space-y-5 lg:col-span-2")}>
              <div>
                <h2 className="text-foreground font-display font-bold text-lg">Import tournament branding</h2>
                <p className="text-muted-foreground text-sm mt-0.5">
                  Pull this tournament&apos;s logo, venue, organizer, and sponsor logos into LED/OBS branding.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <BtnSecondary
                  type="button"
                  onClick={() => {
                    setImportMessage("");
                    importBrandingMutation.mutate();
                  }}
                  disabled={importBrandingMutation.isPending || isLoading}
                >
                  {importBrandingMutation.isPending ? "Importing…" : "Import branding"}
                </BtnSecondary>
              </div>

              <p className="text-muted-foreground text-xs leading-relaxed">
                Uses this tournament only — not another event. Sponsor logos copy into badminton storage; existing panel sponsors stay unchanged.
              </p>

              {importMessage && (
                <p className={cn(
                  "text-sm",
                  importMessage.toLowerCase().includes("fail") ||
                    importMessage.toLowerCase().includes("error") ||
                    importMessage.toLowerCase().includes("invalid")
                    ? "text-amber-400"
                    : "text-green-400",
                )}>
                  {importMessage}
                </p>
              )}
            </section>
            </div>
          </>
        ) : null}
      </div>

      {logoEditorOpen || scoreBoardLogoEditorOpen ? (
        <Suspense fallback={null}>
          {logoEditorOpen ? (
            <ImageEditorDialog
              open={logoEditorOpen}
              onClose={() => setLogoEditorOpen(false)}
              initialUrl={form.logoUrl || undefined}
              aspect={1}
              title="Tournament Logo"
              onSave={(upload) => {
                setForm((f) => ({ ...f, logoUrl: upload.url, logoPublicId: upload.publicId }));
                setLogoEditorOpen(false);
              }}
            />
          ) : null}
          {scoreBoardLogoEditorOpen ? (
            <ImageEditorDialog
              open={scoreBoardLogoEditorOpen}
              onClose={() => setScoreBoardLogoEditorOpen(false)}
              initialUrl={scoreBoardSponsor.logoUrl ?? undefined}
              aspect={1}
              title="Scoreboard Sponsor Logo"
              onSave={(upload) => {
                setScoreBoardSponsor((s) => ({
                  ...s,
                  logoUrl: upload.url,
                  logoPublicId: upload.publicId,
                }));
                setScoreBoardLogoEditorOpen(false);
              }}
            />
          ) : null}
        </Suspense>
      ) : null}
      </BadmintonIaPageChrome>
    </HubPageShell>
  );
}
