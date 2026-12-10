import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useLocation, useSearch } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useBranding } from "@/hooks/use-branding";
import { useOrganizerAccountAuth } from "@/hooks/use-auth";
import { useOrganizerInactivityLogout } from "@/hooks/use-organizer-inactivity-logout";
import { GlobalLoadingScreen } from "@/components/global-loading-screen";
import { AdminLockWarning } from "@/components/admin-lock-warning";
import { TournamentCreationWizard } from "@/components/tournament-creation/tournament-creation-wizard";
import { cn } from "@/lib/utils";
import {
  signupEmail,
  signupVerify,
  signupComplete,
  setOrganizerPassword,
  fetchAuthConfig,
  fetchLoginGuardStatus,
  loginOrganizerAccount,
  type LoginGuardStatus,
  checkOrganizerAuth,
  logoutOrganizerAccount,
  createOrganizerTournament,
  sendPhoneVerifyOtp,
  verifyPhoneOtp,
  sendOtp,
  resendOtp,
  verifyOtpAndReset,
} from "@/lib/auth";
import {
  clearOrganizerClientState,
  patchOrganizerAccountAuthOrganizer,
  setOrganizerAccountAuthData,
  syncOrganizerAccountAuth,
} from "@/lib/organizer-account-auth-cache";
import { cldUrl } from "@/lib/cloudinary";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LogOut, Trophy, ExternalLink, RefreshCw, ShieldCheck, Search,
  Phone, Lock, User, Gavel, Plus, AlertTriangle, CheckCircle2,
  Eye, EyeOff, ArrowLeft, KeyRound, CheckCheck, RotateCcw, Settings, Clock, Mail, Info,
  Download, Loader2, Radio, MoreVertical, Calendar, MapPin, SlidersHorizontal, Share2, Tv, Zap, X,
  MessageCircle, MessageSquare, Copy, Check, Headphones, BookOpen, ArrowRight, ChevronDown,
} from "lucide-react";
import { SITE_CONTACT } from "@/lib/public-site-links";
import { useToast } from "@/hooks/use-toast";
import { parseIndianMobile, sanitizeMobileInput } from "@workspace/api-base/mobile";
import { TrialLicenseBadge } from "@/components/trial-license-badge";
import { RequestTournamentLicenseModal } from "@/components/request-tournament-license-modal";
import { isOrganizerAccountLocked } from "@workspace/api-base/organizer-account";
import { getBrandLogoAlt, getBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import { navigateAfterOrganizerAuth } from "@/lib/navigate-after-organizer-auth";
import { trackOrganizerSignupConversion } from "@/lib/google-ads-conversion";
import { formatDateRange } from "@/lib/public-tournament-utils";
import {
  getOrganizerAuctionStatusLabel,
  getOrganizerLicenseBadgeKind,
  isOrganizerTournamentActive,
  isOrganizerTournamentCompleted,
  resolveOrganizerAuctionCta,
  resolveOrganizerScoringCta,
  type OrganizerModuleCtaState,
} from "@/lib/organizer-tournament-display";
import { scoringAppHomePath } from "@workspace/api-base/scoring-urls";
import { auctionOverviewPath, resolveScoringEntryPath } from "@/lib/tournament-navigation";
import { downloadAuctionRulesPdf } from "@/lib/auction-rules-download";
import { sortOrganizerTournaments } from "@/lib/organizer-tournament-list";
import "@/styles/organizer-dashboard-premium.css";

const authLoginPreset = getBrandSurfacePreset("organizer-auth");
const organizerHeaderPreset = getBrandSurfacePreset("organizer-dashboard-header");

type OrganizerInfo = {
  id: number; name: string; email: string | null; mobile: string | null;
  photoUrl?: string | null; licenseStatus: string; maxTournaments: number; hasPassword?: boolean;
  needsMobile?: boolean; incompleteProfile?: boolean; phoneVerified?: boolean;
};
type Tournament = {
  id: number; name: string; sport: string; status: string;
  licenseStatus: string; city: string | null; venue: string | null; auctionDate: string | null; createdAt: string;
  basePurse?: number | null;
  minBid?: number | null;
  timerSeconds?: number | null;
  bidTimerSeconds?: number | null;
  minimumSquadSize?: number | null;
  bidTiers?: string | null;
  bidTier1UpTo?: number | null;
  bidTier1Increment?: number | null;
  bidTier2UpTo?: number | null;
  bidTier2Increment?: number | null;
  bidTier3Increment?: number | null;
  auctionRulesPdfReady?: boolean;
  auctionRulesPdfBlockedReason?: string | null;
  auctionEnabled?: boolean;
  scoringEnabled?: boolean;
  logoUrl?: string | null;
  matchDates?: string | null;
};

/**
 * Resolve high-contrast color token class per sport for pill-free telemetry headers.
 */
function resolveSportLabelColorClass(sport?: string | null, onDark = false): string {
  const s = (sport || "").toLowerCase();
  if (s.includes("cricket")) return onDark ? "text-sky-300" : "text-[#0369A1]";
  if (s.includes("badminton")) return onDark ? "text-emerald-300" : "text-[#047857]";
  if (s.includes("football") || s.includes("soccer")) return onDark ? "text-indigo-300" : "text-[#4338CA]";
  if (s.includes("kabaddi")) return onDark ? "text-orange-300" : "text-[#C2410C]";
  if (s.includes("tennis") || s.includes("pickleball")) return onDark ? "text-lime-300" : "text-[#4D7C0F]";
  if (s.includes("basketball")) return onDark ? "text-amber-300" : "text-[#B45309]";
  return onDark ? "text-amber-300" : "text-slate-700";
}

/**
 * Crisp 14px vector icon per sport for telemetry card headers.
 */
function SportTechIcon({ sport, className }: { sport?: string | null; className?: string }) {
  const s = (sport || "").toLowerCase();
  if (s.includes("cricket")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M7 20V6M12 20V6M17 20V6M5.5 6h13" />
      </svg>
    );
  }
  if (s.includes("badminton")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="18" r="2.2" />
        <path d="M9.8 15.8 6 5l6 2.2L18 5l-3.8 10.8" />
        <path d="M12 15.5V7.2" />
      </svg>
    );
  }
  if (s.includes("football") || s.includes("soccer")) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="m12 7.5 3.5 2.6-1.3 4.1h-4.4L8.5 10.1 12 7.5Z" />
      </svg>
    );
  }
  return <Trophy className={className} aria-hidden />;
}

/**
 * Subtle sports-tech line-art watermark anchored in the bottom-right corner of tournament cards.
 */
function SportTechCardWatermark({ sport }: { sport?: string | null }) {
  const s = (sport || "").toLowerCase();
  if (s.includes("badminton")) {
    return (
      <svg className="od-card-watermark w-24 h-24 sm:w-28 sm:h-28" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="60" cy="92" r="9" />
        <path d="M51 84 32 28l28 11 28-11-19 56" />
        <path d="M60 83V39M42 56h36" />
      </svg>
    );
  }
  if (s.includes("cricket")) {
    return (
      <svg className="od-card-watermark w-24 h-24 sm:w-28 sm:h-28" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M40 100V28M60 100V28M80 100V28M34 28h52" />
        <path d="M22 100h76" />
        <path d="M26 76a46 46 0 0 1 68 0" strokeDasharray="5 5" />
      </svg>
    );
  }
  return (
    <svg className="od-card-watermark w-24 h-24 sm:w-28 sm:h-28" viewBox="0 0 120 120" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M36 26h48v24a24 24 0 0 1-48 0V26Z" />
      <path d="M36 34H22a10 10 0 0 0 10 14h4M84 34h14a10 10 0 0 1-10 14h-4" />
      <path d="M60 74v20M42 94h36" />
    </svg>
  );
}

function formatTournamentLocation(t: Tournament) {
  const city = (t.city || "").trim();
  const tournamentVenue = ((t as any).tournamentVenue || t.venue || "").trim();
  const auctionVenue = ((t as any).auctionVenue || "").trim();
  
  if (tournamentVenue && auctionVenue && tournamentVenue !== auctionVenue) {
    const tLoc = city && !tournamentVenue.toLowerCase().includes(city.toLowerCase()) ? `${tournamentVenue}, ${city}` : tournamentVenue;
    return `${tLoc} · Auction: ${auctionVenue}`;
  }
  const venue = tournamentVenue || auctionVenue;
  if (venue && city) {
    if (venue.toLowerCase().includes(city.toLowerCase())) {
      return venue;
    }
    return `${venue}, ${city}`;
  }
  return venue || city || null;
}

function formatTournamentDate(dateStr?: string | null) {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    }
  } catch {}
  return dateStr;
}

// ─── Tournament License Badge ─────────────────────────────────────────────────

function TournamentLicenseBadge({
  licenseStatus,
  auctionStatus,
}: {
  licenseStatus: string;
  auctionStatus: string;
}) {
  const kind = getOrganizerLicenseBadgeKind(licenseStatus, auctionStatus);
  if (kind === "live-ready") {
    return (
      <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[10px] gap-1 font-semibold" title="Live auction is activated">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Live Ready
      </Badge>
    );
  }
  if (kind === "auction-done") {
    return (
      <Badge className="bg-sky-500/15 text-sky-400 border-sky-500/30 text-[10px] gap-1 font-semibold" title="Auction has finished">
        <CheckCheck className="w-2.5 h-2.5" /> Done
      </Badge>
    );
  }
  return <TrialLicenseBadge />;
}


// ─── Create Tournament Modal ──────────────────────────────────────────────────

function AuthStepIndicator({ step, total }: { step: number; total: number }) {
  return (
    <p className="text-[11px] text-center text-muted-foreground">
      Step {step} of {total}
    </p>
  );
}

