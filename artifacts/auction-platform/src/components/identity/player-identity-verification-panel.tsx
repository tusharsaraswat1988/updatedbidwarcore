import { useState } from "react";
import { ShieldCheck, KeyRound, Loader2, Flag, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RegNotice } from "@/components/registration/registration-chrome";
import { parseIndianMobile } from "@workspace/api-base/mobile";

export type IdentityState =
  | "verified_pin_required"
  | "verified_pin_setup_required"
  | "legacy_claimable"
  | "ambiguous_conflict"
  | "under_admin_review"
  | "new_player";

export type ClaimCandidate = {
  id: string;
  canonicalName: string;
  city: string | null;
  sport: string;
  defaultRole: string | null;
  photoUrl: string | null;
  age: number | null;
  gender: string | null;
  appearancesCount: number;
};

export interface PlayerIdentityVerificationPanelProps {
  mobileNumber: string;
  registrationCode: string;
  identityState: IdentityState | null;
  authenticated: boolean;
  signupVerified: boolean;
  signupPin: string;
  onSignupPinChange: (pin: string) => void;
  onAuthenticated: (payload: {
    globalPlayer?: any;
    sportProfiles?: any[];
    tournamentPlayer?: any;
  }) => void;
  onSignupOtpVerified: (otpChallengeToken: string) => void;
  onOpenReportDialog: (defaultCategory?: string) => void;
}

