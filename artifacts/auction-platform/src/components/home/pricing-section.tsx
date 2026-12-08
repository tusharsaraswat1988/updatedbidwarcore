import { useState } from "react";
import { Trophy, Shield, Check, Clock, ChevronDown } from "lucide-react";
import type { PaymentPlan } from "@/components/payment-modal";
import { waMeUrl } from "@/lib/public-site-links";
import { CANONICAL_PRICING_TIERS } from "@workspace/api-base";

export type PricingTier = {
  label: string;
  price: string;
  gst: boolean;
  teams: string;
  desc: string;
  highlight: boolean;
  color: string;
  badge: string | null;
  discountedPrice: number | null;
  category: "club" | "franchise";
  cta?: string;
};

export const PRICING_TIERS: readonly PricingTier[] = CANONICAL_PRICING_TIERS.map((tier) => ({
  label: tier.label,
  price: tier.sellingPrice === 0 ? "Free" : `₹${tier.listPrice.toLocaleString("en-IN")}`,
  gst: tier.gstIncluded,
  teams: tier.teamsLabel,
  desc: tier.description,
  highlight: tier.highlight,
  color: tier.highlight
    ? "border-primary/80 bg-primary/10 shadow-[var(--shadow-broadcast)]"
    : "border-white/10 bg-card/40",
  badge: tier.badge,
  discountedPrice: tier.sellingPrice > 0 ? tier.sellingPrice : null,
  category: tier.category,
  cta: tier.cta,
}));

/**
 * Compact, Screen-Fitting Pricing Section — supports both dark marketing pages
 * (`/pricing`) and the light-mode public homepage (`/`).
 */
