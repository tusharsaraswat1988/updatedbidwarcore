import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  useCricketConfig,
  getCapabilityDefaultsForRole,
  validateCricketClassificationInput,
} from "@/hooks/use-cricket-config";
import { CricketClassificationFields, type CricketCapabilityKey } from "@/components/cricket/cricket-classification-fields";
import { useRoute } from "wouter";
import "@/styles/registration-experience.css";
import { useBranding } from "@/hooks/use-branding";
import type { RegistrationStatus, Tournament } from "@workspace/api-client-react";
import { normalizeRegistrationCode } from "@workspace/api-base/registration-url";
import { FullscreenLayout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle2, User, MessageSquare, Loader2, Upload, Pencil, X, ShieldCheck, Flag } from "lucide-react";
import {
  PlayerIdentityVerificationPanel,
  type IdentityState,
} from "@/components/identity/player-identity-verification-panel";
import { ReportIdentityDialog } from "@/components/identity/report-identity-dialog";
import { ImageEditorDialog } from "@/components/image-editor-dialog";
import {
  PLAYER_PHOTO_ASPECT,
  PLAYER_PHOTO_EXPORT_MAX_MB,
  PLAYER_PHOTO_WIDTH,
} from "@/lib/player-photo";
import { parseIndianMobile, sanitizeMobileInput, mobilesMatch } from "@workspace/api-base/mobile";
import { parseOptionalEmail } from "@workspace/api-base/email";
import { CityAutocomplete } from "@/components/city-autocomplete";
import { JerseySizeSelect } from "@/components/jersey-size-select";
import { LowerSizeSelect } from "@/components/lower-size-select";
import { PlayerGenderSelect } from "@/components/player-gender-select";
import type { JerseySize } from "@workspace/api-base/jersey-size";
import type { LowerSize } from "@workspace/api-base/lower-size";
import { RegistrationPaymentFormSection } from "@/components/registration-payment/registration-payment-form-section";
import { RegistrationPageHeader, type RegistrationHeaderFact } from "@/components/registration-page-header";
import { RegistrationPlatformBar } from "@/components/registration/registration-platform-bar";
import { RegLabel, RegNotice, RegSection, registrationSelectContentClass } from "@/components/registration/registration-chrome";
import {
  changedAutofillFieldIds,
  changedSpecFieldIds,
  mergeGlobalProfile,
  mergeTournamentProfile,
  projectSpecSelections,
} from "@/lib/registration-autofill";
import { PoweredByBidWarLink } from "@/components/powered-by-bidwar-link";
import type { PaymentVerificationMethod } from "@workspace/api-base/registration-payment";
import { parseRegistrationDeclarationPoints } from "@workspace/api-base/registration-declaration";
import {
  parsePlayerRegistrationMode,
  resolveEffectivePlayerRegistrationMode,
  publicRegistrationCategoryIdPayload,
  shouldShowPublicCategorySelect,
  type RegistrationCategoryMode,
} from "@workspace/api-base/player-registration-mode";
import {
  buildRegistrationFieldVisibility,
  buildRegistrationFieldRequirements,
  type RegistrationFieldsConfig,
  type RegistrationConfigurableFieldKey,
  type RegistrationOptionalFieldKey,
  type RegistrationCustomQuestion,
} from "@workspace/api-base/registration-fields";
import {
  applySpecificationsToSelections,
  buildSpecificationsPayload,
} from "@/lib/player-specifications";
import { getSportCapabilities } from "@/lib/sport-capabilities";
import { formatTimeLabel } from "@/components/ui/time-picker";
import { formatIndianRupee, normalizeAuctionUnit } from "@/lib/format";

/** Format YYYY-MM-DD as readable local date (e.g. "21 Aug 2026") without timezone shifting. */
function formatReadableDate(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return trimmed;
  try {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
}

function formatAuctionDateTimeForDisplay(
  auctionDate: string | null | undefined,
  auctionTime: string | null | undefined,
): string {
  const datePart = formatReadableDate(auctionDate);
  const timePart = auctionTime?.trim() ? formatTimeLabel(auctionTime.trim()) : "";
  if (datePart && timePart) return `${datePart} at ${timePart}`;
  return datePart || timePart;
}

function formatMatchDatesForDisplay(matchDates: string | null | undefined): string {
  if (!matchDates?.trim()) return "";
  return matchDates
    .split(",")
    .map((part) => formatReadableDate(part))
    .filter(Boolean)
    .join(", ");
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface SportRole { id: number; sportId: number; roleName: string; displayOrder: number; }
interface SpecOption { id: number; groupId: number; optionName: string; displayOrder: number; }
interface SpecGroup { id: number; roleId: number; groupName: string; displayOrder: number; optional: boolean; options: SpecOption[]; }
interface GlobalPlayerLookup {
  id: number;
  name: string;
  mobileNumber: string | null;
  email?: string | null;
  city: string | null;
  age: number | null;
  gender?: string | null;
  role: string | null;
  photoUrl: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  specialization: string | null;
  specifications?: { specGroupId: number; groupName?: string; value: string }[];
  jerseyNumber?: string | null;
  jerseySize?: string | null;
  lowerSize?: string | null;
  achievements?: string | null;
  cricheroUrl?: string | null;
  availabilityDates?: string | null;
  categoryId?: number | null;
  teamId?: number | null;
  appearanceCount?: number;
}

// ─── Hooks ────────────────────────────────────────────────────────────────────
function useSportRoles(sportSlug: string | undefined) {
  const [roles, setRoles] = useState<SportRole[]>([]);
  useEffect(() => {
    if (!sportSlug) return;
    fetch(`/api/sports/by-slug/${encodeURIComponent(sportSlug)}/roles`)
      .then(r => r.json())
      .then((d: SportRole[]) => setRoles(d))
      .catch(() => {});
  }, [sportSlug]);
  return roles;
}

function useRoleSpecs(roleId: number | undefined) {
  const [specs, setSpecs] = useState<SpecGroup[]>([]);
  const [specsRoleId, setSpecsRoleId] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (!roleId) {
      setSpecs([]);
      setSpecsRoleId(undefined);
      return;
    }
    fetch(`/api/sports/roles/${roleId}/specs`)
      .then(r => r.json())
      .then((d: SpecGroup[]) => {
        setSpecs(d);
        setSpecsRoleId(roleId);
      })
      .catch(() => {
        setSpecs([]);
        setSpecsRoleId(roleId);
      });
  }, [roleId]);
  return { specs, specsRoleId };
}

function RegistrationFrame({
  children,
  wide = false,
  center = false,
  registrationState,
}: {
  children: React.ReactNode;
  wide?: boolean;
  center?: boolean;
  registrationState?: "open" | "closed";
}) {
  return (
    <FullscreenLayout className="registration-experience" backdrop={false}>
      <RegistrationPlatformBar registrationState={registrationState} />
      <div className={`reg-shell${wide ? " reg-shell--wide" : ""}${center ? " reg-shell--center" : ""}`}>
        {children}
        <footer className="reg-footer">
          <PoweredByBidWarLink variant="footer" />
        </footer>
      </div>
    </FullscreenLayout>
  );
}

