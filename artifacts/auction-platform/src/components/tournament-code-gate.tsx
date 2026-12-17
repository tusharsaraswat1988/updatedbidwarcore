import { useEffect, useState, useCallback, type ReactNode } from "react";
import { useSearch } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { Lock, Eye, EyeOff, AlertTriangle, RefreshCw } from "lucide-react";
import { useBranding } from "@/hooks/use-branding";
import { BootSplash } from "@/components/boot-splash";
import { getBrandLogoAlt } from "@/lib/brand-assets";

import { isBidWarLocalHost } from "@/lib/local-mode-host";

function sessionKey(tid: number) {
  return `tournament_verified_${tid}`;
}

function getCodeParam(search: string): string {
  try {
    return new URLSearchParams(search).get("code") ?? "";
  } catch {
    return "";
  }
}

async function establishDisplaySession(
  tournamentId: number,
  submittedCode: string | null | undefined,
): Promise<{ ok: boolean; status: number }> {
  const res = await fetch(`/api/tournaments/${tournamentId}/display-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ code: submittedCode ?? "" }),
  });
  return { ok: res.ok, status: res.status };
}

export function TournamentCodeGate({
  tournamentId,
  children,
  requiredModule = "auction",
  broadcastSafe = false,
}: {
  tournamentId: number;
  children: ReactNode;
  requiredModule?: "auction" | "scoring" | "any";
  /** OBS browser source: keep the page transparent so the camera is not covered. */
  broadcastSafe?: boolean;
}) {
  const search = useSearch();
  const { logos, brandName, poweredByText } = useBranding();
  const logoAlt = getBrandLogoAlt(brandName);
  const [status, setStatus] = useState<"loading" | "locked" | "unlocked" | "auction_disabled" | "scoring_disabled" | "invalid_module_state" | "error">("loading");
  const [auctionCode, setAuctionCode] = useState<string | null>(null);
  const [tournamentName, setTournamentName] = useState("");
  const [tournamentLogo, setTournamentLogo] = useState("");
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [inputError, setInputError] = useState("");
  const [verifying, setVerifying] = useState(false);

  const loadTournament = useCallback(() => {
    if (!tournamentId) return;

    if (isBidWarLocalHost()) {
      setStatus("unlocked");
      return;
    }

    let cancelled = false;
    setStatus("loading");

    (async () => {
      try {
        const r = await fetch(`/api/tournaments/${tournamentId}`, {
          credentials: "include",
        });
        if (cancelled) return;
        if (!r.ok) {
          // Transient server errors (5xx) → retry screen
          // Not found / client errors (4xx) → locked (no content to show)
          setStatus(r.status >= 500 ? "error" : "locked");
          return;
        }
        const data = (await r.json()) as {
          auctionCode?: string | null;
          name?: string;
          logoUrl?: string;
          auctionEnabled?: boolean | null;
          scoringEnabled?: boolean | null;
          productMode?: string | null;
        };
        if (cancelled) return;

        // Product module boundary checks
        if (data.auctionEnabled === false && data.scoringEnabled === false) {
          setStatus("invalid_module_state");
          return;
        }

        if (requiredModule === "auction" && data.auctionEnabled === false) {
          setStatus("auction_disabled");
          return;
        }

        if (requiredModule === "scoring" && data.scoringEnabled === false) {
          setStatus("scoring_disabled");
          return;
        }

        const ac = data.auctionCode ?? null;
        setAuctionCode(ac);
        setTournamentName(data.name ?? "");
        setTournamentLogo(
          data.logoUrl && !data.logoUrl.startsWith("data:") ? data.logoUrl : "",
        );

        // Already verified in this browser tab session?
        if (sessionStorage.getItem(sessionKey(tournamentId)) === "1") {
          const sessionRes = await establishDisplaySession(tournamentId, ac);
          if (cancelled) return;
          if (sessionRes.ok) {
            setStatus("unlocked");
            return;
          }
          if (sessionRes.status >= 500) {
            setStatus("error");
            return;
          }
          sessionStorage.removeItem(sessionKey(tournamentId));
        }

        if (!ac) {
          // Tournament has no auctionCode — allow through (backward compatible)
          const sessionRes = await establishDisplaySession(tournamentId, null);
          if (cancelled) return;
          setStatus(sessionRes.ok ? "unlocked" : "error");
          return;
        }

        // Auto-unlock from ?code= query param
        const paramCode = getCodeParam(search).toUpperCase();
        if (paramCode && paramCode === ac.toUpperCase()) {
          const sessionRes = await establishDisplaySession(tournamentId, paramCode);
          if (cancelled) return;
          if (sessionRes.ok) {
            sessionStorage.setItem(sessionKey(tournamentId), "1");
            setStatus("unlocked");
          } else {
            setStatus(sessionRes.status >= 500 ? "error" : "locked");
          }
          return;
        }

        setStatus("locked");
      } catch {
        if (!cancelled) {
          // Fail-closed: network / parse errors keep the gate locked
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tournamentId, search, requiredModule]);

  useEffect(() => {
    return loadTournament();
  }, [loadTournament]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || verifying) return;
    if (trimmed.toUpperCase() === (auctionCode ?? "").toUpperCase()) {
      setVerifying(true);
      setInputError("");
      try {
        const sessionRes = await establishDisplaySession(tournamentId, trimmed);
        if (sessionRes.ok) {
          sessionStorage.setItem(sessionKey(tournamentId), "1");
          setStatus("unlocked");
        } else {
          setInputError("Could not unlock display. Please try again.");
        }
      } catch {
        setInputError("Network error while unlocking display. Please try again.");
      } finally {
        setVerifying(false);
      }
    } else {
      setInputError("Incorrect code. Please try again.");
      setCode("");
    }
  }

  const gateFrameClass = broadcastSafe
    ? "relative flex h-[1080px] w-[1920px] items-end justify-center bg-transparent p-8 text-white"
    : "lovable-theme dark min-h-screen flex flex-col items-center justify-center px-6 bg-background selection:bg-primary selection:text-primary-foreground";

  if (status === "loading") {
    if (broadcastSafe) return null;
    return <BootSplash />;
  }

  if (status === "unlocked") {
    return <>{children}</>;
  }

  if (status === "auction_disabled") {
    return (
      <div className={gateFrameClass}>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-500/10 via-transparent to-transparent pointer-events-none" />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4, type: "spring" }}
          className="relative w-full max-w-md space-y-6 text-center"
        >
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-amber-500/15 border-2 border-amber-500/40">
            <Lock className="w-8 h-8 text-amber-400" />
          </div>
          <div>
            <h1 className="font-display font-black text-2xl text-white">Auction Not Enabled</h1>
            <p className="text-[#a1a1aa] text-sm mt-2">
              The Auction module is not enabled for this tournament.
            </p>
          </div>
          <div className="pt-2">
            <a
              href={`/tournament/${tournamentId}/settings`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#27272a] text-white hover:bg-[#3f3f46] transition-colors text-sm font-semibold"
            >
              Tournament Settings
            </a>
          </div>
          <div className="flex flex-col items-center gap-2 pt-4">
            {logos.mini && <img src={logos.mini} alt={logoAlt} className="h-6 w-auto opacity-40" />}
            <p className="text-[11px] text-[#3f3f46] uppercase tracking-widest">{poweredByText}</p>
          </div>
        </motion.div>
      </div>
    );
  }

  if (status === "scoring_disabled") {
    return (
      <div className={gateFrameClass}>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-500/10 via-transparent to-transparent pointer-events-none" />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.4, type: "spring" }}
          className="relative w-full max-w-md space-y-6 text-center"
        >
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-amber-500/15 border-2 border-amber-500/40">
            <Lock className="w-8 h-8 text-amber-400" />
          </div>
          <div>
            <h1 className="font-display font-black text-2xl text-white">Scoring Not Enabled</h1>
            <p className="text-[#a1a1aa] text-sm mt-2">
              The Sports Scoring module is not enabled for this tournament.
            </p>
          </div>
          <div className="pt-2">
            <a
              href={`/tournament/${tournamentId}/auction-overview`}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#27272a] text-white hover:bg-[#3f3f46] transition-colors text-sm font-semibold"
            >
              Go to Auction Overview
            </a>
          </div>
          <div className="flex flex-col items-center gap-2 pt-4">
            {logos.mini && <img src={logos.mini} alt={logoAlt} className="h-6 w-auto opacity-40" />}
            <p className="text-[11px] text-[#3f3f46] uppercase tracking-widest">{poweredByText}</p>
          </div>
        </motion.div>
      </div>
    );
  }

  if (status === "invalid_module_state") {
    return (
      <div className={gateFrameClass}>
        <div className="w-full max-w-md space-y-6 text-center">
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-red-500/15 border-2 border-red-500/40">
            <AlertTriangle className="w-8 h-8 text-red-400" />
          </div>
          <div>
            <h1 className="font-display font-black text-2xl text-white">Invalid Tournament State</h1>
            <p className="text-[#a1a1aa] text-sm mt-2">
              A tournament must have at least one enabled product module (auction or scoring).
            </p>
          </div>
          <div className="flex flex-col items-center gap-2 pt-4">
            {logos.mini && <img src={logos.mini} alt={logoAlt} className="h-6 w-auto opacity-40" />}
            <p className="text-[11px] text-[#3f3f46] uppercase tracking-widest">{poweredByText}</p>
          </div>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={gateFrameClass}>
        <div className="w-full max-w-sm space-y-6 text-center">
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center bg-red-500/15 border-2 border-red-500/40">
            <AlertTriangle className="w-8 h-8 text-red-400" />
          </div>
          <div>
            <h2 className="text-white font-bold text-xl">Could not load tournament</h2>
            <p className="text-[#71717a] text-sm mt-1">Check your connection and try again.</p>
          </div>
          <button
            onClick={loadTournament}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#27272a] text-white hover:bg-[#3f3f46] transition-colors text-sm font-semibold"
          >
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </div>
      </div>
    );
  }

  // status === "locked"
  const promptLabel = requiredModule === "scoring"
    ? "Enter the access code to view this scoreboard"
    : "Enter the auction code to view this page";
  const inputPlaceholder = requiredModule === "scoring" ? "ACCESS CODE" : "AUCTION CODE";

  return (
    <div className={gateFrameClass}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-yellow-500/10 via-transparent to-transparent pointer-events-none" />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.4, type: "spring" }}
        className="relative w-full max-w-sm space-y-8 text-center"
      >
        <div className="space-y-3">
          {tournamentLogo ? (
            <img
              src={tournamentLogo}
              alt=""
              className="w-20 h-20 object-contain mx-auto rounded-xl mb-2"
            />
          ) : (
            <div className="w-20 h-20 rounded-2xl mx-auto flex items-center justify-center bg-yellow-500/15 border-2 border-yellow-500/40">
              <Lock className="w-9 h-9 text-yellow-400" />
            </div>
          )}
          {tournamentName && (
            <h1 className="font-display font-black text-3xl text-white">{tournamentName}</h1>
          )}
          <p className="text-[#a1a1aa] text-sm">{promptLabel}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <input
              type={showCode ? "text" : "password"}
              value={code}
              onChange={e => { setCode(e.target.value.toUpperCase()); setInputError(""); }}
              placeholder={inputPlaceholder}
              autoComplete="off"
              autoFocus
              className="w-full px-5 py-4 rounded-2xl border border-[#27272a] text-center font-display font-black text-2xl tracking-[0.3em] bg-[#18181b]/80 text-white placeholder:text-[#52525b] outline-none focus:border-yellow-500/60 transition-all"
            />
            <button
              type="button"
              onClick={() => setShowCode(v => !v)}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-[#a1a1aa] transition-colors"
            >
              {showCode ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>

          <AnimatePresence>
            {inputError && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="text-red-400 text-sm text-center"
              >
                {inputError}
              </motion.p>
            )}
          </AnimatePresence>

          <button
            type="submit"
            disabled={!code.trim() || verifying}
            className="w-full py-4 rounded-2xl bg-yellow-400 text-black font-display font-black text-lg tracking-wide hover:bg-yellow-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {verifying ? "Unlocking..." : "Enter"}
          </button>
        </form>

        <div className="flex flex-col items-center gap-2">
          {logos.mini && <img src={logos.mini} alt={logoAlt} className="h-6 w-auto opacity-40" />}
          <p className="text-[11px] text-[#3f3f46] uppercase tracking-widest">{poweredByText}</p>
        </div>
      </motion.div>
    </div>
  );
}