function CreateTournamentModal({
  open, onClose, onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (tournamentId?: number) => void;
}) {
  const [, navigate] = useLocation();
  const [createdTournament, setCreatedTournament] = useState<{
    id: number;
    name: string;
    auctionCode?: string | null;
    auctionEnabled?: boolean;
    scoringEnabled?: boolean;
    sport?: string;
  } | null>(null);

  function handleClose() {
    setCreatedTournament(null);
    onClose();
  }

  const isAuction = createdTournament?.auctionEnabled ?? true;
  const isScoring = createdTournament?.scoringEnabled ?? false;
  const sportSlug = (createdTournament?.sport || "cricket").toLowerCase();
  const isCricket = sportSlug.includes("cricket");
  const isBadminton = sportSlug.includes("badminton");

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
      <DialogContent className="bw-wizard-surface flex max-h-[min(94dvh,calc(100dvh-1rem))] w-[calc(100%-1rem)] max-w-[600px] flex-col gap-0 overflow-y-auto p-4 sm:p-5 border border-slate-200 shadow-2xl bg-white text-slate-900 rounded-2xl">
        <DialogHeader className="shrink-0 space-y-1 pb-2.5 mb-2.5 pr-8 text-left border-b border-slate-200">
          <DialogTitle className="flex items-center gap-2.5 text-base sm:text-lg font-display font-bold text-slate-900">
            <span className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              {createdTournament ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden />
              ) : (
                <Trophy className="w-4 h-4" aria-hidden />
              )}
            </span>
            <span className="flex flex-col">
              <span>{createdTournament ? "Tournament Created" : "Create Tournament"}</span>
              {!createdTournament && (
                <span className="text-[11px] font-medium text-slate-500 leading-tight mt-0.5">
                  Configure sport, modules, and event defaults
                </span>
              )}
            </span>
          </DialogTitle>
        </DialogHeader>

        {createdTournament ? (
          <div className="space-y-4 mt-2 text-center px-0.5">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" aria-hidden />
            </div>
            <p className="text-sm text-slate-600">
              {isScoring && !isAuction
                ? "Your tournament has been created successfully for Sports Scoring."
                : "Your tournament has been created successfully."}
            </p>

            {isAuction ? (
              <div className="flex flex-col items-center gap-1.5 py-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">LED Big Screen Code</span>
                <span className="font-mono text-2xl font-extrabold tracking-widest text-white bg-slate-900 border border-slate-800 rounded-xl px-6 py-2.5 shadow-sm">
                  {createdTournament.auctionCode}
                </span>
                <p className="text-xs text-slate-500 mt-2 max-w-xs leading-relaxed">
                  Open the LED Big Screen on your projector laptop. When prompted for a code, enter this code.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-3 px-4 rounded-xl border border-sky-200 bg-sky-50/70 my-1">
                <div className="flex items-center gap-2 text-sky-700 font-semibold text-sm">
                  <SportTechIcon sport={createdTournament.sport} className="w-4 h-4" />
                  <span className="capitalize">{createdTournament.sport || "Sports"} Scoring Workspace</span>
                </div>
                <p className="text-xs text-slate-600 max-w-sm leading-relaxed">
                  This tournament is configured for Sports Scoring only. You can now add participating teams, schedule matches, and run live scoring.
                </p>
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2 pt-1">
            {isAuction ? (
              <>
                <button
                  type="button"
                  className="bw-wizard-btn-primary w-full h-11 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                  onClick={() => {
                    const id = createdTournament.id;
                    handleClose();
                    navigate(`/tournament/${id}/teams`);
                  }}
                >
                  <span>Add Teams Now</span>
                  <ArrowRight className="w-4 h-4" aria-hidden />
                </button>
                <button
                  type="button"
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
                  onClick={handleClose}
                >
                  Back to My Tournaments
                </button>
              </>
            ) : (
              <>
                {isCricket ? (
                  <>
                    <button
                      type="button"
                      className="bw-wizard-btn-primary w-full h-11 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                      onClick={() => {
                        const id = createdTournament.id;
                        handleClose();
                        navigate(`/tournament/${id}/score/teams`);
                      }}
                    >
                      <span>Add Teams Now</span>
                      <ArrowRight className="w-4 h-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="w-full h-10 rounded-lg border border-sky-300 bg-sky-50/60 hover:bg-sky-50 text-sky-700 text-xs font-semibold cursor-pointer transition-colors"
                      onClick={() => {
                        const id = createdTournament.id;
                        handleClose();
                        navigate(`/tournament/${id}/score`);
                      }}
                    >
                      Open Cricket Scoring Hub
                    </button>
                  </>
                ) : isBadminton ? (
                  <button
                    type="button"
                    className="bw-wizard-btn-primary w-full h-11 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    onClick={() => {
                      const id = createdTournament.id;
                      handleClose();
                      navigate(`/tournament/${id}/badminton`);
                    }}
                  >
                    <span>Open Badminton Scoring</span>
                    <ArrowRight className="w-4 h-4" aria-hidden />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="bw-wizard-btn-primary w-full h-11 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                    onClick={() => {
                      const id = createdTournament.id;
                      handleClose();
                      navigate(resolveScoringEntryPath(id, createdTournament.sport));
                    }}
                  >
                    <span>Open Scoring Hub</span>
                    <ArrowRight className="w-4 h-4" aria-hidden />
                  </button>
                )}
                <button
                  type="button"
                  className="w-full h-10 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer transition-colors"
                  onClick={handleClose}
                >
                  Back to My Tournaments
                </button>
              </>
            )}
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <TournamentCreationWizard
              mode="dialog"
              onCancel={handleClose}
              submit={async (payload) => {
                const r = await createOrganizerTournament(payload);
                if (!r.success) return { success: false as const, error: r.error || "Create failed" };
                return {
                  success: true as const,
                  tournament: {
                    id: r.tournament!.id,
                    name: r.tournament!.name,
                    auctionCode: r.tournament?.auctionCode ?? null,
                    auctionEnabled: r.tournament?.auctionEnabled ?? payload.auctionEnabled,
                    scoringEnabled: r.tournament?.scoringEnabled ?? payload.scoringEnabled,
                    sport: r.tournament?.sport ?? payload.sport,
                  },
                };
              }}
              onCreated={(tournament) => {
                setCreatedTournament(tournament);
                onCreated(tournament.id);
              }}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── Complete Profile Form (legacy accounts missing verified phone) ───────────