export default function PlayerRegister() {
  const [, params] = useRoute("/register/:code");
  const registrationCode = params?.code ? normalizeRegistrationCode(params.code) : "";
  const { brandName } = useBranding();
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState<string | null>(null);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [status, setStatus] = useState<RegistrationStatus | null>(null);
  const [registerPending, setRegisterPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [waConsent, setWaConsent] = useState(false);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [waLink, setWaLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [emailError, setEmailError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [customAnswers, setCustomAnswers] = useState<Record<string, any>>({});

  // Mobile lookup state (Phase 5)
  const [mobileLookedUp, setMobileLookedUp] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [foundProfile, setFoundProfile] = useState<GlobalPlayerLookup | null>(null);
  const [existingRegistration, setExistingRegistration] = useState<GlobalPlayerLookup | null>(null);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [playerUpdateToken, setPlayerUpdateToken] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpInfo, setOtpInfo] = useState<string | null>(null);
  const [registrationUpdated, setRegistrationUpdated] = useState(false);
  const [identityState, setIdentityState] = useState<IdentityState | null>(null);
  const [identityAuthenticated, setIdentityAuthenticated] = useState(false);
  const [signupOtpChallengeToken, setSignupOtpChallengeToken] = useState<string | null>(null);
  const [signupPin, setSignupPin] = useState("");
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportDefaultCategory, setReportDefaultCategory] = useState("incorrect_profile");
  const [photoEditorOpen, setPhotoEditorOpen] = useState(false);
  const mobileDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const photoFieldRef = useRef<HTMLDivElement>(null);
  const errorNoticeRef = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState({
    name: "",
    mobileNumber: "",
    email: "",
    city: "",
    role: "",
    age: "",
    gender: "",
    jerseyNumber: "",
    jerseySize: "" as JerseySize | "",
    lowerSize: "" as LowerSize | "",
    achievements: "",
    availabilityDates: "",
    cricheroUrl: "",
    photoUrl: "",
    photoPublicId: "",
    battingStyle: "",
    bowlingStyle: "",
    specialization: "",
    canBat: null as boolean | null,
    canBowl: null as boolean | null,
    canKeep: null as boolean | null,
    battingHand: "",
    battingSpecialization: "",
    bowlingArm: "",
    bowlingSpecialization: "",
    categoryId: "",
    teamId: "",
  });

  // Spec group selections: groupId → chosen optionName
  const [specSelections, setSpecSelections] = useState<Record<number, string>>({});
  const [autofillKeys, setAutofillKeys] = useState<string[] | null>(null);
  const [welcomeBack, setWelcomeBack] = useState(false);
  const lookupGenRef = useRef(0);
  const expectSpecAutofillRef = useRef(false);
  const specAutofillProfileIdRef = useRef<number | null>(null);
  const autofillClearRef = useRef<number | null>(null);
  const autofillKeysRef = useRef<string[]>([]);
  const formRef = useRef(form);
  formRef.current = form;
  const specSelectionsRef = useRef(specSelections);
  specSelectionsRef.current = specSelections;

  function clearAutofillTimer() {
    if (autofillClearRef.current != null) {
      window.clearTimeout(autofillClearRef.current);
      autofillClearRef.current = null;
    }
  }

  function resetAutofillReveal() {
    clearAutofillTimer();
    autofillKeysRef.current = [];
    expectSpecAutofillRef.current = false;
    specAutofillProfileIdRef.current = null;
    setAutofillKeys(null);
    setWelcomeBack(false);
  }

  function noteAutofill(keys: string[], gen: number) {
    if (lookupGenRef.current !== gen || keys.length === 0) return;
    const merged = [...autofillKeysRef.current];
    let changed = false;
    for (const key of keys) {
      if (!merged.includes(key)) {
        merged.push(key);
        changed = true;
      }
    }
    if (!changed) return;
    autofillKeysRef.current = merged;
    setAutofillKeys(merged);
    setWelcomeBack(true);
    clearAutofillTimer();
    const visibleFor = 2600 + Math.max(0, merged.length - 1) * 120;
    autofillClearRef.current = window.setTimeout(() => {
      if (lookupGenRef.current !== gen) return;
      autofillKeysRef.current = [];
      setAutofillKeys(null);
    }, visibleFor);
  }

  useEffect(() => () => clearAutofillTimer(), []);
  const [utrNumber, setUtrNumber] = useState("");
  const [paymentScreenshotUrl, setPaymentScreenshotUrl] = useState("");
  const [paymentScreenshotPublicId, setPaymentScreenshotPublicId] = useState("");
  // MANDATORY RULE: Bid value (base price tier) is tournament-specific and NEVER prefilled from previous tournaments.
  const [selectedBidValue, setSelectedBidValue] = useState("");

  const loadContext = useCallback(async () => {
    if (!registrationCode) {
      setContextError("Invalid registration link.");
      setTournament(null);
      setStatus(null);
      setContextLoading(false);
      return;
    }
    setContextLoading(true);
    setContextError(null);
    try {
      const res = await fetch(`/api/register/${encodeURIComponent(registrationCode)}/context`);
      if (!res.ok) {
        setContextError("Registration link not found. Ask your organizer for the correct link.");
        setTournament(null);
        setStatus(null);
        return;
      }
      const data = await res.json() as { tournament: Tournament; registration: RegistrationStatus };
      setTournament(data.tournament);
      setStatus(data.registration);
    } catch {
      setContextError("Could not load registration form. Please try again.");
      setTournament(null);
      setStatus(null);
    } finally {
      setContextLoading(false);
    }
  }, [registrationCode]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const refetchStatus = loadContext;

  // Dynamic roles from sport master table
  const sportSlug = (tournament as { sport?: string } | undefined)?.sport;
  const sportCaps = getSportCapabilities(sportSlug);
  const { isCricket, config: cricketConfig } = useCricketConfig(sportSlug);
  const [manualCapOverrides, setManualCapOverrides] = useState<Record<CricketCapabilityKey, boolean>>({
    batting: false,
    bowling: false,
    wicketkeeping: false,
  });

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
  const roles = useSportRoles(sportSlug);

  // Spec groups for selected role
  const selectedRole = roles.find(r => r.roleName === form.role);
  const { specs, specsRoleId } = useRoleSpecs(selectedRole?.id);

  // Reset spec selections only when role changes from an existing non-empty role (user change).
  // Initial autofill population transitioning from "" to a saved role must not wipe specs.
  const prevRoleRef = useRef<string>(form.role);
  useEffect(() => {
    if (prevRoleRef.current && prevRoleRef.current !== form.role) {
      setSpecSelections({});
      setForm(prev => ({
        ...prev,
        battingStyle: "",
        bowlingStyle: "",
        specialization: "",
      }));
    }
    prevRoleRef.current = form.role;
  }, [form.role]);

  // Pre-fill dynamic spec group selections from normalized or legacy values
  useEffect(() => {
    const source = existingRegistration ?? foundProfile;
    const specsReady = specsRoleId != null && specsRoleId === selectedRole?.id;
    if (specs.length === 0) {
      if (expectSpecAutofillRef.current && specsReady && source && specAutofillProfileIdRef.current === source.id) {
        expectSpecAutofillRef.current = false;
      }
      return;
    }
    if (!source) return;
    const { legacyForm, extraSelections } = applySpecificationsToSelections(
      specs,
      source.specifications?.map((s) => ({
        specGroupId: s.specGroupId,
        groupName: (s as any).groupName,
        value: s.value,
      })),
      {
        battingStyle: source.battingStyle ?? form.battingStyle ?? "",
        bowlingStyle: source.bowlingStyle ?? form.bowlingStyle ?? "",
        specialization: source.specialization ?? form.specialization ?? "",
      },
    );
    const srcAny = source as any;
    setManualCapOverrides({
      batting: typeof srcAny.canBat === "boolean",
      bowling: typeof srcAny.canBowl === "boolean",
      wicketkeeping: typeof srcAny.canKeep === "boolean",
    });
    setForm((prev) => ({
      ...prev,
      canBat: typeof srcAny.canBat === "boolean" ? srcAny.canBat : null,
      canBowl: typeof srcAny.canBowl === "boolean" ? srcAny.canBowl : null,
      canKeep: typeof srcAny.canKeep === "boolean" ? srcAny.canKeep : null,
      battingHand: srcAny.battingHand ?? source.battingStyle ?? prev.battingHand,
      battingSpecialization: srcAny.battingSpecialization ?? prev.battingSpecialization,
      bowlingArm: srcAny.bowlingArm ?? prev.bowlingArm,
      bowlingSpecialization: srcAny.bowlingSpecialization ?? prev.bowlingSpecialization,
      battingStyle: legacyForm.battingStyle ?? prev.battingStyle,
      bowlingStyle: legacyForm.bowlingStyle ?? prev.bowlingStyle,
      specialization: legacyForm.specialization ?? prev.specialization,
    }));
    setSpecSelections((prev) => projectSpecSelections(prev, specs, extraSelections, legacyForm));
    if (
      expectSpecAutofillRef.current
      && specsReady
      && specAutofillProfileIdRef.current === source.id
    ) {
      const gen = lookupGenRef.current;
      const projected = projectSpecSelections(specSelectionsRef.current, specs, extraSelections, legacyForm);
      const ids = changedSpecFieldIds(specSelectionsRef.current, projected);
      expectSpecAutofillRef.current = false;
      if (ids.length) noteAutofill(ids, gen);
    }
  }, [specs, specsRoleId, foundProfile, existingRegistration, form.role, selectedRole?.id]);

  const canUpdateExisting = !!existingRegistration;
  const registrationClosed = !!(status && !status.open);
  const profileUpdatesAllowed = status?.profileUpdatesAllowed !== false;
  /** Closed registration + matched player: only photo/role/specs editable (if setup). */
  const closedSelfUpdateMode = registrationClosed && canUpdateExisting;
  const closedUpdateEditable = closedSelfUpdateMode && profileUpdatesAllowed;
  const closedUpdateReadOnly = closedSelfUpdateMode && !profileUpdatesAllowed;
  /** Identity / contact fields locked in closed self-update (shown, not editable). */
  const identityFieldsLocked = closedSelfUpdateMode;
  const closedReason = status?.reason;
  const remaining = status?.limit != null ? Math.max(0, status.limit - status.currentCount) : null;

  const scoringMode = resolveEffectivePlayerRegistrationMode(
    status?.playerRegistrationMode ?? tournament?.playerRegistrationMode,
    tournament?.auctionEnabled,
  ) === "scoring";
  const categoryMode = (status?.registrationCategoryMode
    ?? tournament?.registrationCategoryMode) as RegistrationCategoryMode | undefined;
  const publicCategories = status?.categories ?? [];
  const teams = (
    (status as { teams?: Array<{ id: number; name: string; shortName?: string | null; logoUrl?: string | null }> } | undefined)?.teams ?? []
  );
  const showCategorySelect = scoringMode && shouldShowPublicCategorySelect(categoryMode ?? "hidden")
    && publicCategories.length > 0;

  const paymentEnabled = !scoringMode && (
    status?.enableRegistrationPayment === true || tournament?.enableRegistrationPayment === true
  );
  const registrationFee = status?.registrationFee ?? tournament?.registrationFee ?? 0;
  const upiId = status?.upiId ?? tournament?.upiId ?? "";
  const verificationMethod = (
    status?.paymentVerificationMethod ?? tournament?.paymentVerificationMethod ?? "utr"
  ) as PaymentVerificationMethod;
  const paymentConfigured = paymentEnabled && registrationFee > 0 && !!upiId.trim() && !!verificationMethod;

  const playerBidValueMode = !scoringMode && (
    (status as { bidValueMode?: string } | undefined)?.bidValueMode === "player"
    || (tournament as { bidValueMode?: string } | undefined)?.bidValueMode === "player"
  );
  const bidValueOptions = (
    (status as { bidValueOptions?: number[] } | undefined)?.bidValueOptions
    ?? (tournament as { bidValueOptions?: number[] } | undefined)?.bidValueOptions
    ?? []
  ).filter((n) => Number.isFinite(n) && n > 0);
  const auctionUnit = normalizeAuctionUnit(
    (status as { auctionUnit?: string } | undefined)?.auctionUnit
    ?? (tournament as { auctionUnit?: string } | undefined)?.auctionUnit
  );

  const declarationPoints = useMemo(() => {
    const fromStatus = status?.registrationDeclarationPoints;
    if (fromStatus?.length) return fromStatus;
    const tournamentEnabled = (tournament as { enableRegistrationDeclaration?: boolean } | undefined)?.enableRegistrationDeclaration;
    const tournamentText = (tournament as { registrationDeclarationText?: string | null } | undefined)?.registrationDeclarationText;
    if (status?.enableRegistrationDeclaration || tournamentEnabled) {
      return parseRegistrationDeclarationPoints(
        status?.registrationDeclarationText ?? tournamentText,
      );
    }
    return [];
  }, [status, tournament]);

  const declarationRequired = declarationPoints.length > 0;

  const customQuestions: RegistrationCustomQuestion[] = useMemo(() => {
    const fromStatus = (status as { customQuestions?: RegistrationCustomQuestion[] } | null)?.customQuestions;
    if (Array.isArray(fromStatus) && fromStatus.length > 0) return fromStatus;
    const fromTournament = (tournament as { registrationFields?: RegistrationFieldsConfig } | null)?.registrationFields?.customQuestions;
    if (Array.isArray(fromTournament)) return fromTournament;
    return [];
  }, [status, tournament]);

  const hasCustomQuestionsSection = !closedSelfUpdateMode && customQuestions.length > 0;

  function handleCustomAnswerChange(questionId: string, val: any) {
    setCustomAnswers(prev => ({ ...prev, [questionId]: val }));
  }

  const fieldVisibility = useMemo(() => {
    const fromStatus = (status as {
      registrationFieldVisibility?: Record<RegistrationConfigurableFieldKey, boolean>;
    } | null)?.registrationFieldVisibility;
    if (fromStatus) return fromStatus;
    return buildRegistrationFieldVisibility(
      (tournament as { registrationFields?: RegistrationFieldsConfig } | null)?.registrationFields,
      sportSlug,
    );
  }, [status, tournament, sportSlug]);

  const fieldRequirements = useMemo(() => {
    const fromStatus = (status as {
      registrationFieldRequirements?: Record<RegistrationConfigurableFieldKey, boolean>;
    } | null)?.registrationFieldRequirements;
    if (fromStatus) return fromStatus;
    return buildRegistrationFieldRequirements(
      (tournament as { registrationFields?: RegistrationFieldsConfig } | null)?.registrationFields,
      sportSlug,
    );
  }, [status, tournament, sportSlug]);

  const showPhoto = fieldVisibility.photo !== false;
  const showRole = fieldVisibility.role !== false;
  const showEmail = fieldVisibility.email;
  const showCity = fieldVisibility.city;
  const showAge = fieldVisibility.age;
  const showGender = fieldVisibility.gender;
  const showJerseyNumber = fieldVisibility.jerseyNumber;
  const showJerseySize = fieldVisibility.jerseySize;
  const showLowerSize = fieldVisibility.lowerSize;
  const showJersey = showJerseyNumber || showJerseySize || showLowerSize;
  const showAchievements = fieldVisibility.achievements;
  const showCrichero = sportCaps.hasLegacyCricketSpecs && fieldVisibility.cricheroUrl;
  const showMatchAvailability = fieldVisibility.matchAvailability;
  const showWhatsappConsent = true;
  const showProfileDetails = showCity || showAge || showGender;

  const requirePhoto = fieldRequirements.photo;
  const requireRole = fieldRequirements.role;
  const requireEmail = fieldRequirements.email;
  const requireCity = fieldRequirements.city;
  const requireAge = fieldRequirements.age;
  const requireGender = fieldRequirements.gender;
  const requireJerseyNumber = fieldRequirements.jerseyNumber;
  const requireJerseySize = fieldRequirements.jerseySize;
  const requireLowerSize = fieldRequirements.lowerSize;
  const requireAchievements = fieldRequirements.achievements;
  const requireCrichero = fieldRequirements.cricheroUrl;
  const requireMatchAvailability = fieldRequirements.matchAvailability;
  // WhatsApp consent is permanently mandatory on all registration forms
  const requireWhatsappConsent = true;

  function formatDeadline(d: string | null | undefined) {
    return formatReadableDate(d);
  }

  useEffect(() => {
    void fetch("/api/consent/wa-link").then(r => r.json()).then((d: { link?: string | null }) => {
      if (d.link) setWaLink(d.link);
    }).catch(() => {});
  }, []);

  // Mobile number lookup with debounce
  function armAutofill(gen: number, profileId: number, before: typeof form, after: typeof form) {
    if (lookupGenRef.current !== gen) return;
    specAutofillProfileIdRef.current = profileId;
    expectSpecAutofillRef.current = true;
    const ids = changedAutofillFieldIds(before, after);
    if (ids.length) noteAutofill(ids, gen);
  }

  function handleMobileChange(val: string) {
    const sanitized = sanitizeMobileInput(val);
    lookupGenRef.current += 1;
    resetAutofillReveal();
    prevRoleRef.current = "";
    f("mobileNumber", sanitized);
    setMobileLookedUp(false);
    setFoundProfile(null);
    setExistingRegistration(null);
    setVerificationRequired(false);
    setPlayerUpdateToken(null);
    setOtpSent(false);
    setOtpCode("");
    setOtpError(null);
    setOtpInfo(null);
    setIdentityState(null);
    setIdentityAuthenticated(false);
    setSignupOtpChallengeToken(null);
    setSignupPin("");
    if (mobileDebounceRef.current) clearTimeout(mobileDebounceRef.current);
    if (sanitized.length >= 10) {
      mobileDebounceRef.current = setTimeout(async () => {
        const gen = lookupGenRef.current;
        if (!registrationCode) return;
        setLookupLoading(true);
        try {
          const [identityRes, tournamentRes] = await Promise.all([
            fetch(
              `/api/player-identity/status?mobile=${encodeURIComponent(sanitized)}&code=${encodeURIComponent(registrationCode)}`,
            ),
            fetch(
              `/api/register/${encodeURIComponent(registrationCode)}/lookup?mobile=${encodeURIComponent(sanitized)}`,
            ),
          ]);

          if (identityRes.ok) {
            const idData = await identityRes.json().catch(() => ({}));
            if (idData?.state) setIdentityState(idData.state as IdentityState);
          }

          const tournamentLookup = await tournamentRes.json() as {
            registered?: boolean;
            verificationRequired?: boolean;
            player?: GlobalPlayerLookup;
          };

          if (tournamentLookup.registered) {
            if (tournamentLookup.verificationRequired && !tournamentLookup.player) {
              setVerificationRequired(true);
              setExistingRegistration(null);
            } else if (tournamentLookup.player) {
              setVerificationRequired(false);
              setIdentityAuthenticated(true);
              setExistingRegistration(tournamentLookup.player);
              const tp = tournamentLookup.player as any;
              const before = formRef.current;
              const after = mergeTournamentProfile(before, tp);
              setManualCapOverrides({
                batting: typeof tp.canBat === "boolean",
                bowling: typeof tp.canBowl === "boolean",
                wicketkeeping: typeof tp.canKeep === "boolean",
              });
              setForm(prev => ({
                ...mergeTournamentProfile(prev, tp),
                canBat: typeof tp.canBat === "boolean" ? tp.canBat : null,
                canBowl: typeof tp.canBowl === "boolean" ? tp.canBowl : null,
                canKeep: typeof tp.canKeep === "boolean" ? tp.canKeep : null,
                battingHand: tp.battingHand ?? tp.battingStyle ?? prev.battingHand,
                battingSpecialization: tp.battingSpecialization ?? prev.battingSpecialization,
                bowlingArm: tp.bowlingArm ?? prev.bowlingArm,
                bowlingSpecialization: tp.bowlingSpecialization ?? prev.bowlingSpecialization,
              }));
              if (tp.utrNumber) setUtrNumber(tp.utrNumber);
              if (tp.paymentScreenshotUrl) setPaymentScreenshotUrl(tp.paymentScreenshotUrl);
              if (tp.paymentScreenshotPublicId) setPaymentScreenshotPublicId(tp.paymentScreenshotPublicId);
              if (tp.whatsappConsent) setWaConsent(true);
              setDeclarationAccepted(true);
              if (tp.selectedBidValue) setSelectedBidValue(String(tp.selectedBidValue));
              if (tp.customAnswers && typeof tp.customAnswers === "object") setCustomAnswers(tp.customAnswers);
              armAutofill(gen, tp.id, before, after);
            }
          }
        } catch { /* ignore */ } finally {
          setLookupLoading(false);
          setMobileLookedUp(true);
        }
      }, 600);
    }
  }

  async function handleSendOtp(isResend = false) {
    const mobileResult = parseIndianMobile(form.mobileNumber);
    if (!mobileResult.ok) {
      setOtpError(mobileResult.error);
      return;
    }
    setOtpError(null);
    setOtpInfo(null);
    setOtpSending(true);
    try {
      const endpoint = isResend ? "resend" : "send";
      const res = await fetch(`/api/register/${encodeURIComponent(registrationCode)}/otp/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobileNumber: mobileResult.normalized }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data?.error || "Unable to send OTP. Please try again.");
        return;
      }
      setOtpSent(true);
      setOtpInfo(isResend ? "A new OTP has been sent to your mobile number." : "OTP sent to your mobile number.");
    } catch {
      setOtpError("Unable to send OTP right now. Please try again.");
    } finally {
      setOtpSending(false);
    }
  }

  async function handleVerifyOtp() {
    const mobileResult = parseIndianMobile(form.mobileNumber);
    if (!mobileResult.ok) {
      setOtpError(mobileResult.error);
      return;
    }
    const cleanOtp = otpCode.replace(/\D/g, "").slice(0, 6);
    if (cleanOtp.length !== 6) {
      setOtpError("Please enter the 6-digit OTP.");
      return;
    }
    setOtpError(null);
    setOtpInfo(null);
    setOtpVerifying(true);
    try {
      const gen = lookupGenRef.current;
      const res = await fetch(`/api/register/${encodeURIComponent(registrationCode)}/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mobileNumber: mobileResult.normalized, otp: cleanOtp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.playerUpdateToken || !data?.player) {
        setOtpError(data?.error || "Invalid or expired OTP.");
        return;
      }
      setPlayerUpdateToken(data.playerUpdateToken);
      setVerificationRequired(false);
      setOtpSent(false);
      setOtpCode("");
      setErrorMsg(null);
      setExistingRegistration(data.player);
      const tp = data.player as any;
      const before = formRef.current;
      const after = mergeTournamentProfile(before, tp);
      setManualCapOverrides({
        batting: typeof tp.canBat === "boolean",
        bowling: typeof tp.canBowl === "boolean",
        wicketkeeping: typeof tp.canKeep === "boolean",
      });
      setForm(prev => ({
        ...mergeTournamentProfile(prev, tp),
        canBat: typeof tp.canBat === "boolean" ? tp.canBat : null,
        canBowl: typeof tp.canBowl === "boolean" ? tp.canBowl : null,
        canKeep: typeof tp.canKeep === "boolean" ? tp.canKeep : null,
        battingHand: tp.battingHand ?? tp.battingStyle ?? prev.battingHand,
        battingSpecialization: tp.battingSpecialization ?? prev.battingSpecialization,
        bowlingArm: tp.bowlingArm ?? prev.bowlingArm,
        bowlingSpecialization: tp.bowlingSpecialization ?? prev.bowlingSpecialization,
      }));
      if (tp.utrNumber) setUtrNumber(tp.utrNumber);
      if (tp.paymentScreenshotUrl) setPaymentScreenshotUrl(tp.paymentScreenshotUrl);
      if (tp.paymentScreenshotPublicId) setPaymentScreenshotPublicId(tp.paymentScreenshotPublicId);
      if (tp.whatsappConsent) setWaConsent(true);
      setDeclarationAccepted(true);
      if (tp.selectedBidValue) setSelectedBidValue(String(tp.selectedBidValue));
      if (tp.customAnswers && typeof tp.customAnswers === "object") setCustomAnswers(tp.customAnswers);
      armAutofill(gen, tp.id, before, after);
    } catch {
      setOtpError("Verification failed. Please try again.");
    } finally {
      setOtpVerifying(false);
    }
  }

  function handleIdentityAuthenticated(payload: {
    globalPlayer?: any;
    sportProfiles?: any[];
    tournamentPlayer?: any;
  }) {
    setIdentityAuthenticated(true);
    setVerificationRequired(false);
    setErrorMsg(null);
    const tp = payload.tournamentPlayer;
    if (tp) {
      setExistingRegistration(tp);
      setManualCapOverrides({
        batting: typeof tp.canBat === "boolean",
        bowling: typeof tp.canBowl === "boolean",
        wicketkeeping: typeof tp.canKeep === "boolean",
      });
      setForm(prev => ({
        ...mergeTournamentProfile(prev, tp),
        canBat: typeof tp.canBat === "boolean" ? tp.canBat : null,
        canBowl: typeof tp.canBowl === "boolean" ? tp.canBowl : null,
        canKeep: typeof tp.canKeep === "boolean" ? tp.canKeep : null,
        battingHand: tp.battingHand ?? tp.battingStyle ?? prev.battingHand,
        battingSpecialization: tp.battingSpecialization ?? prev.battingSpecialization,
        bowlingArm: tp.bowlingArm ?? prev.bowlingArm,
        bowlingSpecialization: tp.bowlingSpecialization ?? prev.bowlingSpecialization,
      }));
      if (tp.utrNumber) setUtrNumber(tp.utrNumber);
      if (tp.paymentScreenshotUrl) setPaymentScreenshotUrl(tp.paymentScreenshotUrl);
      if (tp.paymentScreenshotPublicId) setPaymentScreenshotPublicId(tp.paymentScreenshotPublicId);
      if (tp.whatsappConsent) setWaConsent(true);
      setDeclarationAccepted(true);
      if (tp.selectedBidValue) setSelectedBidValue(String(tp.selectedBidValue));
      if (tp.customAnswers && typeof tp.customAnswers === "object") setCustomAnswers(tp.customAnswers);
      return;
    }

    const gp = payload.globalPlayer;
    if (gp) {
      const sportSlug = (tournament?.sport ?? "cricket").toLowerCase();
      const sp = Array.isArray(payload.sportProfiles)
        ? payload.sportProfiles.find((s: any) => s.sportSlug === sportSlug) ?? payload.sportProfiles[0]
        : null;
      const pj = (sp?.profileJson ?? {}) as Record<string, any>;
      const mapped: GlobalPlayerLookup = {
        id: 0,
        name: gp.canonicalName ?? "",
        mobileNumber: gp.mobileNumber ?? null,
        email: gp.email ?? null,
        city: gp.city ?? null,
        age: gp.age ?? null,
        gender: gp.gender ?? null,
        role: sp?.defaultRole ?? gp.defaultRole ?? null,
        photoUrl: gp.photoUrl ?? null,
        battingStyle: pj.battingHand ?? null,
        bowlingStyle: pj.bowlingStyle ?? null,
        specialization: pj.battingSpecialization ?? pj.bowlingSpecialization ?? null,
      };
      setFoundProfile(mapped);
      setForm(prev => ({
        ...mergeGlobalProfile(prev, mapped),
        canBat: typeof pj.canBat === "boolean" ? pj.canBat : prev.canBat,
        canBowl: typeof pj.canBowl === "boolean" ? pj.canBowl : prev.canBowl,
        canKeep: typeof pj.canKeep === "boolean" ? pj.canKeep : prev.canKeep,
        battingHand: typeof pj.battingHand === "string" ? pj.battingHand : prev.battingHand,
        battingSpecialization: typeof pj.battingSpecialization === "string" ? pj.battingSpecialization : prev.battingSpecialization,
        bowlingArm: typeof pj.bowlingArm === "string" ? pj.bowlingArm : prev.bowlingArm,
        bowlingSpecialization: typeof pj.bowlingSpecialization === "string" ? pj.bowlingSpecialization : prev.bowlingSpecialization,
      }));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (closedUpdateReadOnly) {
      setErrorMsg(scoringMode
        ? "Profile updates are locked. Contact your organiser."
        : "Profile updates are locked because the auction has started. Contact your organiser.");
      return;
    }
    if (!identityAuthenticated && !playerUpdateToken && !signupOtpChallengeToken) {
      setErrorMsg("Please verify your mobile number via Security PIN or OTP before submitting.");
      return;
    }
    if (signupOtpChallengeToken && !/^\d{4}$/.test(signupPin)) {
      setErrorMsg("Please create a 4-digit Security PIN to protect your profile.");
      return;
    }
    const mobileResult = parseIndianMobile(form.mobileNumber);
    if (!mobileResult.ok) {
      setErrorMsg(mobileResult.error);
      return;
    }
    setErrorMsg(null);
    setEmailError("");
    setPhotoError("");

    const emailResult = showEmail && !closedSelfUpdateMode
      ? parseOptionalEmail(form.email)
      : { ok: true as const, email: null };
    if (!emailResult.ok) {
      setEmailError(emailResult.error);
      return;
    }

    const sortedSpecs = [...specs].sort((a, b) => a.displayOrder - b.displayOrder);
    const specifications = buildSpecificationsPayload(
      sortedSpecs,
      {
        battingStyle: form.battingStyle,
        bowlingStyle: form.bowlingStyle,
        specialization: form.specialization,
      },
      specSelections,
    );
    const battingStyle = sortedSpecs[0]
      ? (specSelections[sortedSpecs[0].id] || form.battingStyle || undefined)
      : (form.battingStyle || undefined);
    const bowlingStyle = sortedSpecs[1]
      ? (specSelections[sortedSpecs[1].id] || form.bowlingStyle || undefined)
      : (form.bowlingStyle || undefined);
    const specialization = sortedSpecs[2]
      ? (specSelections[sortedSpecs[2].id] || form.specialization || undefined)
      : (form.specialization || undefined);

    const existingPaymentApproved =
      (existingRegistration as { registrationPaymentStatus?: string | null } | null)?.registrationPaymentStatus === "approved";
    if (!closedSelfUpdateMode && paymentConfigured && !existingPaymentApproved) {
      const needsUtr = verificationMethod === "utr" || verificationMethod === "utr_and_screenshot";
      const needsScreenshot = verificationMethod === "screenshot" || verificationMethod === "utr_and_screenshot";
      if (needsUtr && !utrNumber.trim()) {
        setErrorMsg("Please enter your UTR number after completing payment.");
        return;
      }
      if (needsScreenshot && !paymentScreenshotUrl.trim()) {
        setErrorMsg("Please upload your payment screenshot.");
        return;
      }
    }

    if (!closedSelfUpdateMode && declarationRequired && !declarationAccepted) {
      setErrorMsg("Please accept the declaration to continue.");
      return;
    }

    if (!closedSelfUpdateMode) {
      if (!form.name.trim()) {
        setErrorMsg("Full name is required.");
        return;
      }
      if (showPhoto && requirePhoto && !form.photoUrl.trim()) {
        setPhotoError("Player photo is required. Please upload your photo before submitting.");
        photoFieldRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      if (showRole && requireRole && !form.role.trim()) {
        setErrorMsg("Role is required.");
        return;
      }
      if (showEmail && requireEmail && !form.email.trim()) {
        setEmailError("Email address is required.");
        return;
      }
      if (showCity && requireCity && !form.city.trim()) {
        setErrorMsg("City is required.");
        return;
      }
      if (showAge && requireAge && (!form.age || parseInt(form.age, 10) <= 0)) {
        setErrorMsg("Age is required.");
        return;
      }
      if (showGender && requireGender && !form.gender) {
        setErrorMsg("Gender is required.");
        return;
      }
      if (showJerseyNumber && requireJerseyNumber && !form.jerseyNumber.trim()) {
        setErrorMsg("Jersey number is required.");
        return;
      }
      if (showJerseySize && requireJerseySize && !form.jerseySize.trim()) {
        setErrorMsg("Jersey size is required.");
        return;
      }
      if (showLowerSize && requireLowerSize && !form.lowerSize.trim()) {
        setErrorMsg("Lower size is required.");
        return;
      }
      if (showAchievements && requireAchievements && !form.achievements.trim()) {
        setErrorMsg("Achievements / bio is required.");
        return;
      }
      if (showCrichero && requireCrichero && !form.cricheroUrl.trim()) {
        setErrorMsg("CricHero profile URL is required.");
        return;
      }
      if (showMatchAvailability && requireMatchAvailability && !form.availabilityDates.trim()) {
        setErrorMsg("Match availability is required.");
        return;
      }
    } else {
      if (requirePhoto && !form.photoUrl.trim()) {
        setPhotoError("Player photo is required. Please upload your photo before submitting.");
        photoFieldRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }

    if (isCricket && cricketConfig) {
      const cricketError = validateCricketClassificationInput(cricketConfig, {
        role: form.role,
        canBat: form.canBat,
        canBowl: form.canBowl,
        battingHand: form.battingHand,
        battingSpecialization: form.battingSpecialization,
        bowlingArm: form.bowlingArm,
        bowlingStyle: form.bowlingStyle,
        bowlingSpecialization: form.bowlingSpecialization,
      });
      if (cricketError) {
        setErrorMsg(cricketError);
        return;
      }
    } else if (form.role) {
      for (const group of specs) {
        if (!group.optional && !specSelections[group.id]?.trim()) {
          setErrorMsg(`${group.groupName} is required.`);
          return;
        }
      }
    }

    if (!closedSelfUpdateMode && customQuestions.length > 0) {
      for (const q of customQuestions) {
        if (q.required) {
          const val = customAnswers[q.id];
          const isEmpty = val === undefined || val === null || val === "" || (Array.isArray(val) && val.length === 0);
          if (isEmpty) {
            setErrorMsg(`Please answer the required question: "${q.label}"`);
            return;
          }
        }
      }
    }

    if (playerBidValueMode && !existingRegistration) {
      const parsedBid = parseInt(selectedBidValue, 10);
      if (!Number.isFinite(parsedBid) || !bidValueOptions.includes(parsedBid)) {
        setErrorMsg("Please select your bid value.");
        return;
      }
    }

    if (!closedSelfUpdateMode && !waConsent) {
      setErrorMsg("WhatsApp consent is required to receive match updates and tournament alerts.");
      const waEl = document.getElementById("register-whatsapp");
      if (waEl) waEl.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    try {
      setRegisterPending(true);
      const closedPayload = closedSelfUpdateMode
        ? {
            name: form.name || existingRegistration?.name || "Player",
            mobileNumber: mobileResult.normalized,
            role: form.role || undefined,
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
                  battingStyle: battingStyle || undefined,
                  bowlingStyle: bowlingStyle || undefined,
                  specialization: specialization || undefined,
                  specifications: specifications.length > 0 ? specifications : undefined,
                }),
            photoUrl: form.photoUrl || undefined,
            photoPublicId: form.photoPublicId || undefined,
          }
        : {
            name: form.name,
            mobileNumber: mobileResult.normalized,
            email: showEmail ? (emailResult.email || undefined) : undefined,
            city: showCity ? (form.city || undefined) : undefined,
            role: form.role || undefined,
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
                  battingStyle: battingStyle || undefined,
                  bowlingStyle: bowlingStyle || undefined,
                  specialization: specialization || undefined,
                  specifications: specifications.length > 0 ? specifications : undefined,
                }),
            age: showAge && form.age ? parseInt(form.age) : undefined,
            gender: showGender && (form.gender === "M" || form.gender === "F") ? form.gender : undefined,
            jerseyNumber: fieldVisibility.jerseyNumber ? (form.jerseyNumber || undefined) : undefined,
            jerseySize: fieldVisibility.jerseySize ? (form.jerseySize || undefined) : undefined,
            lowerSize: fieldVisibility.lowerSize ? (form.lowerSize || undefined) : undefined,
            achievements: showAchievements ? (form.achievements || undefined) : undefined,
            availabilityDates: showMatchAvailability ? (form.availabilityDates || undefined) : undefined,
            cricheroUrl: showCrichero ? (form.cricheroUrl || undefined) : undefined,
            photoUrl: form.photoUrl || undefined,
            photoPublicId: form.photoPublicId || undefined,
            categoryId: publicRegistrationCategoryIdPayload(showCategorySelect, form.categoryId),
            basePrice: scoringMode ? undefined : (playerBidValueMode ? undefined : (tournament?.minBid ?? 100000)),
            selectedBidValue: !scoringMode && playerBidValueMode && !existingRegistration
              ? parseInt(selectedBidValue, 10)
              : undefined,
            whatsappConsent: waConsent,
            registrationDeclarationAccepted: declarationRequired ? declarationAccepted : undefined,
            utrNumber: utrNumber.trim() || undefined,
            paymentScreenshotUrl: paymentScreenshotUrl.trim() || undefined,
            paymentScreenshotPublicId: paymentScreenshotPublicId.trim() || undefined,
            customAnswers: Object.keys(customAnswers).length > 0 ? customAnswers : undefined,
          };
      const res = await fetch(`/api/register/${encodeURIComponent(registrationCode)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...closedPayload,
          ...(playerUpdateToken ? { playerUpdateToken } : {}),
          ...(signupOtpChallengeToken ? { otpChallengeToken: signupOtpChallengeToken, pin: signupPin } : {}),
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (result?.code === "PLAYER_ALREADY_REGISTERED") {
          setPlayerUpdateToken(null);
          setVerificationRequired(true);
          setOtpSent(false);
          setOtpCode("");
          setErrorMsg(result.error || "Please verify your mobile number via OTP to update your details.");
          return;
        }
        if (result?.code === "PROFILE_UPDATES_LOCKED") {
          setErrorMsg(result.error || "Profile updates are locked. Contact your organiser.");
          void refetchStatus();
          return;
        }
        if (result?.field === "email") {
          setEmailError(result.error || "Please enter a valid email address");
          return;
        }
        if (result?.field === "photoUrl") {
          setPhotoError(result.error || "Player photo is required.");
          photoFieldRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
        if (result?.field === "registrationDeclarationAccepted") {
          setErrorMsg(result.error || "Please accept the declaration to continue.");
          return;
        }
        if (result && typeof result === "object" && result.reason && !existingRegistration) {
          setErrorMsg(
            result.reason === "deadline_passed"
              ? "Registration closed: the deadline has passed."
              : "Registration closed: the player limit has been reached.",
          );
          void refetchStatus();
          return;
        }
        setErrorMsg(result?.error || "Submission failed. Please try again.");
        return;
      }
      setRegistrationUpdated(!!result.updated);
      setSubmitted(true);
      if (!result.updated) void refetchStatus();
    } catch (err: any) {
      setErrorMsg(err?.message || "Submission failed. Please try again.");
    } finally {
      setRegisterPending(false);
    }
  }

  const f = (key: string, val: string) => setForm(prev => ({ ...prev, [key]: val }));

  useEffect(() => {
    if (!errorMsg) return;
    errorNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [errorMsg]);

  if (contextLoading) {
    return (
      <RegistrationFrame center>
        <div className="reg-panel text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
          <p className="text-sm text-muted-foreground mt-3">Loading registration form…</p>
        </div>
      </RegistrationFrame>
    );
  }

  if (contextError || !tournament || !status) {
    return (
      <RegistrationFrame center>
        <div className="reg-panel text-center space-y-3">
          <h1 className="reg-status-title">Registration unavailable</h1>
          <p className="text-sm text-muted-foreground">
            {contextError ?? "Registration link not found. Ask your organizer for the correct link."}
          </p>
        </div>
      </RegistrationFrame>
    );
  }

  function autofillAttrs(id: string): {
    className: string;
    style?: React.CSSProperties;
    autofilled: boolean;
  } {
    const index = autofillKeys?.indexOf(id) ?? -1;
    if (index < 0) return { className: "", autofilled: false };
    return {
      className: "reg-autofill",
      style: { "--autofill-delay": `${index * 120}ms` } as React.CSSProperties,
      autofilled: true,
    };
  }

  function renderMatchAvailability() {
    const matchDates: string[] = ((tournament as { matchDates?: string | null }).matchDates || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (matchDates.length === 0) return null;
    const selectedDates: string[] = (form.availabilityDates || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const selectedSet = new Set<string>(selectedDates);
    function toggleAvailDate(iso: string) {
      if (identityFieldsLocked) return;
      const next = new Set<string>(selectedSet);
      if (next.has(iso)) next.delete(iso); else next.add(iso);
      const kept: string[] = [];
      next.forEach((v: string) => { if (matchDates.includes(v)) kept.push(v); });
      f("availabilityDates", kept.join(","));
    }
    const availabilityAuto = autofillAttrs("availability");
    return (
      <div className={availabilityAuto.className ? `reg-field ${availabilityAuto.className}` : "reg-field"} style={availabilityAuto.style}>
        <RegLabel marker={requireMatchAvailability ? "required" : "optional"} locked={identityFieldsLocked} autofilled={availabilityAuto.autofilled}>Match availability</RegLabel>
        {identityFieldsLocked ? <p className="reg-hint">To change availability, contact your organiser.</p> : null}
        <div className="reg-chips">
          {matchDates.map((iso: string) => {
            const label = new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
            const checked = selectedSet.has(iso);
            return (
              <label key={iso} className="reg-chip" data-checked={checked ? "true" : "false"}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleAvailDate(iso)}
                  disabled={identityFieldsLocked}
                />
                {label}
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  const auctionDateLine = formatAuctionDateTimeForDisplay(
    tournament.auctionDate,
    (tournament as { auctionTime?: string | null }).auctionTime,
  );
  const matchDatesLine = formatMatchDatesForDisplay(
    (tournament as { matchDates?: string | null }).matchDates,
  );
  const headerFacts: RegistrationHeaderFact[] = [];
  if (status.deadline) {
    headerFacts.push({
      label: registrationClosed ? "Registration closed" : "Closes",
      value: formatDeadline(status.deadline),
    });
  }
  if (auctionDateLine) headerFacts.push({ label: "Auction", value: auctionDateLine });
  if (matchDatesLine) headerFacts.push({ label: "Match dates", value: matchDatesLine });

  const showPaymentSection = !closedSelfUpdateMode && paymentEnabled && paymentConfigured;
  const showDeclarationSection = !closedSelfUpdateMode && (declarationRequired || showWhatsappConsent);

  // Dynamic step numbering for sections after Profile
  let nextSectionStep = 3;
  const customQuestionsStep = hasCustomQuestionsSection ? String(nextSectionStep++) : "";
  const paymentSectionStep = showPaymentSection ? String(nextSectionStep++) : "";
  const declarationSectionStep = showDeclarationSection ? String(nextSectionStep++) : "";

  const emailAuto = autofillAttrs("email");
  const nameAuto = autofillAttrs("name");
  const cityAuto = autofillAttrs("city");
  const ageAuto = autofillAttrs("age");
  const genderAuto = autofillAttrs("gender");
  const roleAuto = autofillAttrs("role");
  const battingAuto = autofillAttrs("battingStyle");
  const bowlingAuto = autofillAttrs("bowlingStyle");
  const specializationAuto = autofillAttrs("specialization");
  const jerseyNumberAuto = autofillAttrs("jerseyNumber");
  const jerseySizeAuto = autofillAttrs("jerseySize");
  const lowerSizeAuto = autofillAttrs("lowerSize");
  const achievementsAuto = autofillAttrs("achievements");
  const cricheroAuto = autofillAttrs("crichero");
  const photoAuto = autofillAttrs("photo");
  const teamAuto = autofillAttrs("team");
  const categoryAuto = autofillAttrs("category");

  const submittedCategoryName = useMemo(() => {
    if (!form.categoryId) return "";
    return publicCategories.find((c) => String(c.id) === String(form.categoryId))?.name ?? "";
  }, [form.categoryId, publicCategories]);

  return (
    <RegistrationFrame wide registrationState={registrationClosed ? "closed" : "open"}>
      <div className="reg-layout">
        <aside className="reg-aside">
          <RegistrationPageHeader
            tournamentName={tournament.name}
            tournamentLogoUrl={(tournament as { logoUrl?: string | null }).logoUrl}
            sponsorLogosJson={(tournament as { sponsorLogos?: string | null }).sponsorLogos}
            brandNameFallback={brandName}
            subtitle="Player Registration"
            tagline={scoringMode ? "Register for this tournament" : undefined}
            facts={headerFacts}
          />
        </aside>

        <div className="reg-main">
          {registrationClosed && !canUpdateExisting && !submitted ? (
            <div className="space-y-3">
              <div className="reg-panel text-center space-y-3">
                <h2 className="reg-status-title">Registration closed</h2>
                <p className="text-sm text-muted-foreground">
                  {closedReason === "deadline_passed"
                    ? <>The registration window closed on <span className="font-semibold text-foreground">{formatDeadline(status.deadline)}</span>.</>
                    : <>This tournament has reached its limit of <span className="font-semibold text-foreground">{status.limit}</span> registered players.</>}
                </p>
                <p className="text-sm text-muted-foreground">
                  New registrations are not accepted. Already registered? Update your photo and sports details below.
                </p>
              </div>
              <section className="reg-section">
                <div className="reg-fields">
                  <div>
                    <h2 className="reg-subhead">Already registered?</h2>
                    <p className="reg-hint mt-1">Enter the mobile number you registered with to view or update your profile.</p>
                  </div>
                  <div className="reg-field">
                    <RegLabel htmlFor="register-mobile-closed" marker="required">Mobile number</RegLabel>
                    <div className="relative">
                      <Input
                        id="register-mobile-closed"
                        value={form.mobileNumber}
                        onChange={e => handleMobileChange(e.target.value)}
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                        maxLength={10}
                        aria-describedby="register-mobile-closed-status"
                      />
                      {lookupLoading ? (
                        <Loader2 className="absolute right-3 top-3.5 w-4 h-4 animate-spin text-primary" aria-hidden="true" />
                      ) : null}
                    </div>
                    <div id="register-mobile-closed-status" aria-live="polite">
                      {lookupLoading ? <p className="reg-hint">Looking up your registration…</p> : null}
                      {!lookupLoading && form.mobileNumber.length >= 10 ? (
                        <PlayerIdentityVerificationPanel
                          mobileNumber={form.mobileNumber}
                          registrationCode={registrationCode}
                          identityState={identityState}
                          authenticated={identityAuthenticated || Boolean(playerUpdateToken)}
                          signupVerified={Boolean(signupOtpChallengeToken)}
                          signupPin={signupPin}
                          onSignupPinChange={setSignupPin}
                          onAuthenticated={handleIdentityAuthenticated}
                          onSignupOtpVerified={(token) => setSignupOtpChallengeToken(token)}
                          onOpenReportDialog={(cat) => {
                            if (cat) setReportDefaultCategory(cat);
                            setReportDialogOpen(true);
                          }}
                        />
                      ) : null}
                      {!lookupLoading && verificationRequired ? (
                        <div className="mt-2 space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                          <RegNotice tone="pending">
                            This mobile number is already registered. Verify via OTP to view or update your details.
                          </RegNotice>
                          {otpInfo ? <p className="text-xs text-emerald-700">{otpInfo}</p> : null}
                          {otpError ? <p className="text-xs text-destructive">{otpError}</p> : null}
                          {!otpSent ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={otpSending}
                              onClick={() => void handleSendOtp(false)}
                            >
                              {otpSending ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                              Send OTP to verify
                            </Button>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <Input
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                placeholder="Enter 6-digit OTP"
                                value={otpCode}
                                onChange={e => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                                className="w-40"
                                aria-label="6-digit OTP"
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={otpVerifying}
                                onClick={() => void handleVerifyOtp()}
                              >
                                {otpVerifying ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                                Verify OTP
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={otpSending}
                                onClick={() => void handleSendOtp(true)}
                              >
                                Resend OTP
                              </Button>
                            </div>
                          )}
                        </div>
                      ) : null}
                      {!lookupLoading && mobileLookedUp && !existingRegistration && !verificationRequired && form.mobileNumber.length >= 10 ? (
                        <RegNotice tone="pending">No registration found for this mobile. Contact your organiser if you need help.</RegNotice>
                      ) : null}
                    </div>
                  </div>
                  {errorMsg ? <RegNotice tone="error">{errorMsg}</RegNotice> : null}
                </div>
              </section>
            </div>
          ) : submitted ? (
            <div className="reg-panel text-left">
              <div className="flex items-start gap-3.5">
                <div
                  className="w-10 h-10 rounded-lg border flex items-center justify-center shrink-0"
                  style={
                    !registrationUpdated && paymentConfigured
                      ? {
                          background: "var(--reg-pending-bg)",
                          borderColor: "var(--reg-pending-border)",
                          color: "var(--reg-pending)",
                        }
                      : {
                          background: "var(--reg-success-bg)",
                          borderColor: "var(--reg-success-border)",
                          color: "var(--reg-success)",
                        }
                  }
                  aria-hidden="true"
                >
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  {registrationUpdated ? (
                    <>
                      <h2 className="reg-status-title">Registration updated</h2>
                      <p className="text-sm text-muted-foreground mt-1.5">
                        {scoringMode
                          ? "Your profile details have been saved."
                          : "Your profile details have been saved. Your auction status was not changed."}
                      </p>
                    </>
                  ) : paymentConfigured ? (
                    <>
                      <h2 className="reg-status-title">Registration submitted</h2>
                      <p className="text-sm text-muted-foreground mt-1.5">
                        Your registration has been received. The organizer will verify your payment and contact you with further details.
                      </p>
                    </>
                  ) : (
                    <>
                      <h2 className="reg-status-title">Registration successful</h2>
                      <p className="text-sm text-muted-foreground mt-1.5">
                        {scoringMode
                          ? "You're registered for this tournament. The organizer will assign teams and share match details."
                          : "Your registration has been received. The organizer will contact you with further details."}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {!registrationUpdated && paymentConfigured ? (
                <div className="mt-4">
                  <RegNotice tone="pending">Payment verification pending. The organizer still needs to confirm your payment.</RegNotice>
                </div>
              ) : null}

              <dl className="reg-meta-list">
                {form.name.trim() ? (
                  <div>
                    <dt>Player</dt>
                    <dd>{form.name.trim()}</dd>
                  </div>
                ) : null}
                {form.mobileNumber.trim() ? (
                  <div>
                    <dt>Mobile</dt>
                    <dd>{form.mobileNumber.trim()}</dd>
                  </div>
                ) : null}
                {form.role.trim() ? (
                  <div>
                    <dt>Role</dt>
                    <dd>{form.role.trim()}</dd>
                  </div>
                ) : null}
                {submittedCategoryName ? (
                  <div>
                    <dt>Category</dt>
                    <dd>{submittedCategoryName}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Status</dt>
                  <dd>
                    {registrationUpdated
                      ? "Profile updated"
                      : paymentConfigured
                        ? "Payment verification pending"
                        : "Confirmed"}
                  </dd>
                </div>
                {auctionDateLine ? (
                  <div className="xl:hidden">
                    <dt>Auction date</dt>
                    <dd>{auctionDateLine}</dd>
                  </div>
                ) : null}
                {matchDatesLine ? (
                  <div className="xl:hidden">
                    <dt>Match dates</dt>
                    <dd>{matchDatesLine}</dd>
                  </div>
                ) : null}
              </dl>

              {waConsent && waLink ? (
                <div className="mt-4 p-4 rounded-lg border text-sm text-left space-y-3" style={{ borderColor: "var(--reg-success-border)", background: "var(--reg-success-bg)" }}>
                  <div>
                    <p className="font-semibold" style={{ color: "var(--reg-success)" }}>
                      Final step: activate WhatsApp alerts
                    </p>
                    <p className="reg-hint mt-1">
                      Tap below to send &quot;hello&quot; on WhatsApp so our bot can confirm your auction and match updates.
                    </p>
                  </div>
                  <a
                    href={waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 w-full min-h-11 rounded-lg bg-[#25D366] text-white font-semibold text-sm hover:bg-[#1da851] transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" /> Activate on WhatsApp
                  </a>
                </div>
              ) : null}

              <div className="mt-5 pt-4 border-t border-border/60 flex justify-start">
                <Button
                  className="min-h-11 w-full sm:w-auto"
                  variant="outline"
                  onClick={() => {
                    setSubmitted(false); setWaConsent(false); setDeclarationAccepted(false); setErrorMsg(null); setEmailError(""); setPhotoError("");
                    setUtrNumber(""); setPaymentScreenshotUrl(""); setPaymentScreenshotPublicId(""); setCustomAnswers({});
                    setFoundProfile(null); setExistingRegistration(null); setMobileLookedUp(false); setRegistrationUpdated(false);
                    resetAutofillReveal();
                    setForm({
                      name: "", mobileNumber: "", email: "", city: "", role: "", age: "", gender: "", jerseyNumber: "", jerseySize: "", lowerSize: "",
                      achievements: "", availabilityDates: "",
                      cricheroUrl: "", photoUrl: "", photoPublicId: "", battingStyle: "", bowlingStyle: "", specialization: "",
                      canBat: null, canBowl: null, canKeep: null, battingHand: "", battingSpecialization: "", bowlingArm: "", bowlingSpecialization: "",
                      categoryId: "", teamId: "",
                    });
                    setSpecSelections({});
                  }}
                >
                  {registrationClosed ? "Update another profile" : "Register another player"}
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="reg-fields">
              {errorMsg ? (
                <div ref={errorNoticeRef}>
                  <RegNotice tone="error">{errorMsg}</RegNotice>
                </div>
              ) : null}

              {closedSelfUpdateMode ? (
                <RegNotice tone="pending">
                  Registration is closed. You can {closedUpdateEditable ? "update your photo, role, and sports specs" : "view your registration"}.
                  {closedUpdateEditable
                    ? " Other details are locked — contact your organiser to change them."
                    : scoringMode
                      ? " Profile edits are locked — contact your organiser."
                      : " Profile edits are locked because the auction has started — contact your organiser."}
                </RegNotice>
              ) : null}

              <RegSection
                step="1"
                title={closedSelfUpdateMode ? "Your registration" : "Personal details"}
                description={identityFieldsLocked ? "These details are locked. Contact your organiser to change them." : undefined}
              >
                <div className="reg-field">
                  <RegLabel htmlFor="register-mobile" marker="required" locked={identityFieldsLocked}>Mobile number</RegLabel>
                  <div className="relative">
                    <Input
                      id="register-mobile"
                      required
                      value={form.mobileNumber}
                      onChange={e => handleMobileChange(e.target.value)}
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      maxLength={10}
                      disabled={identityFieldsLocked}
                      readOnly={identityFieldsLocked}
                      aria-describedby="register-mobile-status"
                    />
                    {lookupLoading ? (
                      <Loader2 className="absolute right-3 top-3.5 w-4 h-4 animate-spin text-primary" aria-hidden="true" />
                    ) : null}
                  </div>
                  <div id="register-mobile-status" aria-live="polite">
                    {lookupLoading ? <p className="reg-hint">Checking your mobile number in our player database…</p> : null}
                    {!lookupLoading && form.mobileNumber.length >= 10 ? (
                      <PlayerIdentityVerificationPanel
                        mobileNumber={form.mobileNumber}
                        registrationCode={registrationCode}
                        identityState={identityState}
                        authenticated={identityAuthenticated || Boolean(playerUpdateToken)}
                        signupVerified={Boolean(signupOtpChallengeToken)}
                        signupPin={signupPin}
                        onSignupPinChange={setSignupPin}
                        onAuthenticated={handleIdentityAuthenticated}
                        onSignupOtpVerified={(token) => setSignupOtpChallengeToken(token)}
                        onOpenReportDialog={(cat) => {
                          if (cat) setReportDefaultCategory(cat);
                          setReportDialogOpen(true);
                        }}
                      />
                    ) : null}
                    {!lookupLoading && (form.mobileNumber.length < 10 || !identityState) ? (
                      <div className="mt-1.5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setReportDefaultCategory("incorrect_profile");
                            setReportDialogOpen(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          <Flag className="h-3 w-3" />
                          Report mobile / identity issue to Admin
                        </button>
                      </div>
                    ) : null}
                    {!lookupLoading && verificationRequired ? (
                      <div className="mt-2 space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                        <RegNotice tone="pending">
                          This mobile number is already registered in this tournament. Verify via OTP to load and update your details.
                        </RegNotice>
                        {otpInfo ? <p className="text-xs text-emerald-700">{otpInfo}</p> : null}
                        {otpError ? <p className="text-xs text-destructive">{otpError}</p> : null}
                        {!otpSent ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={otpSending}
                            onClick={() => void handleSendOtp(false)}
                          >
                            {otpSending ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                            Send OTP to verify
                          </Button>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="Enter 6-digit OTP"
                              value={otpCode}
                              onChange={e => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                              className="w-40"
                              aria-label="6-digit OTP"
                            />
                            <Button
                              type="button"
                              size="sm"
                              disabled={otpVerifying}
                              onClick={() => void handleVerifyOtp()}
                            >
                              {otpVerifying ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                              Verify OTP
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={otpSending}
                              onClick={() => void handleSendOtp(true)}
                            >
                              Resend OTP
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : null}
                    {!lookupLoading && existingRegistration ? (
                      <RegNotice tone="pending">
                        {closedSelfUpdateMode
                          ? closedUpdateEditable
                            ? "You're already registered. Update photo, role, and sports specs below."
                            : "You're already registered. Profile is view-only — contact your organiser to make changes."
                          : scoringMode
                            ? "You're already registered in this tournament. Update your profile below — team assignment won't change."
                            : "You're already registered in this tournament. Update your profile below — auction status and team assignment won't change."}
                      </RegNotice>
                    ) : null}
                    {welcomeBack ? (
                      <div className="reg-welcome">
                        <CheckCircle2 className="reg-welcome-icon" aria-hidden="true" />
                        <p>
                          <strong>Welcome back! Your details are filled in.</strong>
                          <span>Please review and edit if needed.</span>
                        </p>
                      </div>
                    ) : null}
                  </div>
                  {closedSelfUpdateMode ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 self-start px-0"
                      onClick={() => {
                        prevRoleRef.current = "";
                        setExistingRegistration(null);
                        setFoundProfile(null);
                        setMobileLookedUp(false);
                        setVerificationRequired(false);
                        setPlayerUpdateToken(null);
                        setOtpSent(false);
                        setOtpCode("");
                        setOtpError(null);
                        setOtpInfo(null);
                        resetAutofillReveal();
                        setErrorMsg(null);
                        setForm(prev => ({
                          ...prev,
                          mobileNumber: "",
                          name: "",
                          email: "",
                          city: "",
                          age: "",
                          gender: "",
                          role: "",
                          photoUrl: "",
                          photoPublicId: "",
                          battingStyle: "",
                          bowlingStyle: "",
                          specialization: "",
                          jerseyNumber: "",
                          jerseySize: "",
                          lowerSize: "",
                          achievements: "",
                          cricheroUrl: "",
                          availabilityDates: "",
                          categoryId: "",
                        }));
                        setSpecSelections({});
                      }}
                    >
                      Use a different mobile
                    </Button>
                  ) : null}
                </div>

                {showEmail ? (
                  <div className={emailAuto.className ? `reg-field ${emailAuto.className}` : "reg-field"} style={emailAuto.style}>
                    <RegLabel
                      htmlFor="register-email"
                      marker={requireEmail ? "required" : "optional"}
                      locked={identityFieldsLocked}
                      autofilled={emailAuto.autofilled}
                    >
                      Email address
                    </RegLabel>
                    <Input
                      id="register-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={form.email}
                      onChange={e => {
                        if (!identityFieldsLocked) {
                          f("email", e.target.value);
                          if (emailError) setEmailError("");
                        }
                      }}
                      className={emailError ? "border-destructive focus-visible:ring-destructive" : undefined}
                      disabled={identityFieldsLocked}
                      readOnly={identityFieldsLocked}
                    />
                    {emailError ? (
                      <p className="text-xs text-destructive mt-1">{emailError}</p>
                    ) : null}
                  </div>
                ) : null}

                <div className={nameAuto.className ? `reg-field ${nameAuto.className}` : "reg-field"} style={nameAuto.style}>
                  <RegLabel htmlFor="register-name" marker="required" locked={identityFieldsLocked} autofilled={nameAuto.autofilled}>Full name</RegLabel>
                  <Input
                    id="register-name"
                    required
                    value={form.name}
                    onChange={e => f("name", e.target.value)}
                    autoComplete="name"
                    disabled={identityFieldsLocked}
                    readOnly={identityFieldsLocked}
                  />
                  {identityFieldsLocked ? <p className="reg-hint">To change this, contact your organiser.</p> : null}
                </div>

                {showProfileDetails ? (
                  <div className="reg-grid-3">
                    {showCity ? (
                      <div className={cityAuto.className ? `reg-field ${cityAuto.className}` : "reg-field"} style={cityAuto.style}>
                        <RegLabel htmlFor="register-city" marker={requireCity ? "required" : "optional"} locked={identityFieldsLocked} autofilled={cityAuto.autofilled}>City</RegLabel>
                        <CityAutocomplete
                          id="register-city"
                          value={form.city}
                          onChange={v => { if (!identityFieldsLocked) f("city", v); }}
                          disabled={identityFieldsLocked}
                          showHint={false}
                        />
                      </div>
                    ) : null}
                    {showAge ? (
                      <div className={ageAuto.className ? `reg-field ${ageAuto.className}` : "reg-field"} style={ageAuto.style}>
                        <RegLabel htmlFor="register-age" marker={requireAge ? "required" : "optional"} locked={identityFieldsLocked} autofilled={ageAuto.autofilled}>Age</RegLabel>
                        <Input
                          id="register-age"
                          type="number"
                          inputMode="numeric"
                          value={form.age}
                          onChange={e => f("age", e.target.value)}
                          disabled={identityFieldsLocked}
                          readOnly={identityFieldsLocked}
                        />
                      </div>
                    ) : null}
                    {showGender ? (
                      <PlayerGenderSelect
                        id="register-gender"
                        value={form.gender}
                        onChange={(v) => { if (!identityFieldsLocked) f("gender", v); }}
                        marker={requireGender ? "required" : "optional"}
                        contentClassName={registrationSelectContentClass}
                        disabled={identityFieldsLocked}
                        className={genderAuto.className || undefined}
                        style={genderAuto.style}
                        autofilled={genderAuto.autofilled}
                      />
                    ) : null}
                  </div>
                ) : null}
                {showProfileDetails && identityFieldsLocked ? (
                  <p className="reg-hint">To change these details, contact your organiser.</p>
                ) : null}
              </RegSection>

              <RegSection
                step="2"
                title="Playing profile"
                description={closedUpdateReadOnly ? "This profile is view only." : undefined}
              >
                {closedSelfUpdateMode ? (
                  <p className="reg-hint">
                    {closedUpdateEditable
                      ? "You can edit your photo, role, and sports specs."
                      : scoringMode
                        ? "View only."
                        : "View only — the auction has started."}
                  </p>
                ) : null}

                {isCricket && cricketConfig ? (
                  <CricketClassificationFields
                    config={cricketConfig}
                    selectContentClassName={registrationSelectContentClass}
                    triggerClassName="h-11 min-h-11 text-base md:text-sm"
                    roleOptions={[...cricketConfig.roles]
                      .filter((r) => r.active)
                      .sort((a, b) => a.displayOrder - b.displayOrder)
                      .map((r) => ({ value: r.roleName, label: r.roleName }))}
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
                ) : (
                <>
                <div className={roleAuto.className ? `reg-field ${roleAuto.className}` : "reg-field"} style={roleAuto.style}>
                  <RegLabel htmlFor="register-role" marker={requireRole ? "required" : "optional"} autofilled={roleAuto.autofilled}>Role</RegLabel>
                  <Select
                    value={form.role || undefined}
                    onValueChange={v => f("role", v)}
                    disabled={closedUpdateReadOnly}
                  >
                    <SelectTrigger id="register-role"><SelectValue /></SelectTrigger>
                    <SelectContent className={registrationSelectContentClass}>
                      {roles.length > 0
                        ? roles.map(r => (
                            <SelectItem key={r.id} value={r.roleName}>{r.roleName}</SelectItem>
                          ))
                        : (
                          <SelectItem value="Player">Player</SelectItem>
                        )
                      }
                    </SelectContent>
                  </Select>
                </div>

                {specs.length > 0 ? (
                  [...specs].sort((a, b) => a.displayOrder - b.displayOrder).map(group => {
                    const specAuto = autofillAttrs(`spec:${group.id}`);
                    return (
                    <div key={group.id} className={specAuto.className ? `reg-field ${specAuto.className}` : "reg-field"} style={specAuto.style}>
                      <RegLabel htmlFor={`register-spec-${group.id}`} marker={group.optional ? "optional" : "required"} autofilled={specAuto.autofilled}>
                        {group.groupName}
                      </RegLabel>
                      {group.options.length > 0 ? (
                        <Select
                          value={specSelections[group.id] ?? ""}
                          onValueChange={v => {
                            setSpecSelections(prev => ({ ...prev, [group.id]: v }));
                            const sorted = [...specs].sort((a, b) => a.displayOrder - b.displayOrder);
                            const idx = sorted.findIndex(g => g.id === group.id);
                            if (idx === 0) f("battingStyle", v);
                            else if (idx === 1) f("bowlingStyle", v);
                            else if (idx === 2) f("specialization", v);
                          }}
                          disabled={closedUpdateReadOnly}
                        >
                          <SelectTrigger id={`register-spec-${group.id}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className={registrationSelectContentClass}>
                            {group.options.map(opt => (
                              <SelectItem key={opt.id} value={opt.optionName}>
                                {opt.optionName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          id={`register-spec-${group.id}`}
                          value={specSelections[group.id] ?? ""}
                          onChange={e => {
                            const v = e.target.value;
                            setSpecSelections(prev => ({ ...prev, [group.id]: v }));
                            const sorted = [...specs].sort((a, b) => a.displayOrder - b.displayOrder);
                            const idx = sorted.findIndex(g => g.id === group.id);
                            if (idx === 0) f("battingStyle", v);
                            else if (idx === 1) f("bowlingStyle", v);
                            else if (idx === 2) f("specialization", v);
                          }}
                          disabled={closedUpdateReadOnly}
                          readOnly={closedUpdateReadOnly}
                        />
                      )}
                    </div>
                    );
                  })
                ) : sportCaps.hasLegacyCricketSpecs ? (
                  <div className="reg-grid-2">
                    <div className={battingAuto.className ? `reg-field ${battingAuto.className}` : "reg-field"} style={battingAuto.style}>
                      <RegLabel htmlFor="register-batting" marker="optional" autofilled={battingAuto.autofilled}>Batting style</RegLabel>
                      <Select
                        value={form.battingStyle || undefined}
                        onValueChange={v => f("battingStyle", v)}
                        disabled={closedUpdateReadOnly}
                      >
                        <SelectTrigger id="register-batting">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className={registrationSelectContentClass}>
                          <SelectItem value="Right Hand Bat">Right Hand Bat</SelectItem>
                          <SelectItem value="Left Hand Bat">Left Hand Bat</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className={bowlingAuto.className ? `reg-field ${bowlingAuto.className}` : "reg-field"} style={bowlingAuto.style}>
                      <RegLabel htmlFor="register-bowling" marker="optional" autofilled={bowlingAuto.autofilled}>Bowling style</RegLabel>
                      <Select
                        value={form.bowlingStyle || undefined}
                        onValueChange={v => f("bowlingStyle", v)}
                        disabled={closedUpdateReadOnly}
                      >
                        <SelectTrigger id="register-bowling">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className={registrationSelectContentClass}>
                          <SelectItem value="Right-arm fast">Right-arm fast</SelectItem>
                          <SelectItem value="Right-arm medium">Right-arm medium</SelectItem>
                          <SelectItem value="Right-arm spin">Right-arm spin</SelectItem>
                          <SelectItem value="Left-arm fast">Left-arm fast</SelectItem>
                          <SelectItem value="Left-arm spin">Left-arm spin</SelectItem>
                          <SelectItem value="None">None</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className={specializationAuto.className ? `reg-field reg-span-2 ${specializationAuto.className}` : "reg-field reg-span-2"} style={specializationAuto.style}>
                      <RegLabel htmlFor="register-specialization" marker="optional" autofilled={specializationAuto.autofilled}>Specialization</RegLabel>
                      <Input
                        id="register-specialization"
                        value={form.specialization}
                        onChange={e => f("specialization", e.target.value)}
                        disabled={closedUpdateReadOnly}
                        readOnly={closedUpdateReadOnly}
                      />
                    </div>
                  </div>
                ) : null}
                </>
                )}

                {playerBidValueMode && !existingRegistration && bidValueOptions.length > 0 ? (
                  <div className="reg-field">
                    <RegLabel htmlFor="register-bid" marker="required">Bid value</RegLabel>
                    <Select value={selectedBidValue} onValueChange={setSelectedBidValue} required>
                      <SelectTrigger id="register-bid">
                        <SelectValue placeholder="Choose your bid value" />
                      </SelectTrigger>
                      <SelectContent className={registrationSelectContentClass}>
                        {bidValueOptions.map((amount) => (
                          <SelectItem key={amount} value={String(amount)}>
                            {formatIndianRupee(amount, auctionUnit)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                {showJersey ? (
                  <div className="reg-field">
                    <div className={
                      ((fieldVisibility.jerseyNumber ? 1 : 0) + (fieldVisibility.jerseySize ? 1 : 0) + (fieldVisibility.lowerSize ? 1 : 0)) >= 3
                        ? "reg-grid-3"
                        : ((fieldVisibility.jerseyNumber ? 1 : 0) + (fieldVisibility.jerseySize ? 1 : 0) + (fieldVisibility.lowerSize ? 1 : 0)) === 2
                          ? "reg-grid-2"
                          : ""
                    }>
                      {fieldVisibility.jerseyNumber ? (
                        <div className={jerseyNumberAuto.className ? `reg-field ${jerseyNumberAuto.className}` : "reg-field"} style={jerseyNumberAuto.style}>
                          <RegLabel htmlFor="register-jersey-number" marker={requireJerseyNumber ? "required" : "optional"} locked={identityFieldsLocked} autofilled={jerseyNumberAuto.autofilled}>Jersey number</RegLabel>
                          <Input
                            id="register-jersey-number"
                            value={form.jerseyNumber}
                            onChange={e => f("jerseyNumber", e.target.value)}
                            inputMode="numeric"
                            disabled={identityFieldsLocked}
                            readOnly={identityFieldsLocked}
                          />
                        </div>
                      ) : null}
                      {fieldVisibility.jerseySize ? (
                        <JerseySizeSelect
                          id="register-jersey-size"
                          value={form.jerseySize}
                          onChange={v => { if (!identityFieldsLocked) f("jerseySize", v); }}
                          marker={requireJerseySize ? "required" : "optional"}
                          contentClassName={registrationSelectContentClass}
                          disabled={identityFieldsLocked}
                          className={jerseySizeAuto.className || undefined}
                          style={jerseySizeAuto.style}
                          autofilled={jerseySizeAuto.autofilled}
                        />
                      ) : null}
                      {fieldVisibility.lowerSize ? (
                        <LowerSizeSelect
                          id="register-lower-size"
                          value={form.lowerSize}
                          onChange={v => { if (!identityFieldsLocked) f("lowerSize", v); }}
                          marker={requireLowerSize ? "required" : "optional"}
                          contentClassName={registrationSelectContentClass}
                          disabled={identityFieldsLocked}
                          className={lowerSizeAuto.className || undefined}
                          style={lowerSizeAuto.style}
                          autofilled={lowerSizeAuto.autofilled}
                        />
                      ) : null}
                    </div>
                    {identityFieldsLocked ? <p className="reg-hint">To change kit details, contact your organiser.</p> : null}
                  </div>
                ) : null}

                {!scoringMode && showMatchAvailability ? renderMatchAvailability() : null}

                {showAchievements ? (
                  <div className={achievementsAuto.className ? `reg-field ${achievementsAuto.className}` : "reg-field"} style={achievementsAuto.style}>
                    <RegLabel htmlFor="register-achievements" marker={requireAchievements ? "required" : "optional"} locked={identityFieldsLocked} autofilled={achievementsAuto.autofilled}>Achievements / bio</RegLabel>
                    <Input
                      id="register-achievements"
                      value={form.achievements}
                      onChange={e => f("achievements", e.target.value)}
                      disabled={identityFieldsLocked}
                      readOnly={identityFieldsLocked}
                    />
                    {identityFieldsLocked ? <p className="reg-hint">To change this, contact your organiser.</p> : null}
                  </div>
                ) : null}

                {showCrichero ? (
                  <div className={cricheroAuto.className ? `reg-field ${cricheroAuto.className}` : "reg-field"} style={cricheroAuto.style}>
                    <RegLabel htmlFor="register-crichero" marker={requireCrichero ? "required" : "optional"} locked={identityFieldsLocked} autofilled={cricheroAuto.autofilled}>Crichero profile URL</RegLabel>
                    {identityFieldsLocked ? <p className="reg-hint">To change this, contact your organiser.</p> : null}
                    <Input
                      id="register-crichero"
                      value={form.cricheroUrl}
                      onChange={e => f("cricheroUrl", e.target.value)}
                      type="url"
                      inputMode="url"
                      disabled={identityFieldsLocked}
                      readOnly={identityFieldsLocked}
                    />
                  </div>
                ) : null}

                <div ref={photoFieldRef} className={photoAuto.className ? `reg-field ${photoAuto.className}` : "reg-field"} style={photoAuto.style}>
                  <RegLabel marker={requirePhoto ? "required" : "optional"} locked={closedUpdateReadOnly} autofilled={photoAuto.autofilled}>Player photo</RegLabel>
                  <div className="reg-photo">
                    <div className="reg-photo-preview" data-invalid={photoError ? "true" : "false"}>
                      {form.photoUrl ? (
                        <img
                          src={form.photoUrl}
                          alt="Player photo preview"
                          onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                        />
                      ) : (
                        <User className="w-5 h-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="reg-photo-actions">
                      {!closedUpdateReadOnly ? (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11"
                            onClick={() => setPhotoEditorOpen(true)}
                          >
                            {form.photoUrl ? <><Pencil className="w-4 h-4" /> Replace photo</> : <><Upload className="w-4 h-4" /> Upload photo</>}
                          </Button>
                          {form.photoUrl ? (
                            <Button
                              type="button"
                              variant="ghost"
                              className="min-h-11 text-destructive hover:text-destructive"
                              onClick={() => { f("photoUrl", ""); f("photoPublicId", ""); }}
                            >
                              <X className="w-4 h-4" /> Remove
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                  {photoError ? (
                    <p id="register-photo-error" className="text-sm text-destructive" role="alert">{photoError}</p>
                  ) : closedUpdateReadOnly ? (
                    <p id="register-photo-hint" className="reg-hint">To change your photo, contact your organiser.</p>
                  ) : null}
                  <ImageEditorDialog
                    open={photoEditorOpen}
                    onClose={() => setPhotoEditorOpen(false)}
                    initialUrl={form.photoUrl || undefined}
                    aspect={PLAYER_PHOTO_ASPECT}
                    title="Player Photo"
                    exportMaxWidthOrHeight={PLAYER_PHOTO_WIDTH}
                    exportMaxSizeMB={PLAYER_PHOTO_EXPORT_MAX_MB}
                    exportHint="Higher resolution for sharp LED display — use a clear, well-lit photo."
                    onSave={upload => {
                      f("photoUrl", upload.url);
                      f("photoPublicId", upload.publicId);
                      setPhotoError("");
                    }}
                  />
                </div>

                {scoringMode && (showCategorySelect || showMatchAvailability || teams.length > 0) ? (
                  <div className="reg-fields">
                    <h3 className="reg-subhead">Tournament details</h3>
                    {teams.length > 0 ? (
                      <div className={teamAuto.className ? `reg-field ${teamAuto.className}` : "reg-field"} style={teamAuto.style}>
                        <RegLabel htmlFor="register-team" marker="optional" locked={identityFieldsLocked} autofilled={teamAuto.autofilled}>Team</RegLabel>
                        <Select
                          value={form.teamId || "none"}
                          onValueChange={(v) => f("teamId", v === "none" ? "" : v)}
                          disabled={identityFieldsLocked}
                        >
                          <SelectTrigger id="register-team">
                            <SelectValue placeholder="Select team (optional)" />
                          </SelectTrigger>
                          <SelectContent className={registrationSelectContentClass}>
                            <SelectItem value="none">Not in a team / assign later</SelectItem>
                            {teams.map((t) => (
                              <SelectItem key={t.id} value={String(t.id)}>
                                {t.name} {t.shortName ? `(${t.shortName})` : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    {showCategorySelect ? (
                      <div className={categoryAuto.className ? `reg-field ${categoryAuto.className}` : "reg-field"} style={categoryAuto.style}>
                        <RegLabel htmlFor="register-category" marker="optional" autofilled={categoryAuto.autofilled}>Category</RegLabel>
                        <Select
                          value={form.categoryId || "none"}
                          onValueChange={(v) => f("categoryId", v === "none" ? "" : v)}
                          disabled={identityFieldsLocked}
                        >
                          <SelectTrigger id="register-category">
                            <SelectValue placeholder="Select category (optional)" />
                          </SelectTrigger>
                          <SelectContent className={registrationSelectContentClass}>
                            <SelectItem value="none">Assign later</SelectItem>
                            {publicCategories.map((cat: { id: number; name: string }) => (
                              <SelectItem key={cat.id} value={String(cat.id)}>
                                {cat.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    {showMatchAvailability ? renderMatchAvailability() : null}
                  </div>
                ) : null}
              </RegSection>

              {hasCustomQuestionsSection ? (
                <RegSection
                  step={customQuestionsStep}
                  title="Additional questions"
                  description="Please provide the information requested by the organiser."
                >
                  {customQuestions.map((q) => {
                    const val = customAnswers[q.id];
                    return (
                      <div key={q.id} className="reg-field">
                        <RegLabel htmlFor={`custom_q_${q.id}`} marker={q.required ? "required" : "optional"}>
                          {q.label}
                        </RegLabel>

                        {q.type === "short_text" ? (
                          <Input
                            id={`custom_q_${q.id}`}
                            type="text"
                            value={typeof val === "string" ? val : ""}
                            onChange={(e) => handleCustomAnswerChange(q.id, e.target.value)}
                            placeholder="Your answer"
                            disabled={registerPending}
                          />
                        ) : q.type === "number" ? (
                          <Input
                            id={`custom_q_${q.id}`}
                            type="number"
                            value={val !== undefined && val !== null ? val : ""}
                            onChange={(e) =>
                              handleCustomAnswerChange(
                                q.id,
                                e.target.value === "" ? "" : Number(e.target.value),
                              )
                            }
                            placeholder="Enter a number"
                            disabled={registerPending}
                          />
                        ) : q.type === "dropdown" ? (
                          <Select
                            value={typeof val === "string" ? val : ""}
                            onValueChange={(newVal) => handleCustomAnswerChange(q.id, newVal)}
                            disabled={registerPending}
                          >
                            <SelectTrigger id={`custom_q_${q.id}`}>
                              <SelectValue placeholder="Select an option" />
                            </SelectTrigger>
                            <SelectContent className={registrationSelectContentClass}>
                              {(q.options || []).map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : q.type === "single_choice" ? (
                          <div className="space-y-2 pt-1">
                            {(q.options || []).map((opt) => (
                              <label
                                key={opt}
                                className="flex items-center gap-2.5 text-sm cursor-pointer select-none"
                              >
                                <input
                                  type="radio"
                                  name={`custom_q_${q.id}`}
                                  checked={val === opt}
                                  onChange={() => handleCustomAnswerChange(q.id, opt)}
                                  disabled={registerPending}
                                  className="w-4 h-4 text-primary focus:ring-primary"
                                />
                                <span className="text-foreground">{opt}</span>
                              </label>
                            ))}
                          </div>
                        ) : q.type === "multiple_choice" ? (
                          <div className="space-y-2 pt-1">
                            {(q.options || []).map((opt) => {
                              const arr: string[] = Array.isArray(val) ? val : [];
                              const checked = arr.includes(opt);
                              return (
                                <label
                                  key={opt}
                                  className="flex items-center gap-2.5 text-sm cursor-pointer select-none"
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
                                    disabled={registerPending}
                                    className="w-4 h-4 rounded text-primary focus:ring-primary"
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
                </RegSection>
              ) : null}

              {showPaymentSection ? (
                <RegSection
                  step={paymentSectionStep}
                  title="Payment"
                  description="Complete tournament registration payment and upload proof"
                >
                  <RegistrationPaymentFormSection
                    registrationFee={registrationFee}
                    upiId={upiId}
                    verificationMethod={verificationMethod}
                    utrNumber={utrNumber}
                    paymentScreenshotUrl={paymentScreenshotUrl}
                    onUtrChange={setUtrNumber}
                    onScreenshotChange={(url, publicId) => {
                      setPaymentScreenshotUrl(url);
                      setPaymentScreenshotPublicId(publicId ?? "");
                    }}
                    tournamentName={tournament.name}
                    disabled={registerPending}
                  />
                </RegSection>
              ) : null}

              {showDeclarationSection ? (
                <RegSection
                  step={declarationSectionStep}
                  title={
                    declarationRequired && showWhatsappConsent
                      ? "Declaration & consent"
                      : declarationRequired
                        ? "Tournament declaration"
                        : "Communication preferences"
                  }
                  description={
                    declarationRequired
                      ? "Review and accept tournament rules to complete your registration"
                      : "Choose how you receive tournament match notifications"
                  }
                >
                  {declarationRequired ? (
                    <div className="rounded-xl border border-border/80 bg-card/60 p-4 sm:p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                          <h3 className="text-sm font-bold text-foreground">
                            Tournament Rules & Declaration
                            <span className="text-destructive font-bold text-sm leading-none ml-1" aria-hidden="true">*</span>
                          </h3>
                        </div>
                        <span className="reg-badge reg-badge--req">Required</span>
                      </div>

                      <ol className="reg-declaration space-y-2 pl-4 list-decimal text-sm leading-relaxed text-foreground/90">
                        {declarationPoints.map((point: string, i: number) => (
                          <li key={i}>{point}</li>
                        ))}
                      </ol>

                      <label
                        htmlFor="register-declaration"
                        className={`flex items-start gap-3 p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                          declarationAccepted
                            ? "border-primary/60 bg-primary/5 shadow-xs"
                            : "border-border/80 bg-background hover:bg-muted/30"
                        }`}
                      >
                        <input
                          id="register-declaration"
                          type="checkbox"
                          checked={declarationAccepted}
                          onChange={(e) => setDeclarationAccepted(e.target.checked)}
                          className="w-5 h-5 rounded text-primary focus:ring-primary shrink-0 mt-0.5 cursor-pointer"
                        />
                        <span className="text-sm font-semibold text-foreground leading-snug">
                          I have read, understood, and accept all tournament declarations
                        </span>
                      </label>
                    </div>
                  ) : null}

                  {showWhatsappConsent ? (
                    <div className="rounded-xl border border-border/80 bg-card/40 p-4 space-y-2.5 text-left">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <h3 className="text-sm font-bold text-foreground">
                            WhatsApp Match & Auction Alerts
                            <span className="text-destructive font-bold text-sm leading-none ml-1" aria-hidden="true">*</span>
                          </h3>
                        </div>
                        <span className="reg-badge reg-badge--req">Required</span>
                      </div>

                      <label className="flex items-start gap-3 cursor-pointer select-none pt-1" htmlFor="register-whatsapp">
                        <input
                          id="register-whatsapp"
                          type="checkbox"
                          checked={waConsent}
                          onChange={(e) => setWaConsent(e.target.checked)}
                          className="w-5 h-5 rounded text-primary focus:ring-primary shrink-0 mt-0.5 cursor-pointer"
                        />
                        <span className="text-sm font-medium text-foreground leading-snug">
                          I confirm consent to receive tournament alerts, schedule updates, and auction notifications on WhatsApp
                        </span>
                      </label>
                      <p className="text-xs text-muted-foreground pl-8 leading-relaxed">
                        I authorize BIDWAR to send tournament schedule changes, match notifications, and auction alerts to my registered mobile number. Consent can be withdrawn at any time by replying STOP on WhatsApp.
                      </p>
                    </div>
                  ) : null}
                </RegSection>
              ) : null}

              <div className="reg-actions">
                {declarationRequired && !declarationAccepted && !closedSelfUpdateMode ? (
                  <p id="register-submit-hint" className="reg-hint font-medium text-amber-700 dark:text-amber-400">
                    Accept the tournament declaration above to submit your registration.
                  </p>
                ) : !waConsent && !closedSelfUpdateMode ? (
                  <p id="register-submit-hint" className="reg-hint font-medium text-amber-700 dark:text-amber-400">
                    Confirm WhatsApp consent above to receive tournament notifications.
                  </p>
                ) : null}
                {closedUpdateReadOnly ? (
                  <RegNotice tone="info">Updates are locked — contact your organiser to change your photo or details.</RegNotice>
                ) : (
                  <Button
                    type="submit"
                    className="w-full min-h-12 text-base font-bold cursor-pointer"
                    disabled={registerPending || (!closedSelfUpdateMode && declarationRequired && !declarationAccepted) || (!closedSelfUpdateMode && !waConsent)}
                    aria-describedby={declarationRequired && !declarationAccepted ? "register-submit-hint" : undefined}
                  >
                    {registerPending ? (
                      <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting…</>
                    ) : existingRegistration ? (
                      closedSelfUpdateMode ? "Update photo and specs" : "Update registration"
                    ) : (
                      "Submit registration"
                    )}
                  </Button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
      <ReportIdentityDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        defaultMobile={form.mobileNumber}
        registrationCode={registrationCode}
        tournamentId={tournament?.id}
        playerId={existingRegistration?.id}
        defaultCategory={reportDefaultCategory}
      />
    </RegistrationFrame>
  );
}