export function PlayerIdentityVerificationPanel({
  mobileNumber,
  registrationCode,
  identityState,
  authenticated,
  signupVerified,
  signupPin,
  onSignupPinChange,
  onAuthenticated,
  onSignupOtpVerified,
  onOpenReportDialog,
}: PlayerIdentityVerificationPanelProps) {
  const [pinInput, setPinInput] = useState("");
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const [forgotMode, setForgotMode] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpInfo, setOtpInfo] = useState<string | null>(null);

  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [claimCandidate, setClaimCandidate] = useState<ClaimCandidate | null>(null);
  const [newPin, setNewPin] = useState("");
  const [confirming, setConfirming] = useState(false);

  if (!identityState) return null;

  const mobileParsed = parseIndianMobile(mobileNumber);
  const normalizedMobile = mobileParsed.ok ? mobileParsed.normalized : mobileNumber;

  async function handlePinLogin() {
    if (!/^\d{4}$/.test(pinInput)) {
      setPinError("Enter your 4-digit Security PIN.");
      return;
    }
    setPinError(null);
    setPinLoading(true);
    try {
      const res = await fetch("/api/player-identity/pin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mobileNumber: normalizedMobile,
          pin: pinInput,
          code: registrationCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPinError(data?.error || "Invalid mobile number or Security PIN.");
        return;
      }
      setPinInput("");
      onAuthenticated(data);
    } catch {
      setPinError("Unable to verify PIN right now.");
    } finally {
      setPinLoading(false);
    }
  }

  async function handleSendIdentityOtp(purpose: "player_claim" | "player_signup" | "player_pin_reset") {
    setOtpError(null);
    setOtpInfo(null);
    setOtpLoading(true);
    try {
      const res = await fetch("/api/player-identity/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mobileNumber: normalizedMobile,
          purpose,
          code: registrationCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data?.error || "Unable to send OTP right now.");
        return;
      }
      setOtpSent(true);
      setOtpInfo("A 6-digit verification OTP has been sent to your mobile number.");
    } catch {
      setOtpError("Unable to send OTP right now.");
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleVerifyIdentityOtp(purpose: "player_claim" | "player_signup" | "player_pin_reset") {
    const clean = otpCode.replace(/\D/g, "").slice(0, 6);
    if (clean.length !== 6) {
      setOtpError("Please enter the 6-digit OTP.");
      return;
    }
    setOtpError(null);
    setOtpLoading(true);
    try {
      const res = await fetch("/api/player-identity/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mobileNumber: normalizedMobile,
          otp: clean,
          purpose,
          code: registrationCode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.otpChallengeToken) {
        setOtpError(data?.error || "Invalid or expired OTP.");
        return;
      }

      setChallengeToken(data.otpChallengeToken);
      setOtpCode("");

      if (purpose === "player_claim") {
        if (data?.claimCandidate?.status === "claimable") {
          setClaimCandidate(data.claimCandidate.globalPlayer);
        } else {
          setOtpError("This profile requires manual admin review due to conflicting historical records.");
        }
      } else if (purpose === "player_signup") {
        onSignupOtpVerified(data.otpChallengeToken);
      }
    } catch {
      setOtpError("Unable to verify OTP right now.");
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleClaimProfile() {
    if (!challengeToken) return;
    if (!/^\d{4}$/.test(newPin)) {
      setOtpError("Create a 4-digit Security PIN to protect your profile.");
      return;
    }
    setOtpError(null);
    setConfirming(true);
    try {
      const res = await fetch("/api/player-identity/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otpChallengeToken: challengeToken,
          pin: newPin,
          confirmClaim: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data?.error || "Unable to claim profile.");
        return;
      }
      setNewPin("");
      setClaimCandidate(null);
      setChallengeToken(null);
      onAuthenticated(data);
    } catch {
      setOtpError("Unable to claim profile right now.");
    } finally {
      setConfirming(false);
    }
  }

  async function handleResetPin() {
    if (!challengeToken) return;
    if (!/^\d{4}$/.test(newPin)) {
      setOtpError("Enter a new 4-digit Security PIN.");
      return;
    }
    setOtpError(null);
    setConfirming(true);
    try {
      const res = await fetch("/api/player-identity/pin/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          otpChallengeToken: challengeToken,
          newPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOtpError(data?.error || "Unable to reset PIN.");
        return;
      }
      setNewPin("");
      setForgotMode(false);
      setChallengeToken(null);
      setOtpSent(false);
      onAuthenticated(data);
    } catch {
      setOtpError("Unable to reset PIN right now.");
    } finally {
      setConfirming(false);
    }
  }

  const reportButton = (category?: string, label = "Report issue to Admin") => (
    <button
      type="button"
      onClick={() => onOpenReportDialog(category)}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:underline"
    >
      <Flag className="h-3.5 w-3.5" />
      {label}
    </button>
  );

  if (authenticated) {
    return (
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-800">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Verified Player Identity Active
        </span>
        {reportButton("incorrect_profile", "Incorrect profile? Report to Admin")}
      </div>
    );
  }

  if (identityState === "ambiguous_conflict" || identityState === "under_admin_review") {
    return (
      <div className="mt-2 space-y-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
        <div className="flex items-start gap-2 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">
              {identityState === "under_admin_review"
                ? "This mobile number is currently under Admin Review"
                : "Multiple player records share this mobile number"}
            </p>
            <p className="mt-1 text-amber-900">
              For your security, automatic claiming is paused so separate players are never merged.
              Please submit a report to Admin to resolve this mobile number safely.
            </p>
          </div>
        </div>
        {reportButton("multiple_players_same_mobile", "Report to Admin for Resolution")}
      </div>
    );
  }

  if (identityState === "verified_pin_required") {
    return (
      <div className="mt-2 space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-3">
        {!forgotMode ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                Enter your 4-digit Security PIN
              </span>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(true);
                  setOtpSent(false);
                  setOtpError(null);
                  setChallengeToken(null);
                }}
                className="text-xs font-medium text-primary hover:underline"
              >
                Forgot PIN?
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder="4-digit PIN"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className="w-36"
                aria-label="4-digit Security PIN"
              />
              <Button type="button" size="sm" disabled={pinLoading} onClick={() => void handlePinLogin()}>
                {pinLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Verify PIN
              </Button>
            </div>
            {pinError && <p className="text-xs font-medium text-destructive">{pinError}</p>}
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Reset 4-digit Security PIN via OTP</span>
              <button
                type="button"
                onClick={() => setForgotMode(false)}
                className="text-xs text-muted-foreground hover:underline"
              >
                Back to PIN login
              </button>
            </div>
            {otpInfo && <p className="text-xs text-emerald-700">{otpInfo}</p>}
            {otpError && <p className="text-xs text-destructive">{otpError}</p>}
            {!challengeToken ? (
              !otpSent ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={otpLoading}
                  onClick={() => void handleSendIdentityOtp("player_pin_reset")}
                >
                  {otpLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Send OTP to Reset PIN
                </Button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit OTP"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="w-36"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={otpLoading}
                    onClick={() => void handleVerifyIdentityOtp("player_pin_reset")}
                  >
                    {otpLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                    Verify OTP
                  </Button>
                </div>
              )
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="New 4-digit PIN"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="w-40"
                />
                <Button type="button" size="sm" disabled={confirming} onClick={() => void handleResetPin()}>
                  {confirming && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                  Save New PIN
                </Button>
              </div>
            )}
          </div>
        )}
        <div>{reportButton("incorrect_profile")}</div>
      </div>
    );
  }

  if (identityState === "legacy_claimable" || identityState === "verified_pin_setup_required") {
    return (
      <div className="mt-2 space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
        <RegNotice tone="pending">
          An existing player record matches this mobile number. Verify via OTP to confirm and claim your profile.
        </RegNotice>
        {otpInfo && <p className="text-xs text-emerald-700">{otpInfo}</p>}
        {otpError && <p className="text-xs text-destructive">{otpError}</p>}

        {!claimCandidate ? (
          !otpSent ? (
            <Button
              type="button"
              size="sm"
              disabled={otpLoading}
              onClick={() => void handleSendIdentityOtp("player_claim")}
            >
              {otpLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Send OTP to Claim Profile
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter 6-digit OTP"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-40"
              />
              <Button
                type="button"
                size="sm"
                disabled={otpLoading}
                onClick={() => void handleVerifyIdentityOtp("player_claim")}
              >
                {otpLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Verify OTP
              </Button>
            </div>
          )
        ) : (
          <div className="space-y-3 rounded-md border bg-background p-3">
            <div className="text-xs">
              <p className="font-semibold text-foreground">Confirm Your Player Profile</p>
              <p className="mt-1 text-muted-foreground">
                Name: <strong className="text-foreground">{claimCandidate.canonicalName}</strong>
                {claimCandidate.city ? ` • ${claimCandidate.city}` : ""}
                {claimCandidate.defaultRole ? ` • ${claimCandidate.defaultRole}` : ""}
              </p>
              <p className="text-muted-foreground">
                Previous registrations: {claimCandidate.appearancesCount}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder="Create 4-digit PIN"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className="w-40"
                aria-label="Create 4-digit Security PIN"
              />
              <Button type="button" size="sm" disabled={confirming} onClick={() => void handleClaimProfile()}>
                {confirming && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Confirm & Claim Profile
              </Button>
            </div>
            <div>{reportButton("incorrect_profile", "Not my profile? Report to Admin")}</div>
          </div>
        )}
        {!claimCandidate && <div>{reportButton("incorrect_profile")}</div>}
      </div>
    );
  }

  // new_player
  return (
    <div className="mt-2 space-y-2.5 rounded-lg border border-border bg-muted/30 p-3">
      {!signupVerified ? (
        <>
          <p className="text-xs font-medium text-foreground">
            New player? Verify your mobile number via OTP to create your secure player profile.
          </p>
          {otpInfo && <p className="text-xs text-emerald-700">{otpInfo}</p>}
          {otpError && <p className="text-xs text-destructive">{otpError}</p>}
          {!otpSent ? (
            <Button
              type="button"
              size="sm"
              disabled={otpLoading}
              onClick={() => void handleSendIdentityOtp("player_signup")}
            >
              {otpLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Send OTP to Verify Mobile
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter 6-digit OTP"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-40"
              />
              <Button
                type="button"
                size="sm"
                disabled={otpLoading}
                onClick={() => void handleVerifyIdentityOtp("player_signup")}
              >
                {otpLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Verify OTP
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            Mobile verified! Create a 4-digit Security PIN for future logins:
          </div>
          <Input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder="Create 4-digit Security PIN"
            value={signupPin}
            onChange={(e) => onSignupPinChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="w-48"
            aria-label="Create 4-digit Security PIN"
          />
        </div>
      )}
      <div>{reportButton("mobile_belongs_to_other")}</div>
    </div>
  );
}
