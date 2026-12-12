import { useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { useBranding } from "@/hooks/useBranding";
import { HEADER_BRAND_LOGO_FALLBACK } from "@/lib/brand-assets";
import { OWNER_AUTH_LOGIN } from "@/lib/brand-usage";
import { parseOwnerDeepLink, submitOwnerMobile } from "@/lib/owner-flow";

export function MobileEntry() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const deepLink = useMemo(() => parseOwnerDeepLink(search), [search]);

  const [mobile, setMobile] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { brandName, logos, poweredByText, miniBrandText } = useBranding();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = mobile.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError("");

    const result = await submitOwnerMobile(trimmed, deepLink);

    if (result.kind === "route") {
      setLocation(result.path);
      return;
    }
    if (result.kind === "teams") {
      setLocation("/join/teams");
      return;
    }
    if (result.kind === "empty") {
      setError("No active auctions found for this number. Check with your organizer.");
    } else {
      setError(result.message);
    }
    setLoading(false);
  }

  return (
    <div className="h-full flex flex-col bg-transparent safe-top safe-bottom">
      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-8 pt-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-sm space-y-8"
        >
          <div className="text-center space-y-4">
            <div className="flex items-center justify-center -mt-4">
              {logos.mainReverse ? (
                <img src={logos.mainReverse} alt={brandName} className={OWNER_AUTH_LOGIN.sizeClass} />
              ) : logos.main ? (
                <img src={logos.main} alt={brandName} className={OWNER_AUTH_LOGIN.sizeClass} />
              ) : logos.mini ? (
                <img src={logos.mini} alt={brandName} className={OWNER_AUTH_LOGIN.sizeClass} />
              ) : (
                <img
                  src={HEADER_BRAND_LOGO_FALLBACK}
                  alt={brandName}
                  className={OWNER_AUTH_LOGIN.sizeClass}
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (!target.dataset.triedFallback) {
                      target.dataset.triedFallback = "1";
                      target.src = "/assets/branding/bidwar-reverse-logo-official.png";
                    }
                  }}
                />
              )}
            </div>
            <div>
              <h1 className="font-display font-black text-3xl text-white">Join your auction</h1>
              <p className="text-[#a8a0c4] text-base mt-2 leading-relaxed">
                Enter the mobile number registered with your team
              </p>
              {deepLink ? (
                <p className="text-amber-400/90 text-sm mt-3 font-semibold">
                  Team link detected — verify your mobile to continue.
                </p>
              ) : null}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={mobile}
              onChange={e => { setMobile(e.target.value); setError(""); }}
              placeholder="Mobile number"
              autoFocus
              className="w-full px-5 py-5 rounded-2xl border border-[#3d3670] text-center text-xl font-semibold bg-[#2a2458] text-white placeholder:text-[#6b6490] outline-none focus:border-amber-400/60 transition-colors"
            />

            <AnimatePresence>
              {error && (
                <motion.p
                  key="err"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="text-red-400 text-sm text-center font-semibold leading-relaxed"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            <motion.button
              type="submit"
              disabled={!mobile.trim() || loading}
              whileTap={{ scale: 0.97 }}
              className="w-full py-5 rounded-2xl font-display font-black text-xl text-black bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              style={{ boxShadow: "0 0 32px rgba(245,158,11,0.25)" }}
            >
              {loading ? (
                <div className="w-6 h-6 border-2 border-black border-t-transparent rounded-full animate-spin mx-auto" />
              ) : "Find my team"}
            </motion.button>
          </form>
        </motion.div>
      </div>
      <p className="shrink-0 pb-6 text-center text-sm uppercase tracking-widest text-[#3d3670]">
        {poweredByText} Engine
      </p>
    </div>
  );
}