function CompleteProfileForm({
  onComplete,
}: {
  onComplete: (org: OrganizerInfo) => void;
}) {
  const [step, setStep] = useState<"mobile" | "otp">("mobile");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const cooldownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (cooldownRef.current) clearInterval(cooldownRef.current); }, []);

  function startCooldown() {
    setResendCooldown(30);
    if (cooldownRef.current) clearInterval(cooldownRef.current);
    cooldownRef.current = setInterval(() => {
      setResendCooldown((prev) => {
        if (prev <= 1) {
          if (cooldownRef.current) clearInterval(cooldownRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    const mobileResult = parseIndianMobile(mobile);
    if (!mobileResult.ok) { setError(mobileResult.error); return; }
    setLoading(true);
    setError("");
    const r = await sendPhoneVerifyOtp(mobileResult.normalized);
    setLoading(false);
    if (!r.success) { setError(r.error || "Failed to send OTP."); return; }
    setMobile(mobileResult.normalized);
    setStep("otp");
    startCooldown();
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (otp.length !== 6) { setError("Enter the 6-digit OTP."); return; }
    setLoading(true);
    setError("");
    const r = await verifyPhoneOtp(mobile, otp);
    setLoading(false);
    if (!r.success) { setError(r.error || "Verification failed."); return; }
    if (r.organizer) onComplete(r.organizer);
  }

  async function handleResend() {
    if (resendCooldown > 0 || loading) return;
    setLoading(true);
    setError("");
    const r = await sendPhoneVerifyOtp(mobile);
    setLoading(false);
    if (!r.success) { setError(r.error || "Failed to resend OTP."); return; }
    startCooldown();
  }

  return (
    <div data-surface="organizer" className="bw-organizer-light min-h-screen flex flex-col items-center justify-center px-4 py-8 text-foreground bg-[#F4F6F9]">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-[380px] mx-auto space-y-3.5"
      >
        <div className="text-center space-y-1.5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
            <Phone className="w-6 h-6 text-amber-500" />
          </div>
          <AuthStepIndicator step={step === "mobile" ? 1 : 2} total={2} />
          <h1 className="text-xl font-bold text-slate-900">Complete your profile</h1>
          <p className="text-slate-500 text-xs">
            Verify your mobile number with OTP to continue using BidWar.
          </p>
        </div>
        <div className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.08),0_1px_3px_0_rgba(15,23,42,0.04)] p-5 sm:p-6 text-card-foreground">
          {step === "mobile" ? (
            <form onSubmit={handleSendOtp} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Phone className="w-3.5 h-3.5 text-slate-500" /> Mobile Number *
                </Label>
                <Input
                  type="tel"
                  value={mobile}
                  onChange={e => setMobile(sanitizeMobileInput(e.target.value))}
                  placeholder="10-digit mobile (e.g. 9876543210)"
                  inputMode="numeric"
                  maxLength={10}
                  autoFocus
                  className="h-11 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                />
              </div>
              {error && (
                <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span className="leading-snug">{error}</span>
                </div>
              )}
              <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={loading}>
                {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <Phone className="w-4 h-4 mr-2" />}
                Send OTP
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="space-y-3.5">
              <p className="text-xs text-slate-600">
                Code sent to <span className="text-slate-900 font-semibold">{mobile}</span>
              </p>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-800">Verification code</Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit OTP"
                  autoFocus
                  className="h-11 tracking-widest text-center text-base bg-white border-slate-300 text-slate-900 font-bold rounded-lg"
                />
              </div>
              {error && (
                <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span className="leading-snug">{error}</span>
                </div>
              )}
              <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={loading || otp.length !== 6}>
                {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                Verify & Continue
              </Button>
              <div className="flex items-center justify-between text-xs pt-1">
                <button type="button" className="text-slate-500 hover:text-slate-900 transition-colors font-medium cursor-pointer" onClick={() => { setStep("mobile"); setOtp(""); setError(""); }}>
                  Change number
                </button>
                <button
                  type="button"
                  className="text-amber-600 hover:text-amber-700 disabled:opacity-50 cursor-pointer font-semibold"
                  disabled={resendCooldown > 0 || loading}
                  onClick={() => void handleResend()}
                >
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend OTP"}
                </button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ─── Support Modal ────────────────────────────────────────────────────────────

function OrganizerSupportModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(SITE_CONTACT.email);
    setCopied(true);
    toast({
      title: "Email copied",
      description: `${SITE_CONTACT.email} is copied to your clipboard.`,
    });
    setTimeout(() => setCopied(false), 2500);
  };

  const whatsappUrl = `https://wa.me/${SITE_CONTACT.phoneWhatsApp}?text=${encodeURIComponent(
    "Hi BidWar Team, I need assistance with the Organizer Portal (Login / Registration)."
  )}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md border border-border bg-card shadow-xl text-foreground">
        <DialogHeader className="space-y-1">
          <DialogTitle className="text-lg font-bold flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-primary/10 text-primary">
              <Headphones className="w-4 h-4" />
            </span>
            BidWar Organizer Support
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Our tournament operations team is ready to assist you with login, mobile OTP verification, or setup.
          </p>
        </DialogHeader>

        <div className="space-y-3 pt-2">
          {/* WhatsApp Support - Primary for Indian Organizers */}
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 transition-all group"
          >
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  Chat on WhatsApp
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-300 font-medium">Instant</span>
                </p>
                <p className="text-xs text-muted-foreground">Direct chat with tournament coordinators</p>
              </div>
            </div>
            <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
          </a>

          {/* Direct Phone Call */}
          <a
            href={`tel:${SITE_CONTACT.phoneDisplay.replace(/\s+/g, "")}`}
            className="flex items-center justify-between p-3.5 rounded-xl border border-border/60 bg-muted/20 hover:bg-muted/40 transition-all group"
          >
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Direct Call</p>
                <p className="text-xs text-muted-foreground">{SITE_CONTACT.phoneDisplay}</p>
              </div>
            </div>
            <span className="text-xs text-primary font-medium group-hover:underline">Call Now</span>
          </a>

          {/* Email Support with 1-Click Copy */}
          <div className="flex items-center justify-between p-3.5 rounded-xl border border-border/60 bg-muted/20">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-lg bg-sky-500/10 text-sky-400 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Email Support</p>
                <p className="text-xs text-muted-foreground truncate">{SITE_CONTACT.email}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCopyEmail}
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 mr-1" />
                    Copy
                  </>
                )}
              </Button>
              <a
                href={`mailto:${SITE_CONTACT.email}?subject=Organizer%20Support%20Request`}
                className="inline-flex h-8 items-center justify-center rounded-md px-2.5 text-xs bg-muted/60 hover:bg-muted font-medium text-foreground transition-colors"
              >
                Open Mail
              </a>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-border/40 flex items-center justify-between text-xs text-muted-foreground">
          <span>Need demo or tournament pricing?</span>
          <a href="/contact" className="text-primary hover:underline font-medium">
            Contact Page &rarr;
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Forgot Password Flow ─────────────────────────────────────────────────────

function ForgotPasswordFlow({ onBack, onSuccess, onNeedSupport }: { onBack: () => void; onSuccess: (o: OrganizerInfo, t: Tournament[]) => void; onNeedSupport?: () => void }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<"mobile" | "otp">("mobile");
  const [mobile, setMobile] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    const mobileResult = parseIndianMobile(mobile);
    if (!mobileResult.ok) { setError(mobileResult.error); return; }
    setLoading(true); setError("");
    const r = await sendOtp(mobileResult.normalized);
    setLoading(false);
    if (!r.success) { setError(r.error || "Failed to send OTP"); return; }
    setMobile(mobileResult.normalized);
    setStep("otp");
    setResendCooldown(30);
  }

  async function handleResend() {
    if (resendCooldown > 0 || resending) return;
    setResending(true); setError("");
    const r = await resendOtp(mobile.trim());
    setResending(false);
    if (!r.success) { setError(r.error || "Failed to resend OTP"); return; }
    setResendCooldown(30);
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) { setError("Password must be at least 6 characters"); return; }
    if (newPassword !== confirmPassword) { setError("Passwords do not match"); return; }
    setLoading(true); setError("");
    const r = await verifyOtpAndReset(mobile.trim(), otpCode, newPassword);
    setLoading(false);
    if (!r.success) { setError(r.error || "Password reset failed"); return; }
    setDone(true);
    const me = await syncOrganizerAccountAuth(queryClient);
    if (me.loggedIn && me.organizer) onSuccess(me.organizer, me.tournaments ?? []);
  }

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 transition-colors font-medium cursor-pointer">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
      </button>
      <div className="flex items-center gap-2 mb-2">
        <KeyRound className="w-4 h-4 text-amber-500" />
        <p className="font-bold text-sm text-slate-900">Reset Password</p>
      </div>
      {!done && <AuthStepIndicator step={step === "mobile" ? 1 : 2} total={2} />}
      {done ? (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Password reset — signing you in...</span>
        </div>
      ) : step === "mobile" ? (
        <form onSubmit={handleSendOtp} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Phone className="w-3.5 h-3.5 text-slate-500" /> Registered Mobile
            </Label>
            <Input
              type="tel"
              value={mobile}
              onChange={e => setMobile(sanitizeMobileInput(e.target.value))}
              placeholder="10-digit mobile (e.g. 9876543210)"
              inputMode="numeric"
              maxLength={10}
              autoFocus
              className="h-11 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
            />
          </div>
          {error && (
            <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span className="leading-snug">{error}</span>
            </div>
          )}
          <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={loading || !mobile.trim()}>
            {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : null}
            Send OTP
          </Button>
        </form>
      ) : (
        <form onSubmit={handleReset} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-800">OTP sent to {mobile}</Label>
            <Input
              type="text"
              inputMode="numeric"
              value={otpCode}
              onChange={e => setOtpCode(e.target.value.replace(/\D/g, ""))}
              placeholder="6-digit OTP"
              maxLength={6}
              autoFocus
              className="h-11 tracking-widest text-center text-base bg-white border-slate-300 text-slate-900 font-bold rounded-lg"
            />
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={handleResend}
                disabled={resendCooldown > 0 || resending}
                className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-700 hover:underline disabled:opacity-50 disabled:no-underline font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend OTP"}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-800">New Password</Label>
            <div className="relative">
              <Input
                type={showNewPw ? "text" : "password"}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="h-11 pr-10 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
              />
              <button type="button" onClick={() => setShowNewPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer">
                {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-800">Confirm Password</Label>
            <div className="relative">
              <Input
                type={showConfirmPw ? "text" : "password"}
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="h-11 pr-10 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
              />
              <button type="button" onClick={() => setShowConfirmPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer">
                {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          {error && (
            <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span className="leading-snug">{error}</span>
            </div>
          )}
          <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={loading || otpCode.length !== 6}>
            {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <KeyRound className="w-4 h-4 mr-2" />}
            Verify &amp; Reset Password
          </Button>
          <button
            type="button"
            onClick={() => { setStep("mobile"); setOtpCode(""); setError(""); }}
            className="text-xs text-slate-500 hover:text-slate-900 w-full text-center transition-colors font-medium cursor-pointer"
          >
            Change mobile number
          </button>
        </form>
      )}
      {onNeedSupport && (
        <div className="pt-2 text-center text-xs text-slate-500 border-t border-slate-200">
          Still having trouble?{" "}
          <button
            type="button"
            onClick={onNeedSupport}
            className="text-amber-600 hover:text-amber-700 hover:underline font-semibold cursor-pointer"
          >
            Contact Support
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Google Sign-In Button ────────────────────────────────────────────────────

function GoogleSignInButton({ next, prominent }: { next?: string; prominent?: boolean }) {
  const href = next ? `/api/auth/google?next=${encodeURIComponent(next)}` : "/api/auth/google";
  return (
    <a
      href={href}
      className={`flex items-center justify-center gap-2.5 w-full h-11 px-4 rounded-lg border transition-colors text-sm font-semibold cursor-pointer shadow-xs ${
        prominent
          ? "border-amber-400/50 bg-amber-50 hover:bg-amber-100/80 text-slate-900"
          : "border-slate-300 bg-white hover:bg-slate-50 text-slate-800"
      }`}
    >
      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
      </svg>
      <span>Continue with Google</span>
    </a>
  );
}

function GoogleSignupBlock({ next }: { next?: string }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-center text-slate-500 font-medium">
        Fastest way &mdash; use your Google account
      </p>
      <GoogleSignInButton next={next} prominent />
      <div
        role="note"
        className="flex items-start gap-2 rounded-lg border border-slate-200/90 bg-slate-50 px-3 py-2 text-left"
      >
        <Info className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden />
        <p className="text-[11px] text-slate-600 leading-snug">
          Mobile OTP verification is required after Google sign-in to secure your account.
        </p>
      </div>
    </div>
  );
}

// ─── Google Error Messages ────────────────────────────────────────────────────

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google_cancelled: "Google sign-in was cancelled.",
  google_token_failed: "Google sign-in failed. Please try again.",
  google_failed: "Google sign-in failed. Please try again.",
  google_state_mismatch: "Sign-in session expired or invalid. Please try again.",
  google_redirect_mismatch:
    "Google OAuth redirect URI is not registered. Add the URI shown below to Google Cloud Console → Credentials → your OAuth client → Authorized redirect URIs.",
  google_sheets_state_mismatch:
    "Google Sheets connection expired. Try sign-in again, or disconnect Sheets and retry.",
  not_configured: "Google login is not configured yet.",
  no_email: "Your Google account did not provide an email address.",
};

// ─── Auth Form ────────────────────────────────────────────────────────────────

const SESSION_SAVE_ERROR =
  "Sign-in worked but your browser did not save the session. Clear cookies for this site and try again.";

export function AuthForm({ onSuccess, initialError, initialRedirectUriHint, next, initialView = "login", embedded = false, brandSubtitle }: { onSuccess: (o: OrganizerInfo, t: Tournament[]) => void; initialError?: string; initialRedirectUriHint?: string; next?: string; initialView?: "login" | "signup"; embedded?: boolean; brandSubtitle?: string }) {
  const queryClient = useQueryClient();
  const search = useSearch();
  const [pathname, navigate] = useLocation();

  const urlTab = useMemo(() => {
    try {
      const tab = new URLSearchParams(search).get("tab");
      return tab === "signup" ? "signup" : tab === "forgot" ? "forgot" : tab === "login" ? "login" : null;
    } catch {
      return null;
    }
  }, [search]);

  const [localView, setLocalView] = useState<"login" | "signup" | "forgot" | null>(null);

  useEffect(() => {
    setLocalView(null);
  }, [search]);

  const view = urlTab ?? localView ?? initialView;

  const setView = useCallback((newView: "login" | "signup" | "forgot") => {
    setLocalView(newView);
    try {
      const params = new URLSearchParams(search);
      if (newView === "login") {
        params.delete("tab");
      } else {
        params.set("tab", newView);
      }
      const qs = params.toString();
      navigate(`${pathname}${qs ? `?${qs}` : ""}`);
    } catch {
      // fallback
    }
  }, [pathname, search, navigate]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError ?? "");

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const [redirectUriHint] = useState(initialRedirectUriHint ?? "");
  const [showPw, setShowPw] = useState(false);
  const [showSignupPw, setShowSignupPw] = useState(false);
  const [showSignupConfirm, setShowSignupConfirm] = useState(false);
  const { logos, brandName } = useBranding();
  const logoSrc = getBrandLogoSrc(logos, authLoginPreset.logoOrder);
  const logoAlt = getBrandLogoAlt(brandName);

  const [loginForm, setLoginForm] = useState({ identifier: "", password: "" });
  const [signupForm, setSignupForm] = useState({
    name: "", email: "", mobile: "", password: "", confirmPassword: "", otp: "",
  });
  const [signupStep, setSignupStep] = useState<"details" | "otp" | "password">("details");
  const [signupResendCooldown, setSignupResendCooldown] = useState(0);
  const signupCooldownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string | null>(null);
  const [loginGuard, setLoginGuard] = useState<LoginGuardStatus | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [cooldownSec, setCooldownSec] = useState(0);
  const [supportOpen, setSupportOpen] = useState(false);

  useEffect(() => {
    fetchAuthConfig().then(cfg => {
      setTurnstileSiteKey(cfg.turnstileSiteKey);
    });
  }, []);

  useEffect(() => () => {
    if (signupCooldownRef.current) clearInterval(signupCooldownRef.current);
  }, []);

  useEffect(() => {
    if (view !== "login") return;
    const id = loginForm.identifier.trim();
    if (!id) {
      setLoginGuard(null);
      setCooldownSec(0);
      return;
    }
    const t = setTimeout(() => {
      void fetchLoginGuardStatus(id).then(guard => {
        setLoginGuard(guard);
        setCooldownSec(guard.cooldownRemainingSec);
        if (guard.captcha?.captchaId) setCaptchaAnswer("");
      });
    }, 300);
    return () => clearTimeout(t);
  }, [view, loginForm.identifier]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setInterval(() => {
      setCooldownSec(s => {
        if (s <= 1) {
          void fetchLoginGuardStatus(loginForm.identifier.trim()).then(guard => {
            setLoginGuard(guard);
          });
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSec, loginForm.identifier]);

  async function finishAccountSession(): Promise<boolean> {
    const me = await syncOrganizerAccountAuth(queryClient);
    if (me.loggedIn && me.organizer) {
      onSuccess(me.organizer, me.tournaments ?? []);
      if (next && next.startsWith("/")) navigateAfterOrganizerAuth(next, navigate);
      return true;
    }
    if (me.serverError) {
      setError("Sign-in succeeded but the server is slow to respond. Please wait a moment and try again.");
      return false;
    }
    setError(SESSION_SAVE_ERROR);
    return false;
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!loginForm.identifier || !loginForm.password || cooldownSec > 0) return;
    setLoading(true);
    setError("");
    try {
      const r = await loginOrganizerAccount(loginForm.identifier, loginForm.password, {
        captchaId: loginGuard?.captcha?.captchaId,
        captchaAnswer: captchaAnswer || undefined,
      });
      if (!r.success) {
        setError(r.error || "Login failed");
        if (r.loginGuard) {
          setLoginGuard(r.loginGuard);
          setCooldownSec(r.loginGuard.cooldownRemainingSec);
          setCaptchaAnswer("");
        }
        return;
      }
      setLoginGuard(null);
      setCooldownSec(0);
      // Use organizer + tournaments from the login response directly — avoids a
      // second slow GET /me round-trip which is the main cause of the long spinner.
      if (r.organizer) {
        onSuccess(r.organizer, r.tournaments ?? []);
        if (next && next.startsWith("/")) navigateAfterOrganizerAuth(next, navigate);
        return;
      }
      // Fallback: login response didn't include organizer data (older server)
      await finishAccountSession();
    } finally {
      setLoading(false);
    }
  }

  const captchaRequired = !!loginGuard?.captchaRequired;
  const signInDisabled =
    loading ||
    cooldownSec > 0 ||
    (captchaRequired && !captchaAnswer.trim());

  async function handleSignupEmail(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const { name, email, mobile } = signupForm;
    if (!name || !email || !mobile) { setError("Name, email, and mobile are required."); return; }
    const mobileResult = parseIndianMobile(mobile);
    if (!mobileResult.ok) { setError(mobileResult.error); return; }
    setLoading(true); setError("");
    try {
      const r = await signupEmail({ name, email, mobile: mobileResult.normalized });
      if (!r.success) { setError(r.error || "Signup failed"); return; }
      setSignupForm(f => ({ ...f, mobile: mobileResult.normalized }));
      setSignupStep("otp");
      setSignupResendCooldown(30);
      if (signupCooldownRef.current) clearInterval(signupCooldownRef.current);
      signupCooldownRef.current = setInterval(() => {
        setSignupResendCooldown((prev) => {
          if (prev <= 1) {
            if (signupCooldownRef.current) clearInterval(signupCooldownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } finally {
      setLoading(false);
    }
  }

  async function handleSignupVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    if (signupForm.otp.length !== 6) { setError("Enter the 6-digit OTP."); return; }
    setLoading(true); setError("");
    try {
      const r = await signupVerify(signupForm.mobile, signupForm.otp);
      if (!r.success) { setError(r.error || "Verification failed"); return; }
      setSignupStep("password");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignupComplete(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const { password, confirmPassword } = signupForm;
    if (!password || password.length < 6) { setError("Password must be at least 6 characters."); return; }
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setLoading(true); setError("");
    try {
      const r = await signupComplete(password);
      if (!r.success) { setError(r.error || "Could not create account"); return; }
      trackOrganizerSignupConversion();
      await finishAccountSession();
    } finally {
      setLoading(false);
    }
  }

  async function handleSignupResendOtp() {
    if (signupResendCooldown > 0 || loading) return;
    setLoading(true); setError("");
    try {
      const r = await signupEmail({
        name: signupForm.name,
        email: signupForm.email,
        mobile: signupForm.mobile,
      });
      if (!r.success) { setError(r.error || "Failed to resend OTP"); return; }
      setSignupResendCooldown(30);
      if (signupCooldownRef.current) clearInterval(signupCooldownRef.current);
      signupCooldownRef.current = setInterval(() => {
        setSignupResendCooldown((prev) => {
          if (prev <= 1) {
            if (signupCooldownRef.current) clearInterval(signupCooldownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      data-surface="organizer"
      className={
        embedded
          ? "bw-organizer-light w-full max-w-[380px] mx-auto rounded-2xl text-foreground !bg-transparent"
          : "bw-organizer-light min-h-screen flex flex-col items-center justify-center px-4 py-8 sm:py-12 text-foreground bg-[#F4F6F9]"
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-[380px] mx-auto space-y-3"
      >
        {!embedded && (
          <>
            {/* Back to home */}
            <div>
              <button
                onClick={() => navigate("/")}
                className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 font-medium transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to home
              </button>
            </div>

            {/* Brand Header */}
            <div className="text-center space-y-1">
              <img
                src={logoSrc}
                alt={logoAlt}
                className="h-10 sm:h-11 w-auto max-w-[210px] mx-auto object-contain"
              />
              <p className="text-[12px] font-medium text-slate-500 tracking-normal">
                {brandSubtitle ?? "Organizer Portal \u2022 Live Sports Auctions"}
              </p>
            </div>
          </>
        )}

        {/* Bounded Authentication Container */}
        <div className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.08),0_1px_3px_0_rgba(15,23,42,0.04)] p-5 sm:p-6 text-card-foreground">
          {/* Segmented Control Tabs */}
          {view !== "forgot" && (
            <div className="flex rounded-xl bg-slate-100 p-1 border border-slate-200/80 mb-4">
              <button
                type="button"
                onClick={() => { setView("login"); setError(""); setSignupStep("details"); }}
                className={`flex-1 h-9 sm:h-10 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                  view === "login"
                    ? "bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-900 font-semibold"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setView("signup"); setError(""); setSignupStep("details"); }}
                className={`flex-1 h-9 sm:h-10 text-xs sm:text-sm font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                  view === "signup"
                    ? "bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-900 font-semibold"
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {next && view !== "forgot" && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 font-medium mb-3.5">
              <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
              <span>Please log in to continue.</span>
            </div>
          )}

          <AnimatePresence mode="wait">
            {view === "forgot" ? (
              <motion.div key="forgot" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}>
                <ForgotPasswordFlow
                  onBack={() => { setView("login"); setError(""); }}
                  onSuccess={onSuccess}
                  onNeedSupport={() => setSupportOpen(true)}
                />
              </motion.div>
            ) : view === "login" ? (
              <motion.form
                key="login"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                onSubmit={handleLogin}
                className="space-y-3.5"
              >
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <Phone className="w-3.5 h-3.5 text-slate-500" /> Mobile or Email
                  </Label>
                  <Input
                    value={loginForm.identifier}
                    onChange={e => setLoginForm(f => ({ ...f, identifier: e.target.value }))}
                    placeholder="+91 98765 43210 or email"
                    autoComplete="username"
                    inputMode="tel"
                    className="h-11 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Lock className="w-3.5 h-3.5 text-slate-500" /> Password
                    </Label>
                    <button
                      type="button"
                      onClick={() => { setView("forgot"); setError(""); }}
                      className="text-xs text-amber-600 hover:text-amber-700 hover:underline font-semibold cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      type={showPw ? "text" : "password"}
                      value={loginForm.password}
                      onChange={e => setLoginForm(f => ({ ...f, password: e.target.value }))}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="h-11 pr-10 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer"
                      aria-label={showPw ? "Hide password" : "Show password"}
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {captchaRequired && loginGuard?.captcha && !turnstileSiteKey && (
                  <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <Label className="text-xs font-semibold text-slate-700">{loginGuard.captcha.question}</Label>
                    <Input
                      value={captchaAnswer}
                      onChange={e => setCaptchaAnswer(e.target.value)}
                      placeholder="Your answer"
                      inputMode="numeric"
                      autoComplete="off"
                      className="h-11 bg-white border-slate-300 text-slate-900 rounded-lg text-sm"
                    />
                  </div>
                )}
                {cooldownSec > 0 && (
                  <p className="text-amber-600 text-xs flex items-center gap-1.5 font-medium">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    Too many failed attempts. Try again in {cooldownSec}s.
                  </p>
                )}
                {error && (
                  <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span className="leading-snug">{error}</span>
                  </div>
                )}
                {redirectUriHint ? (
                  <p className="text-xs text-slate-600 break-all rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono">
                    {redirectUriHint}
                  </p>
                ) : null}
                <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={signInDisabled}>
                  {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : null}
                  {cooldownSec > 0 ? `Sign In (${cooldownSec}s)` : "Sign In"}
                </Button>
                <p className="text-[11px] text-slate-600 text-center leading-relaxed">
                  By continuing, you agree to BidWar{" "}
                  <a href="/legal/terms" target="_blank" className="underline underline-offset-2 text-slate-700 hover:text-slate-900 transition-colors font-medium">Terms</a>
                  {", "}
                  <a href="/legal/privacy" target="_blank" className="underline underline-offset-2 text-slate-700 hover:text-slate-900 transition-colors font-medium">Privacy Policy</a>
                  {", and "}
                  <a href="/legal/acceptable-use" target="_blank" className="underline underline-offset-2 text-slate-700 hover:text-slate-900 transition-colors font-medium">Platform Policies</a>
                  .
                </p>
                <div className="relative my-2">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-slate-200" /></div>
                  <div className="relative flex justify-center text-[10px] uppercase font-bold text-slate-600 tracking-wider"><span className="bg-white px-2">or</span></div>
                </div>
                <GoogleSignInButton next={next} />
                <p className="text-center text-xs text-slate-600 pt-1">
                  Need help?{" "}
                  <button
                    type="button"
                    onClick={() => setSupportOpen(true)}
                    className="text-amber-600 hover:text-amber-700 hover:underline underline-offset-2 font-semibold cursor-pointer"
                  >
                    Contact Support
                  </button>
                </p>
              </motion.form>
            ) : (
              <motion.div
                key="signup"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="space-y-3.5"
              >
                {/* Google — visually prominent path */}
                <GoogleSignupBlock next={next} />

                <div className="relative my-2.5">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-[10px] uppercase font-bold text-slate-600 tracking-wider">
                    <span className="bg-white px-2.5">or register with mobile &amp; email</span>
                  </div>
                </div>

                {/* Email + mobile OTP signup */}
                {signupStep === "details" && (
                <form onSubmit={handleSignupEmail} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-name" className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <User className="w-3.5 h-3.5 text-slate-500" /> Full Name
                    </Label>
                    <Input
                      id="signup-name"
                      value={signupForm.name}
                      onChange={e => setSignupForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="Your full name"
                      autoFocus
                      required
                      className="h-11 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-email" className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Mail className="w-3.5 h-3.5 text-slate-500" /> Email
                    </Label>
                    <Input
                      id="signup-email"
                      type="email"
                      value={signupForm.email}
                      onChange={e => setSignupForm(f => ({ ...f, email: e.target.value }))}
                      placeholder="name@example.com"
                      autoComplete="username"
                      required
                      className="h-11 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-mobile" className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Phone className="w-3.5 h-3.5 text-slate-500" /> Mobile Number
                    </Label>
                    <div className="relative flex items-center">
                      <div className="absolute left-3 flex items-center pointer-events-none text-xs font-bold text-slate-700 border-r border-slate-300 pr-2">
                        +91
                      </div>
                      <Input
                        id="signup-mobile"
                        type="tel"
                        value={signupForm.mobile}
                        onChange={e => setSignupForm(f => ({ ...f, mobile: sanitizeMobileInput(e.target.value) }))}
                        placeholder="10-digit mobile"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        className="h-11 pl-14 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                      />
                    </div>
                  </div>

                  {error ? (
                    <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                      <span className="leading-snug">{error}</span>
                    </div>
                  ) : null}

                  <div className="pt-1 space-y-2">
                    <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={loading}>
                      {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : null}
                      Send OTP
                    </Button>
                    <p className="text-[11px] text-slate-600 text-center leading-relaxed">
                      We&apos;ll verify your mobile before you create a password.
                    </p>
                    <p className="text-center text-xs text-slate-600 pt-1">
                      Need help?{" "}
                      <button
                        type="button"
                        onClick={() => setSupportOpen(true)}
                        className="text-amber-600 hover:text-amber-700 hover:underline underline-offset-2 font-semibold cursor-pointer"
                      >
                        Contact Support
                      </button>
                    </p>
                  </div>
                </form>
                )}

                {signupStep === "otp" && (
                <form onSubmit={handleSignupVerifyOtp} className="space-y-3.5">
                  <AuthStepIndicator step={2} total={3} />
                  <p className="text-xs sm:text-sm text-slate-600">
                    Enter the code sent to <span className="text-slate-900 font-semibold">{signupForm.mobile}</span>
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-otp" className="text-xs font-semibold text-slate-800">Verification code</Label>
                    <Input
                      id="signup-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={signupForm.otp}
                      onChange={e => setSignupForm(f => ({ ...f, otp: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                      placeholder="6-digit OTP"
                      autoFocus
                      className="h-11 tracking-widest text-center text-base bg-white border-slate-300 text-slate-900 font-bold rounded-lg"
                      required
                    />
                  </div>
                  {error ? (
                    <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                      <span className="leading-snug">{error}</span>
                    </div>
                  ) : null}
                  <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={loading || signupForm.otp.length !== 6}>
                    {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : null}
                    Verify OTP
                  </Button>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                      onClick={() => { setSignupStep("details"); setError(""); setSignupForm(f => ({ ...f, otp: "" })); }}
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      className="text-amber-600 hover:text-amber-700 disabled:opacity-50 cursor-pointer font-semibold"
                      disabled={signupResendCooldown > 0 || loading}
                      onClick={() => void handleSignupResendOtp()}
                    >
                      {signupResendCooldown > 0 ? `Resend in ${signupResendCooldown}s` : "Resend OTP"}
                    </button>
                  </div>
                  <div className="pt-2 text-center text-xs text-slate-600 border-t border-slate-200">
                    Didn&apos;t receive OTP?{" "}
                    <button
                      type="button"
                      onClick={() => setSupportOpen(true)}
                      className="text-amber-600 hover:text-amber-700 hover:underline font-semibold cursor-pointer"
                    >
                      Get Help on WhatsApp
                    </button>
                  </div>
                </form>
                )}

                {signupStep === "password" && (
                <form onSubmit={handleSignupComplete} className="space-y-3">
                  <AuthStepIndicator step={3} total={3} />
                  <p className="text-xs sm:text-sm text-slate-600">
                    Mobile verified. Create your password to finish.
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-password" className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Lock className="w-3.5 h-3.5 text-slate-500" /> Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="signup-password"
                        type={showSignupPw ? "text" : "password"}
                        value={signupForm.password}
                        onChange={e => setSignupForm(f => ({ ...f, password: e.target.value }))}
                        placeholder="At least 6 characters"
                        autoComplete="new-password"
                        className="h-11 pr-10 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                        required
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPw(v => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer"
                        aria-label={showSignupPw ? "Hide password" : "Show password"}
                      >
                        {showSignupPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-confirm-password" className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Lock className="w-3.5 h-3.5 text-slate-500" /> Confirm Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="signup-confirm-password"
                        type={showSignupConfirm ? "text" : "password"}
                        value={signupForm.confirmPassword}
                        onChange={e => setSignupForm(f => ({ ...f, confirmPassword: e.target.value }))}
                        placeholder="Re-enter your password"
                        autoComplete="new-password"
                        className="h-11 pr-10 bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 rounded-lg text-sm"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupConfirm(v => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer"
                        aria-label={showSignupConfirm ? "Hide confirm password" : "Show confirm password"}
                      >
                        {showSignupConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  {error ? (
                    <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-destructive text-xs flex items-start gap-2 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                      <span className="leading-snug">{error}</span>
                    </div>
                  ) : null}
                  <div className="pt-1 space-y-2">
                    <Button type="submit" className="w-full h-11 gold-button font-bold text-slate-900 shadow-xs cursor-pointer rounded-lg text-sm" disabled={loading}>
                      {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : null}
                      Create Account
                    </Button>
                    <p className="text-[11px] text-slate-600 text-center leading-relaxed">
                      By continuing, you agree to BidWar{" "}
                      <a href="/legal/terms" target="_blank" className="underline underline-offset-2 text-slate-700 hover:text-slate-900 transition-colors font-medium">Terms</a>
                      {", "}
                      <a href="/legal/privacy" target="_blank" className="underline underline-offset-2 text-slate-700 hover:text-slate-900 transition-colors font-medium">Privacy Policy</a>
                      {", and "}
                      <a href="/legal/acceptable-use" target="_blank" className="underline underline-offset-2 text-slate-700 hover:text-slate-900 transition-colors font-medium">Platform Policies</a>
                      .
                    </p>
                    <p className="text-center text-xs text-slate-600 pt-1">
                      Need help?{" "}
                      <button
                        type="button"
                        onClick={() => setSupportOpen(true)}
                        className="text-amber-600 hover:text-amber-700 hover:underline underline-offset-2 font-semibold cursor-pointer"
                      >
                        Contact Support
                      </button>
                    </p>
                  </div>
                </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      <OrganizerSupportModal open={supportOpen} onOpenChange={setSupportOpen} />
    </div>
  );
}

// ─── Organizer Avatar Menu ────────────────────────────────────────────────────

function OrganizerAvatarMenu({ organizer, onLogout }: { organizer: OrganizerInfo; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const [, navigate] = useLocation();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const initials = organizer.name.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  const avatarSrc = cldUrl(organizer.photoUrl, "thumbnail");
  const isLocked = isOrganizerAccountLocked(organizer.licenseStatus);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-label="Account menu"
        aria-expanded={open}
        aria-haspopup="menu"
        className="group/menu inline-flex items-center gap-2 h-9 rounded-lg pl-1 pr-2.5 py-1 bg-white hover:bg-slate-50 active:scale-[0.985] border border-slate-200 hover:border-slate-300 transition-all cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30"
      >
        {avatarSrc ? (
          <img src={avatarSrc} alt={organizer.name} className="w-7 h-7 rounded-md object-cover border border-slate-200 shrink-0" />
        ) : (
          <div className="w-7 h-7 rounded-md bg-slate-900 border border-slate-800 flex items-center justify-center text-[11px] font-bold text-white shrink-0">
            {initials}
          </div>
        )}
        <div className="text-left hidden sm:block min-w-0">
          <p className="text-xs font-semibold text-slate-900 leading-tight max-w-[120px] truncate">{organizer.name}</p>
          <p className="text-[10px] leading-tight flex items-center gap-1 font-medium">
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full inline-block",
                isLocked ? "bg-rose-500 animate-pulse" : "bg-emerald-400"
              )}
            />
            {isLocked ? (
              <span className="text-rose-600 font-bold">Account Locked</span>
            ) : (
              <span className="text-slate-500">Organizer</span>
            )}
          </p>
        </div>
        <ChevronDown
          className={cn(
            "w-3.5 h-3.5 text-slate-400 group-hover/menu:text-slate-700 transition-transform duration-150 shrink-0",
            open && "rotate-180 text-slate-700",
          )}
          aria-hidden
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-[min(calc(100vw-2rem),18.5rem)] rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/80">
            <p className="text-sm font-bold text-slate-900 leading-snug break-words">{organizer.name}</p>
            {(organizer.email || organizer.mobile) && (
              <p className="text-xs text-slate-600 mt-0.5 break-all leading-snug">
                {organizer.email ?? organizer.mobile}
              </p>
            )}
          </div>
          {isLocked && (
            <div className="mx-2 mt-2 px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 font-medium flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>Account locked by admin</span>
            </div>
          )}
          <div className="py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); navigate("/organizer/profile"); }}
              className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors text-left cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>WhatsApp Alerts</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-400">Manage</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); navigate("/organizer/profile"); }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-950 transition-colors text-left cursor-pointer"
            >
              <Settings className="w-4 h-4 text-slate-500 shrink-0" />
              <span>Account Settings</span>
            </button>
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); onLogout(); }}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700 transition-colors text-left cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Organizer Dashboard ──────────────────────────────────────────────────────

function TournamentModuleCta({
  kind,
  state,
  locked,
  onClick,
}: {
  kind: "auction" | "scoring";
  state: OrganizerModuleCtaState;
  locked: boolean;
  onClick: () => void;
}) {
  const label = kind === "auction" ? "Enter Auction" : "Enter Scoring";
  const Icon = kind === "auction" ? Gavel : Radio;
  const statement =
    state === "coming-soon" ? "Coming Soon" : state === "not-selected" ? "Not selected" : null;
  const title =
    locked
      ? "Account is locked. Access to tournament operations is disabled."
      : state === "coming-soon"
        ? "Match scoring for this sport is coming soon"
        : state === "not-selected"
          ? kind === "auction"
            ? "Auction was not selected for this tournament"
            : "Scoring was not selected for this tournament"
          : label;

  if (state !== "active") {
    return (
      <button
        type="button"
        disabled
        className="flex-1 min-h-10 h-10 px-2 rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-400 flex flex-col items-center justify-center cursor-not-allowed select-none"
        title={title}
        aria-label={`${label}. ${statement}`}
      >
        <span className="flex items-center gap-1.5 text-xs font-semibold leading-none text-slate-500">
          <Icon className="h-3 w-3 opacity-60 shrink-0" aria-hidden />
          {label}
        </span>
        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none mt-1">
          {statement}
        </span>
      </button>
    );
  }

  if (locked) {
    return (
      <button
        type="button"
        disabled
        className="flex-1 min-h-10 h-10 gap-1.5 px-3 text-xs font-semibold rounded-lg bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed inline-flex items-center justify-center select-none"
        title={title}
        aria-label={`${label} (Locked)`}
      >
        <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden />
        <span className="text-slate-600">{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`group/cta inline-flex items-center justify-between flex-1 min-h-10 h-10 gap-2 px-2.5 text-xs font-bold rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 ${
        kind === "auction"
          ? "od-btn-enter-auction focus-visible:ring-slate-900/30"
          : "od-btn-match-scoring focus-visible:ring-sky-500/40"
      }`}
      title={title}
      onClick={onClick}
    >
      <span className="flex items-center gap-2 min-w-0">
        <span
          className={cn(
            "w-6 h-6 rounded-md flex items-center justify-center shrink-0 border transition-colors",
            kind === "auction"
              ? "bg-slate-100 text-slate-900 border-slate-200 group-hover/cta:bg-slate-900 group-hover/cta:text-white group-hover/cta:border-slate-900"
              : "bg-sky-50 text-sky-700 border-sky-200 group-hover/cta:bg-sky-600 group-hover/cta:text-white group-hover/cta:border-sky-600",
          )}
          aria-hidden
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </span>
        <span className="truncate">{label}</span>
      </span>
      <ArrowRight className="h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform group-hover/cta:translate-x-0.5 group-hover/cta:text-slate-700" aria-hidden />
    </button>
  );
}

function OrganizerDashboard({
  organizer, tournaments, onLogout, onRefresh, onPasswordSet,
}: {
  organizer: OrganizerInfo;
  tournaments: Tournament[];
  onLogout: () => void;
  onRefresh: () => void;
  onPasswordSet: (org: OrganizerInfo) => void;
}) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { logos, brandName, miniBrandText, poweredByText } = useBranding();
  const logoAlt = getBrandLogoAlt(brandName);
  const organizerFirstName = (organizer?.name || "Organizer").trim().split(/\s+/)[0] || "Organizer";
  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "completed">("all");
  const [sportFilter, setSportFilter] = useState<string>("all");
  const [downloadingRulesTid, setDownloadingRulesTid] = useState<number | null>(null);

  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [selectedTournamentForLicense, setSelectedTournamentForLicense] = useState<Tournament | null>(null);
  const [pendingLicenseRequests, setPendingLicenseRequests] = useState<Record<number, boolean>>({});

  const fetchPendingLicenseRequests = useCallback(async () => {
    if (!tournaments || tournaments.length === 0) return;
    const trialTournaments = tournaments.filter((t) => t.licenseStatus !== "active");
    if (trialTournaments.length === 0) return;

    try {
      const results = await Promise.all(
        trialTournaments.map(async (t) => {
          try {
            const res = await fetch(`/api/tournaments/${t.id}/license-request`, { credentials: "include" });
            if (!res.ok) return null;
            const data = (await res.json()) as { request?: { status?: string } | null };
            return data?.request?.status === "pending" ? t.id : null;
          } catch {
            return null;
          }
        }),
      );
      const map: Record<number, boolean> = {};
      results.forEach((id) => {
        if (id) map[id] = true;
      });
      setPendingLicenseRequests(map);
    } catch {
      // non-critical
    }
  }, [tournaments]);

  useEffect(() => {
    void fetchPendingLicenseRequests();
  }, [fetchPendingLicenseRequests]);

  function handleOpenLicenseRequest(t: Tournament) {
    setSelectedTournamentForLicense(t);
    setLicenseModalOpen(true);
  }

  const [spDismissed, setSpDismissed] = useState(false);
  const [spPassword, setSpPassword] = useState("");
  const [spConfirm, setSpConfirm] = useState("");
  const [spShowPw, setSpShowPw] = useState(false);
  const [spShowConfirm, setSpShowConfirm] = useState(false);
  const [spLoading, setSpLoading] = useState(false);
  const [spError, setSpError] = useState("");
  const [spDone, setSpDone] = useState(false);

  const showSetPassword = !organizer.hasPassword && !spDismissed && !spDone;

  async function handleSetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (spPassword.length < 6) { setSpError("Password must be at least 6 characters."); return; }
    if (spPassword !== spConfirm) { setSpError("Passwords do not match."); return; }
    setSpLoading(true); setSpError("");
    const r = await setOrganizerPassword(spPassword);
    setSpLoading(false);
    if (!r.success) { setSpError(r.error || "Failed to set password."); return; }
    setSpDone(true);
    if (r.organizer) onPasswordSet(r.organizer);
  }

  async function handleDownloadAuctionRules(tournament: Tournament) {
    setDownloadingRulesTid(tournament.id);
    try {
      const result = await downloadAuctionRulesPdf(tournament);
      if (!result.success) {
        toast({
          title: "Auction rules incomplete",
          description: result.error || tournament.auctionRulesPdfBlockedReason || "Complete Auction Rules in Settings first",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Download complete",
          description: "Auction rules PDF downloaded successfully.",
        });
      }
    } catch (e) {
      toast({
        title: "Download failed",
        description: e instanceof Error ? e.message : "Couldn't download PDF",
        variant: "destructive",
      });
    } finally {
      setDownloadingRulesTid(null);
    }
  }

  const isLocked = isOrganizerAccountLocked(organizer.licenseStatus);
  const safeTournaments = Array.isArray(tournaments) ? tournaments : [];
  const activeTournaments = safeTournaments.filter(isOrganizerTournamentActive);
  const completedTournaments = safeTournaments.filter(isOrganizerTournamentCompleted);

  const sportsList = useMemo(() => {
    return Array.from(new Set(safeTournaments.map(t => t.sport).filter(Boolean)));
  }, [safeTournaments]);

  const sortedSportsList = useMemo(
    () => [...sportsList].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    [sportsList],
  );

  const filteredTournaments = useMemo(() => {
    const filtered = safeTournaments.filter(t => {
      if (statusFilter === "active" && !isOrganizerTournamentActive(t)) return false;
      if (statusFilter === "completed" && !isOrganizerTournamentCompleted(t)) return false;
      if (sportFilter !== "all" && t.sport?.toLowerCase() !== sportFilter.toLowerCase()) return false;

      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.sport.toLowerCase().includes(q) ||
        (t.city || "").toLowerCase().includes(q) ||
        (t.venue || "").toLowerCase().includes(q)
      );
    });
    return sortOrganizerTournaments(filtered);
  }, [safeTournaments, statusFilter, sportFilter, search]);

  const reduceMotion = useReducedMotion();

  return (
    <div data-surface="organizer" className="organizer-dashboard-premium bw-organizer-light min-h-screen text-foreground">
      <div className="organizer-dashboard-bg" aria-hidden />
      <div className="organizer-dashboard-content">
      {/* ── Enhanced Header ── */}
      <div className="organizer-dash-header sticky top-0 backdrop-blur-xl z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[4.25rem] sm:h-[4.5rem] flex items-center justify-between gap-4">
          {/* Brand & Tagline */}
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
            {/* BidWar brand mark */}
            {(() => {
              const headerLogoSrc = getBrandLogoSrc(logos, organizerHeaderPreset.logoOrder);
              const isWordmark = Boolean(logos.main || logos.mainReverse);
              return (
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                  {headerLogoSrc ? (
                    <img src={headerLogoSrc} alt={logoAlt} className={organizerHeaderPreset.sizeClass} />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center font-display font-black text-xs text-white flex-shrink-0 shadow-xs">
                      {miniBrandText}
                    </div>
                  )}

                  {!isWordmark && (
                    <span className="font-display font-black text-sm tracking-tight text-foreground leading-none">BIDWAR</span>
                  )}

                  {/* Crisp architectural workspace divider & identity */}
                  <div className="h-4 w-px bg-slate-300 hidden sm:block shrink-0" aria-hidden />
                  <span className="hidden sm:inline-block text-xs font-semibold text-slate-600 tracking-wide whitespace-nowrap">
                    Auction &amp; Scoring Console
                  </span>
                </div>
              );
            })()}
          </div>

          {/* Right Area: How to Use BidWar & Profile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/how-to-use"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-semibold text-slate-700 hover:text-slate-950 transition-all shadow-2xs shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden />
              <span className="hidden sm:inline">How to Use BidWar</span>
              <span className="sm:hidden">How to Use</span>
            </a>
            <OrganizerAvatarMenu organizer={organizer} onLogout={onLogout} />
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-4 overflow-x-hidden">
        {isLocked && (
          <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/95 p-4 sm:p-5 shadow-xs transition-all">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-rose-100 border border-rose-200 flex items-center justify-center shrink-0 text-rose-600 mt-0.5 shadow-2xs">
                <Lock className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-rose-950">
                      Account Temporarily Locked
                    </h3>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-200 text-rose-800 border border-rose-300">
                      Suspended
                    </span>
                  </div>
                  <a
                    href="mailto:support@bidwar.in?subject=BidWar%20Account%20Reactivation%20Request"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-800 bg-white hover:bg-rose-100 border border-rose-300 px-3 py-1.5 rounded-lg transition-colors shadow-2xs"
                  >
                    <Mail className="w-3.5 h-3.5 text-rose-600" />
                    Contact Support
                  </a>
                </div>
                <p className="mt-1 text-xs sm:text-sm text-rose-900 leading-relaxed font-medium">
                  Your organiser account has been locked by platform administration. You can still view tournament details and history, but launching live auctions, running match scoring, and creating new tournaments are frozen until your account is restored.
                </p>
                <p className="mt-2 text-[11px] text-rose-700">
                  Need access restored? Please reach out to platform support or your designated administrator.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Set password banner for Google-only accounts */}
        {showSetPassword && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                <p className="text-sm font-semibold text-indigo-950">Set a password (optional)</p>
              </div>
              <button
                onClick={() => setSpDismissed(true)}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                Dismiss
              </button>
            </div>
            <p className="text-xs text-muted-foreground mb-4">
              You signed in with Google. Add a password if you also want to log in with email and password later.
            </p>
            {spDone ? (
              <p className="text-green-400 text-sm flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Password set — you can now sign in with your email.
              </p>
            ) : (
              <form onSubmit={handleSetPassword} className="flex flex-wrap items-end gap-3">
                <div className="space-y-1 flex-1 min-w-[140px]">
                  <Label className="text-xs text-muted-foreground">Password</Label>
                  <div className="relative">
                    <Input
                      type={spShowPw ? "text" : "password"}
                      value={spPassword}
                      onChange={e => { setSpPassword(e.target.value); setSpError(""); }}
                      placeholder="Min 6 characters"
                      className="h-8 text-sm pr-8"
                      autoComplete="new-password"
                    />
                    <button type="button" onClick={() => setSpShowPw(v => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      {spShowPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1 flex-1 min-w-[140px]">
                  <Label className="text-xs text-muted-foreground">Confirm</Label>
                  <div className="relative">
                    <Input
                      type={spShowConfirm ? "text" : "password"}
                      value={spConfirm}
                      onChange={e => { setSpConfirm(e.target.value); setSpError(""); }}
                      placeholder="Repeat password"
                      className="h-8 text-sm pr-8"
                      autoComplete="new-password"
                    />
                    <button type="button" onClick={() => setSpShowConfirm(v => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      {spShowConfirm ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <Button type="submit" size="sm" className="h-8" disabled={spLoading || !spPassword || !spConfirm}>
                  {spLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : "Save Password"}
                </Button>
                {spError && (
                  <p className="w-full text-destructive text-xs flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />{spError}
                  </p>
                )}
              </form>
            )}
          </div>
        )}

        {/* Page header — title + primary create action */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display font-black text-xl sm:text-2xl text-foreground tracking-tight">
              Welcome, {organizerFirstName}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5 hidden sm:block">
              Manage live player auctions, match scoring, and tournament operations
            </p>
          </div>
          <button
            type="button"
            className={cn(
              "inline-flex items-center justify-center gap-1.5 h-10 sm:h-10 text-sm px-4 rounded-lg w-full sm:w-auto shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2",
              isLocked
                ? "bg-slate-100 text-slate-500 border border-slate-200 cursor-not-allowed hover:bg-slate-100 shadow-none font-semibold"
                : "od-btn-primary-dark focus-visible:ring-slate-900/40"
            )}
            disabled={isLocked}
            onClick={() => setCreateOpen(true)}
            title={isLocked ? "Account is locked. Creating new tournaments is disabled." : "Create a new tournament"}
          >
            {isLocked ? <Lock className="w-4 h-4 text-slate-500" aria-hidden /> : <Plus className="w-4 h-4 text-white stroke-[2.5]" aria-hidden />}
            {isLocked ? "New Tournament (Locked)" : "New Tournament"}
          </button>
        </div>

        {/* Status filters — segmented command metrics (sole status control) */}
        <div
          className="grid grid-cols-3 gap-2 sm:gap-2.5 od-status-filter-grid"
          role="group"
          aria-label="Filter tournaments by status"
        >
          <button
            type="button"
            aria-pressed={statusFilter === "all"}
            onClick={() => setStatusFilter("all")}
            className={`od-stat-card od-stat-card--slate od-stat-card--compact relative overflow-hidden rounded-xl py-2.5 px-3 sm:px-3.5 text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/40 ${
              statusFilter === "all"
                ? "od-stat-card--selected border-slate-900 shadow-sm"
                : "opacity-85 hover:opacity-100"
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight">Total Tournaments</span>
              <div className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <Trophy className="w-3.5 h-3.5" aria-hidden />
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <p className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 tabular-nums">{safeTournaments.length}</p>
              <span className="hidden sm:inline text-[11px] font-medium text-slate-500">All events</span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={statusFilter === "active"}
            onClick={() => setStatusFilter("active")}
            className={`od-stat-card od-stat-card--green od-stat-card--compact relative overflow-hidden rounded-xl py-2.5 px-3 sm:px-3.5 text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 ${
              statusFilter === "active"
                ? "od-stat-card--selected border-emerald-600 shadow-sm"
                : "opacity-85 hover:opacity-100"
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight">Active &amp; Live</span>
              <div className="w-6 h-6 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Zap className="w-3.5 h-3.5" aria-hidden />
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <p className="text-xl sm:text-2xl font-display font-extrabold text-emerald-700 tabular-nums">{activeTournaments.length}</p>
              <span className="hidden sm:inline text-[11px] font-medium text-emerald-700/80">Live &amp; prep</span>
            </div>
          </button>

          <button
            type="button"
            aria-pressed={statusFilter === "completed"}
            onClick={() => setStatusFilter("completed")}
            className={`od-stat-card od-stat-card--cyan od-stat-card--compact relative overflow-hidden rounded-xl py-2.5 px-3 sm:px-3.5 text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600/40 ${
              statusFilter === "completed"
                ? "od-stat-card--selected border-sky-600 shadow-sm"
                : "opacity-85 hover:opacity-100"
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight">Completed</span>
              <div className="w-6 h-6 rounded-md bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <p className="text-xl sm:text-2xl font-display font-extrabold text-slate-900 tabular-nums">{completedTournaments.length}</p>
              <span className="hidden sm:inline text-[11px] font-medium text-slate-500">Archived</span>
            </div>
          </button>
        </div>

        {/* ── Tournaments Section ── */}
        <div className="space-y-3">
          <div className="od-discovery-toolbar flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
            <div className="relative w-full sm:w-72 md:w-80 min-w-0 shrink-0">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search tournaments..."
                aria-label="Search tournaments"
                className="od-search-input pl-9 pr-9 h-10 text-sm text-foreground placeholder:text-slate-400 w-full bg-white border-border rounded-lg shadow-2xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {safeTournaments.length > 0 && (
              <div className="od-sport-filter-row inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg shadow-2xs min-w-0 sm:ml-auto max-w-full overflow-x-auto scrollbar-none">
                <button
                  type="button"
                  onClick={() => setSportFilter("all")}
                  className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30 ${
                    sportFilter === "all"
                      ? "bg-[#0F172A] text-white font-bold shadow-2xs"
                      : "bg-transparent text-slate-600 font-semibold hover:text-slate-950 hover:bg-slate-100"
                  }`}
                >
                  All Sports
                </button>
                {sortedSportsList.map((sport: string) => {
                  const selected = sportFilter.toLowerCase() === sport.toLowerCase();
                  return (
                    <button
                      key={sport}
                      type="button"
                      onClick={() => setSportFilter(s => (s.toLowerCase() === sport.toLowerCase() ? "all" : sport))}
                      className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs capitalize transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30 ${
                        selected
                          ? "bg-[#0F172A] text-white font-bold shadow-2xs"
                          : "bg-transparent text-slate-600 font-semibold hover:text-slate-950 hover:bg-slate-100"
                      }`}
                    >
                      <SportTechIcon sport={sport} className={cn("w-3.5 h-3.5 shrink-0", selected ? "text-sky-300" : resolveSportLabelColorClass(sport, false))} />
                      {sport}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {safeTournaments.length === 0 ? (
            <div className="space-y-4">
              {/* Welcome banner for first-time organizers */}
              <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
                <div className="max-w-lg">
                  <p className="text-xs font-bold uppercase tracking-widest text-sky-700 mb-3">Welcome to BidWar</p>
                  <h2 className="text-2xl font-display font-black text-foreground mb-2">Set up your first tournament</h2>
                  <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
                    You are a few steps away from running a professional live sports auction or match scoring console. Create your tournament, add teams and players, and go live in minutes.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6 text-xs">
                    {[
                      { step: "1", label: "Create tournament", desc: "Name, sport, teams budget" },
                      { step: "2", label: "Add teams & players", desc: "Franchises and player pool" },
                      { step: "3", label: "Run auction or scoring", desc: "Live console + big screen" },
                    ].map(s => (
                      <div key={s.step} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-md bg-slate-900 text-white flex items-center justify-center text-[10px] font-bold flex-shrink-0 mt-0.5">{s.step}</span>
                        <div>
                          <p className="font-semibold text-foreground">{s.label}</p>
                          <p className="text-muted-foreground">{s.desc}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-4 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      disabled={isLocked}
                      className="od-btn-primary-dark inline-flex items-center justify-center gap-2 h-11 px-5 text-sm rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-4 h-4 text-white stroke-[2.5]" /> Start Tournament Setup
                    </button>
                    <a
                      href="/how-to-use"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1.5"
                    >
                      <BookOpen className="w-3.5 h-3.5" /> How to Use BidWar Software
                    </a>
                  </div>
                </div>
              </div>
            </div>
          ) : filteredTournaments.length === 0 ? (
            <Card className="border-border/50 bg-card/20">
              <CardContent className="py-12 text-center space-y-2">
                <p className="text-muted-foreground text-sm font-medium">No tournaments match your filter or search.</p>
                <button
                  type="button"
                  onClick={() => { setStatusFilter("all"); setSportFilter("all"); setSearch(""); }}
                  className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  Clear all filters
                </button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 md:gap-3.5 od-tournament-grid">
              {filteredTournaments.map((t: Tournament, i: number) => {
                const isAuction = t.auctionEnabled !== false;
                const isCompleted = isOrganizerTournamentCompleted(t);
                const isLiveRunning = !isCompleted && t.status === "active";
                const isPaused = !isCompleted && isAuction && t.status === "paused";
                const isGettingReady = !isCompleted && !isLiveRunning && !isPaused;
                const statusLabel = isCompleted
                  ? "Completed"
                  : isAuction
                    ? getOrganizerAuctionStatusLabel(t.status)
                    : t.status === "active"
                      ? "Live"
                      : "Getting Ready";
                const locationStr = formatTournamentLocation(t);
                const auctionDateStr = isAuction ? formatTournamentDate(t.auctionDate) : null;
                const tournamentDateStr = formatDateRange(t.matchDates);
                const logo = t.logoUrl ? cldUrl(t.logoUrl, "thumbnail") || t.logoUrl : null;
                const auctionCta = resolveOrganizerAuctionCta({ auctionEnabled: t.auctionEnabled });
                const scoringCta = resolveOrganizerScoringCta({
                  sport: t.sport,
                  scoringEnabled: t.scoringEnabled,
                });

                const cardStateClass = isLocked
                  ? "border-slate-200 bg-white"
                  : isCompleted
                    ? "od-tournament-card--completed"
                    : isLiveRunning
                      ? "od-tournament-card--live"
                      : isGettingReady
                        ? "od-tournament-card--ready"
                        : "";

                return (
                <motion.div
                  key={t.id}
                  className="motion-safe-hover"
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reduceMotion ? { duration: 0 } : { delay: Math.min(i * 0.035, 0.28) }}
                  whileHover={reduceMotion ? undefined : { y: -3 }}
                >
                  <Card
                    aria-disabled={isLocked}
                    className={cn(
                      "od-tournament-card group relative overflow-hidden rounded-xl flex flex-col",
                      cardStateClass,
                    )}
                  >
                    <div className="od-card-decor" aria-hidden>
                      <SportTechCardWatermark sport={t.sport} />
                    </div>

                    {/* ── Top Broadcast Telemetry / Championship Finish Rail ── */}
                    {!isLocked && isCompleted ? (
                      <div className="relative z-10 overflow-hidden bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#334155] px-3.5 py-2 flex items-center justify-between gap-2 border-b border-slate-700/60">
                        <div className="od-completed-sheen pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/15 to-transparent" aria-hidden />
                        <div className={cn("relative z-10 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider", resolveSportLabelColorClass(t.sport, true))}>
                          <SportTechIcon sport={t.sport} className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.sport}</span>
                        </div>
                        <div className="relative z-10 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-white">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" aria-hidden />
                          <span>Completed</span>
                        </div>
                      </div>
                    ) : (
                      <div className="relative z-10">
                        <div
                          className={cn(
                            "h-1 w-full relative overflow-hidden",
                            isLocked
                              ? "bg-rose-500"
                              : isLiveRunning
                                ? "bg-[#059669]"
                                : isPaused
                                  ? "bg-orange-500"
                                  : "bg-indigo-100",
                          )}
                          aria-hidden
                        >
                          {!isLocked && isLiveRunning && (
                            <div className="od-telemetry-scan absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
                          )}
                          {!isLocked && isGettingReady && (
                            <div className="h-full w-2/3 bg-gradient-to-r from-indigo-500 to-indigo-600" />
                          )}
                        </div>
                        <div className="px-3.5 py-2 flex items-center justify-between gap-2 border-b border-slate-200/80">
                          <div className={cn("flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider", resolveSportLabelColorClass(t.sport, false))}>
                            <SportTechIcon sport={t.sport} className="w-3.5 h-3.5 shrink-0" />
                            <span>{t.sport}</span>
                          </div>
                          {isLocked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide bg-rose-50 text-rose-700 border border-rose-200">
                              <Lock className="w-2.5 h-2.5 text-rose-600" aria-hidden />
                              Account Locked
                            </span>
                          ) : isLiveRunning ? (
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#047857]">
                              <span className="flex items-end gap-[2px] h-3" aria-hidden="true">
                                <span className="od-eq-bar od-eq-bar--1 w-[2.5px] h-3 bg-[#059669] rounded-[1px]" />
                                <span className="od-eq-bar od-eq-bar--2 w-[2.5px] h-3 bg-[#059669] rounded-[1px]" />
                                <span className="od-eq-bar od-eq-bar--3 w-[2.5px] h-3 bg-[#059669] rounded-[1px]" />
                              </span>
                              <span>{statusLabel}</span>
                            </div>
                          ) : isPaused ? (
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#C2410C]">
                              <span className="flex items-center gap-[2px]" aria-hidden="true">
                                <span className="w-[2.5px] h-2.5 bg-[#EA580C] rounded-[1px]" />
                                <span className="w-[2.5px] h-2.5 bg-[#EA580C] rounded-[1px]" />
                              </span>
                              <span>{statusLabel}</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#4338CA]">
                              <span className="flex items-center gap-[2px]" aria-hidden="true">
                                <span className="od-ready-tick--1 w-1 h-2.5 bg-indigo-600 rounded-[1px]" />
                                <span className="od-ready-tick--2 w-1 h-2.5 bg-indigo-600 rounded-[1px]" />
                                <span className="od-ready-tick--3 w-1 h-2.5 bg-indigo-300 rounded-[1px]" />
                              </span>
                              <span>{statusLabel}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <CardContent className="relative z-10 p-3.5 flex flex-col gap-2.5 flex-1 pointer-events-auto">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="shrink-0">
                          <div
                            className={cn(
                              "w-11 h-11 sm:w-12 sm:h-12 rounded-lg border p-1 flex items-center justify-center",
                              isCompleted ? "bg-white border-slate-300" : "bg-slate-50 border-slate-200",
                            )}
                          >
                            {logo ? (
                              <img
                                src={logo}
                                alt={t.name}
                                className="w-full h-full object-contain rounded-lg"
                              />
                            ) : (
                              <SportTechIcon sport={t.sport} className={cn("w-6 h-6", resolveSportLabelColorClass(t.sport, false))} />
                            )}
                          </div>
                        </div>

                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => {
                              if (isLocked) return;
                              navigate(
                                isAuction
                                  ? auctionOverviewPath(t.id)
                                  : resolveScoringEntryPath(t.id, t.sport),
                              );
                            }}
                            title={t.name}
                            className="od-card-title text-left w-full line-clamp-2 cursor-pointer hover:text-sky-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/40 rounded-sm disabled:cursor-not-allowed"
                          >
                            {t.name}
                          </button>
                          {locationStr ? (
                            <div className="flex items-start gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" aria-hidden />
                              <span className="text-[11px] sm:text-xs font-medium text-slate-600 leading-tight line-clamp-2">{locationStr}</span>
                            </div>
                          ) : null}
                        </div>

                        <div className="od-card-actions relative z-20 shrink-0 self-start -mr-1 -mt-0.5">
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-10 w-10 sm:h-8 sm:w-8 text-slate-500 hover:text-slate-900 hover:bg-slate-100 shrink-0 pointer-events-auto"
                              disabled={isLocked}
                              aria-label={`Actions for ${t.name}`}
                              onPointerDown={(e) => e.stopPropagation()}
                            >
                              <MoreVertical className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48 z-[100]">
                            <DropdownMenuItem
                              onClick={() =>
                                navigate(
                                  isAuction
                                    ? auctionOverviewPath(t.id)
                                    : resolveScoringEntryPath(t.id, t.sport),
                                )
                              }
                              className="gap-2 cursor-pointer font-semibold"
                            >
                              <Trophy className="w-3.5 h-3.5 text-slate-700" /> Manage Tournament
                            </DropdownMenuItem>
                            {isAuction && t.licenseStatus !== "active" && !isCompleted && (
                              <DropdownMenuItem
                                disabled={isLocked}
                                onClick={() => handleOpenLicenseRequest(t)}
                                className="gap-2 cursor-pointer text-indigo-700 font-semibold"
                              >
                                <Zap className="w-3.5 h-3.5 text-indigo-600" />
                                {pendingLicenseRequests[t.id] ? "License Under Review" : "Request Live License"}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onClick={() => navigate(`/tournament/${t.id}/settings`)} className="gap-2 cursor-pointer">
                              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" /> Settings
                            </DropdownMenuItem>
                            {isAuction && (
                              <DropdownMenuItem onClick={() => navigate(`/tournament/${t.id}/liveviewer`)} className="gap-2 cursor-pointer">
                                <Tv className="w-3.5 h-3.5 text-sky-600" /> LED Big Screen
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              onClick={() =>
                                navigate(
                                  isAuction
                                    ? `/tournament/${t.id}/links`
                                    : `/tournament/${t.id}/settings`,
                                )
                              }
                              className="gap-2 cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5 text-slate-600" />{" "}
                              {isAuction ? "Share Links" : "Tournament Settings"}
                            </DropdownMenuItem>
                            {isAuction && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  disabled={isLocked || downloadingRulesTid === t.id}
                                  onClick={() => { void handleDownloadAuctionRules(t); }}
                                  className="gap-2 cursor-pointer"
                                >
                                  {downloadingRulesTid === t.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5 text-slate-500" />
                                  )}
                                  Download Rules PDF
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-slate-200/80 text-[11px] sm:text-xs flex-1 min-h-0">
                        <div className="flex flex-col gap-0.5 text-foreground tabular-nums">
                          {auctionDateStr && (
                            <p className="leading-tight">
                              <span className="text-slate-500">Auction Date: </span>
                              <span className="font-semibold text-slate-900">{auctionDateStr}</span>
                            </p>
                          )}

                          {tournamentDateStr ? (
                            <p className="leading-tight">
                              <span className="text-slate-500">Tournament Date: </span>
                              <span className="font-semibold text-slate-900">{tournamentDateStr}</span>
                            </p>
                          ) : (
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                              <Calendar className="w-3 h-3 text-slate-400 shrink-0" aria-hidden />
                              <span>Created {formatTournamentDate(t.createdAt)}</span>
                            </div>
                          )}
                        </div>

                        {isAuction && t.licenseStatus !== "active" && !isCompleted && !isLocked && (
                          <div className="pt-1">
                            {pendingLicenseRequests[t.id] ? (
                              <span className="inline-flex items-center gap-1.5 pl-2 border-l-2 border-indigo-500 text-[11px] font-bold text-indigo-700">
                                <Clock className="w-3 h-3 text-indigo-600 shrink-0" aria-hidden />
                                License Requested
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenLicenseRequest(t);
                                }}
                                className="group/lic inline-flex items-center gap-1.5 pl-2 pr-1.5 py-0.5 rounded-r-md border-l-2 border-indigo-500 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50/80 hover:text-indigo-950 transition-colors cursor-pointer"
                                title="Upgrade tournament from Trial to Live license"
                              >
                                <Zap className="w-3 h-3 text-indigo-600 shrink-0" aria-hidden />
                                <span>Need License</span>
                                <ArrowRight className="w-3 h-3 text-indigo-600 transition-transform group-hover/lic:translate-x-0.5" aria-hidden />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch gap-2 pt-1.5 mt-auto">
                        <TournamentModuleCta
                          kind="auction"
                          state={auctionCta}
                          locked={isLocked}
                          onClick={() => navigate(auctionOverviewPath(t.id))}
                        />
                        <TournamentModuleCta
                          kind="scoring"
                          state={scoringCta}
                          locked={isLocked}
                          onClick={() => navigate(resolveScoringEntryPath(t.id, t.sport))}
                        />
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <CreateTournamentModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(tournamentId) => {
          if (!tournamentId) setCreateOpen(false);
          onRefresh();
        }}
      />

      <RequestTournamentLicenseModal
        open={licenseModalOpen}
        onClose={() => {
          setLicenseModalOpen(false);
          setSelectedTournamentForLicense(null);
        }}
        tournament={selectedTournamentForLicense}
        initialMobile={organizer.mobile}
        onSuccess={() => {
          void fetchPendingLicenseRequests();
          onRefresh();
        }}
      />
      </div>
    </div>
  );
}

// ─── Main Export ──────────────────────────────────────────────────────────────

export default function OrganizerPortal() {
  const queryClient = useQueryClient();
  const {
    organizer,
    tournaments,
    isLoggedIn,
    isLoading,
    refresh,
  } = useOrganizerAccountAuth();
  const [forceNeedsMobile, setForceNeedsMobile] = useState(false);
  const search = useSearch();
  const [, navigate] = useLocation();
  const bootHandledRef = useRef(false);

  const nextParam = useMemo(() => {
    try { return new URLSearchParams(search).get("next") ?? ""; } catch { return ""; }
  }, [search]);

  const needsMobile =
    forceNeedsMobile || !!(organizer?.needsMobile || organizer?.incompleteProfile);

  const [googleError, setGoogleError] = useState("");
  const [googleRedirectUriHint, setGoogleRedirectUriHint] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(search);
    const err = params.get("error");
    if (err) {
      const redirectUri = params.get("oauth_redirect_uri");
      setGoogleRedirectUriHint(redirectUri ?? "");
      setGoogleError(GOOGLE_ERROR_MESSAGES[err] ?? "Google sign-in failed. Please try again.");
    } else if (params.get("require_mobile") === "1") {
      setForceNeedsMobile(true);
    }
  }, [search]);

  useEffect(() => {
    if (isLoading || bootHandledRef.current) return;
    bootHandledRef.current = true;

    const params = new URLSearchParams(search);
    const next = params.get("next") ?? "";
    if (params.get("google_ok") === "1") {
      if (!isLoggedIn) {
        setGoogleError(
          "Google sign-in succeeded but your browser did not save the session. Clear cookies for this site and try again.",
        );
      }
    }
    // If already logged in and there's a ?next= param, navigate only when access is confirmed.
    // Blind redirects to /tournament/:id caused an infinite loop with OrganizerGuard.
    // Cross-app paths (/mobile, /owner-app, /scoring-app) must use a full page load.
    if (isLoggedIn && next.startsWith("/")) {
      void (async () => {
        const tournamentMatch = next.match(
          /^(?:\/scoring-app)?\/tournament\/(\d+)(?:\/|$)/,
        );
        if (tournamentMatch) {
          const tid = parseInt(tournamentMatch[1], 10);
          const canAccess = await checkOrganizerAuth(tid);
          if (canAccess) {
            navigateAfterOrganizerAuth(next, navigate);
          }
          return;
        }
        navigateAfterOrganizerAuth(next, navigate);
      })();
    }
  }, [isLoading, isLoggedIn, navigate]);

  async function handleLogout() {
    await logoutOrganizerAccount();
    clearOrganizerClientState(queryClient);
    setForceNeedsMobile(false);
  }

  const {
    warningVisible,
    warningSecondsLeft,
    continueSession,
    lockMinutes,
  } = useOrganizerInactivityLogout({
    enabled: isLoggedIn,
  });

  function handleAuthSuccess(org: OrganizerInfo, tours: Tournament[]) {
    setOrganizerAccountAuthData(queryClient, { organizer: org, tournaments: tours });
    setForceNeedsMobile(!!(org.needsMobile || org.incompleteProfile));
    // Navigation to nextParam is handled by finishAccountSession in AuthForm
    // to avoid double-navigate. Only navigate here if no nextParam (stay on /organizer,
    // show dashboard).
  }

  function handleProfileComplete(org: OrganizerInfo) {
    patchOrganizerAccountAuthOrganizer(queryClient, org);
    setForceNeedsMobile(false);
  }

  function handlePasswordSet(org: OrganizerInfo) {
    patchOrganizerAccountAuthOrganizer(queryClient, org);
  }

  if (isLoading) {
    return <GlobalLoadingScreen theme="light" label="Loading Organizer..." />;
  }

  return (
    <div data-surface="organizer" className="bw-organizer-light min-h-screen bg-background text-foreground relative selection:bg-slate-900 selection:text-white">
      <AnimatePresence mode="wait">
        {organizer && needsMobile ? (
          <motion.div key="complete-profile" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <CompleteProfileForm onComplete={handleProfileComplete} />
          </motion.div>
        ) : organizer ? (
          <motion.div key="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <OrganizerDashboard
              organizer={organizer}
              tournaments={tournaments}
              onLogout={handleLogout}
              onRefresh={() => { void refresh(); }}
              onPasswordSet={handlePasswordSet}
            />
          </motion.div>
        ) : (
          <motion.div key="auth" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <AuthForm onSuccess={handleAuthSuccess} initialError={googleError} initialRedirectUriHint={googleRedirectUriHint} next={nextParam} />
          </motion.div>
        )}
      </AnimatePresence>

      {warningVisible && (
        <AdminLockWarning
          secondsLeft={warningSecondsLeft}
          lockMinutes={lockMinutes}
          onContinue={continueSession}
        />
      )}
    </div>
  );
}