export function PricingSection({
  tiers = PRICING_TIERS,
  onSelectPlan,
  variant = "dark",
}: {
  tiers?: readonly PricingTier[];
  onSelectPlan: (plan: PaymentPlan) => void;
  variant?: "dark" | "light";
}) {
  const isLight = variant === "light";
  const [activeCategory, setActiveCategory] = useState<"club" | "franchise">("club");
  const [showBankDetails, setShowBankDetails] = useState(false);

  const filteredTiers = tiers.filter((t) => t.category === activeCategory);

  return (
    <section id="pricing" className="py-14 md:py-18 px-5 scroll-mt-24">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="text-center mb-7 space-y-2.5">
          <div
            className={
              isLight
                ? "inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-amber-900 font-semibold font-mono"
                : "text-[10px] uppercase tracking-[0.24em] text-primary font-semibold font-mono"
            }
          >
            One-Time Tournament License
          </div>
          <h2
            className={
              isLight
                ? "text-display-lg font-display font-bold text-slate-900"
                : "text-2xl md:text-4xl font-display font-bold text-foreground"
            }
          >
            Transparent Per-Tournament Pricing. No Monthly Subscriptions.
          </h2>
          <div
            className={
              isLight
                ? "flex flex-wrap items-center justify-center gap-2.5 text-xs sm:text-sm text-slate-600"
                : "flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground"
            }
          >
            <span
              className={
                isLight
                  ? "inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-0.5 font-mono text-[11px] font-bold text-amber-900 border border-amber-300"
                  : "inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-primary border border-primary/30"
              }
            >
              <Clock className="w-3 h-3" aria-hidden="true" /> 25% LIMITED DISCOUNT INCLUDED
            </span>
            <span aria-hidden="true">·</span>
            <span>Pay once per tournament · All auction screens included</span>
          </div>
          {isLight && (
            <p className="mx-auto max-w-2xl text-xs text-slate-600">
              Free Trial covers up to 2 teams using virtual points purses with no credit card required. Auction Licenses cover the Auction Module; Sports Scoring is licensed separately.
            </p>
          )}
        </div>

        {/* Category Switcher Tabs */}
        <div className="flex justify-center mb-7">
          <div
            role="tablist"
            aria-label="Tournament size pricing tiers"
            className={
              isLight
                ? "inline-flex flex-wrap justify-center rounded-full border border-slate-300 bg-white p-1 shadow-xs"
                : "inline-flex rounded-full border border-white/10 bg-black/40 p-1 backdrop-blur-md"
            }
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === "club"}
              onClick={() => setActiveCategory("club")}
              className={
                isLight
                  ? `min-h-10 rounded-full px-5 py-2 text-xs font-bold transition cursor-pointer ${
                      activeCategory === "club"
                        ? "bg-slate-900 text-white shadow-sm"
                        : "text-slate-700 hover:text-slate-900"
                    }`
                  : `rounded-full px-5 py-2 text-xs font-bold transition ${
                      activeCategory === "club"
                        ? "bg-primary text-primary-foreground shadow-md"
                        : "text-muted-foreground hover:text-foreground"
                    }`
              }
            >
              Club Leagues (2 – 8 Teams)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === "franchise"}
              onClick={() => setActiveCategory("franchise")}
              className={
                isLight
                  ? `min-h-10 rounded-full px-5 py-2 text-xs font-bold transition cursor-pointer ${
                      activeCategory === "franchise"
                        ? "bg-slate-900 text-white shadow-sm"
                        : "text-slate-700 hover:text-slate-900"
                    }`
                  : `rounded-full px-5 py-2 text-xs font-bold transition ${
                      activeCategory === "franchise"
                        ? "bg-primary text-primary-foreground shadow-md"
                        : "text-muted-foreground hover:text-foreground"
                    }`
              }
            >
              Franchise &amp; State Leagues (12 – 30 Teams)
            </button>
          </div>
        </div>

        {/* Pricing Cards Grid */}
        <div
          className={`grid gap-4 ${
            activeCategory === "club"
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {filteredTiers.map((p) => {
            const handlePlanSelect = () =>
              p.discountedPrice
                ? onSelectPlan({ label: p.label, price: p.price, discountedPrice: p.discountedPrice })
                : onSelectPlan({ label: p.label, price: p.price, discountedPrice: 0 });

            if (isLight) {
              return (
                <article
                  key={p.label}
                  className={`relative flex flex-col justify-between p-6 rounded-2xl bg-white transition-all duration-200 hover:-translate-y-0.5 ${
                    p.highlight
                      ? "border-2 border-amber-500 shadow-md ring-1 ring-amber-400/30"
                      : "border border-slate-300 shadow-sm hover:border-slate-400"
                  }`}
                >
                  {p.badge && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-amber-400 border border-amber-500 text-slate-950 text-[10px] font-mono font-bold uppercase tracking-wider shadow-xs whitespace-nowrap">
                      ★ {p.badge}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs uppercase tracking-widest text-amber-900 font-bold">
                        {p.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 border border-slate-200 px-2.5 py-0.5 font-mono text-[11px] text-slate-800 font-semibold">
                        <Trophy className="w-3 h-3 text-amber-700" aria-hidden="true" /> {p.teams}
                      </span>
                    </div>

                    <div className="mt-4">
                      {p.discountedPrice ? (
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-display font-bold text-slate-900 tabular-nums">
                            ₹{p.discountedPrice.toLocaleString("en-IN")}
                          </span>
                          <span className="text-xs text-slate-500 line-through font-mono tabular-nums">
                            {p.price}
                          </span>
                        </div>
                      ) : (
                        <div className="text-3xl font-display font-bold text-slate-900">Free</div>
                      )}
                      <div className="text-[11px] text-slate-600 font-mono mt-1">
                        {p.discountedPrice ? "per tournament · all taxes included" : "2 teams max · no card required"}
                      </div>
                    </div>

                    <p className="mt-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {p.desc}
                    </p>

                    <div className="mt-4 space-y-2 border-t border-slate-200 pt-3.5 text-xs text-slate-700">
                      <div className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Operator Console + Instant Undo</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>Mobile Bidding Web App (Any Phone)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                        <span>1080p60 LED Display &amp; OBS Overlay</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={handlePlanSelect}
                      className={`min-h-11 w-full py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
                        p.highlight
                          ? "gold-button gold-button-hover"
                          : "ghost-button ghost-button-hover"
                      }`}
                    >
                      {p.cta ?? "Get Started →"}
                    </button>
                  </div>
                </article>
              );
            }

            return (
              <div
                key={p.label}
                role="button"
                tabIndex={0}
                onClick={handlePlanSelect}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handlePlanSelect();
                  }
                }}
                className={`group relative flex flex-col justify-between p-5 rounded-2xl border ${p.color} transition-all duration-200 hover:-translate-y-1 hover:border-primary/60 cursor-pointer backdrop-blur-sm`}
              >
                {p.badge && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-[image:var(--gradient-gold)] text-primary-foreground text-[9px] font-mono font-bold uppercase tracking-wider shadow-md whitespace-nowrap">
                    ★ {p.badge}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs uppercase tracking-widest text-primary font-bold">
                      {p.label}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] text-foreground font-semibold">
                      <Trophy className="w-3 h-3 text-primary" /> {p.teams}
                    </span>
                  </div>

                  <div className="mt-3">
                    {p.discountedPrice ? (
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl font-display font-bold text-foreground">
                          ₹{p.discountedPrice.toLocaleString("en-IN")}
                        </span>
                        <span className="text-xs text-muted-foreground line-through font-mono">
                          {p.price}
                        </span>
                      </div>
                    ) : (
                      <div className="text-3xl font-display font-bold text-foreground">Free</div>
                    )}
                    <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                      {p.discountedPrice ? "per tournament · all taxes included" : "free forever · no card needed"}
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs text-muted-foreground leading-relaxed">
                    {p.desc}
                  </p>

                  <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-[11px] text-foreground/90 font-mono">
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Operator Console + Undo</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>Mobile Bidding PWA (Any Phone)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>1080p LED Stage Display</span>
                    </div>
                  </div>
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    className={`w-full py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition ${
                      p.highlight
                        ? "gold-button gold-button-hover shadow-md"
                        : "ghost-button ghost-button-hover text-foreground hover:bg-primary/20 hover:text-primary"
                    }`}
                  >
                    {p.cta ?? "Get Started →"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Note & Bank Details Accordion */}
        <div
          className={
            isLight
              ? "mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 border-t border-slate-200 pt-4"
              : "mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground border-t border-white/10 pt-4"
          }
        >
          <div className="flex items-center gap-2">
            <Shield className={isLight ? "w-4 h-4 text-emerald-700" : "w-4 h-4 text-emerald-400"} aria-hidden="true" />
            <span>Instant license activation on WhatsApp:</span>
            <a
              href={waMeUrl("Hi, I want to activate a BidWar tournament license.")}
              target="_blank"
              rel="noopener noreferrer"
              className={
                isLight
                  ? "text-slate-900 font-mono font-bold underline decoration-amber-500 underline-offset-2 hover:text-amber-800"
                  : "text-primary font-mono font-bold hover:underline"
              }
            >
              +91 8707488250
            </a>
          </div>

          <button
            type="button"
            aria-expanded={showBankDetails}
            onClick={() => setShowBankDetails((v) => !v)}
            className={
              isLight
                ? "flex min-h-10 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-mono font-medium text-slate-700 hover:bg-white hover:text-slate-900 transition cursor-pointer"
                : "flex items-center gap-1 text-[11px] font-mono text-muted-foreground hover:text-foreground transition"
            }
          >
            <span>Direct Bank Transfer / NEFT / RTGS Details</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showBankDetails ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        </div>

        {/* Collapsible Bank Transfer Details Drawer */}
        {showBankDetails && (
          <div
            className={
              isLight
                ? "mt-3 p-4 rounded-xl border border-slate-300 bg-white text-xs shadow-xs"
                : "mt-3 p-4 rounded-xl border border-white/10 bg-black/50 text-xs animate-in fade-in duration-200"
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <span className={isLight ? "text-[10px] uppercase tracking-wider text-slate-600 block font-mono" : "text-[9px] uppercase tracking-wider text-muted-foreground block font-mono"}>
                  Account Name
                </span>
                <span className={isLight ? "font-bold text-slate-900" : "font-bold text-foreground"}>
                  CWPDETAILERS AND MOTORS
                </span>
              </div>
              <div>
                <span className={isLight ? "text-[10px] uppercase tracking-wider text-slate-600 block font-mono" : "text-[9px] uppercase tracking-wider text-muted-foreground block font-mono"}>
                  Account Number
                </span>
                <span className={isLight ? "font-mono font-bold text-slate-900" : "font-mono font-bold text-foreground"}>
                  42105505194
                </span>
              </div>
              <div>
                <span className={isLight ? "text-[10px] uppercase tracking-wider text-slate-600 block font-mono" : "text-[9px] uppercase tracking-wider text-muted-foreground block font-mono"}>
                  IFSC Code
                </span>
                <span className={isLight ? "font-mono font-bold text-slate-900" : "font-mono font-bold text-foreground"}>
                  SBIN0001773
                </span>
              </div>
              <div>
                <span className={isLight ? "text-[10px] uppercase tracking-wider text-slate-600 block font-mono" : "text-[9px] uppercase tracking-wider text-muted-foreground block font-mono"}>
                  Bank Branch
                </span>
                <span className={isLight ? "font-bold text-slate-900" : "font-bold text-foreground"}>
                  SBI, Bhelupura, Varanasi
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
