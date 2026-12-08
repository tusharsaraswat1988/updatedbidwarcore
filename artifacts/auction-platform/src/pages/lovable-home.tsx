import { Suspense, lazy, useEffect, useState, useRef, type FormEvent, type MouseEvent } from "react";
import { useLocation } from "wouter";
import {
  Play,
  Maximize2,
  Tv,
  Smartphone,
  Laptop,
  CheckCircle2,
  BookOpen,
  Radio,
  MessageSquare,
  FileSpreadsheet,
  Globe,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowUp,
  Gavel,
  Trophy,
  Activity,
  MonitorPlay,
  Phone,
  Mail,
  MapPin,
} from "lucide-react";
import { HomeSchemaMarkup } from "@/components/schema-markup";
import type { PaymentPlan } from "@/components/payment-modal";
import { BrandLogoImage } from "@/components/brand-logo-image";
import { PublicAuthCta } from "@/components/public-auth-cta";
import { ScrollToTopButton, scrollPageToTop, useScrolledPast } from "@/components/scroll-to-top-button";
import { centeredScrollLeft, stickyContentOffsetPx } from "@/lib/home-mobile-chrome";
import { getBrandLogoAlt, getBrandWordmarkSrc, getPublicBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import { usePublicBranding } from "@/lib/initial-data/use-public-branding";
import {
  MORE_NAV_LINKS,
  resolveSectionId,
  SITE_CONTACT,
  SITE_SOCIAL,
  SITE_SOCIAL_PLACEHOLDERS,
  SOLUTION_PLATFORM_LINKS,
  SOLUTION_SPORT_LINKS,
  waMeUrl,
} from "@/lib/public-site-links";
import { VideoModal, type VideoModalProps } from "@/components/home/video-modal";
import { PhotoLightbox, type LightboxItem } from "@/components/home/photo-lightbox";
import { TournamentCalculator } from "@/components/home/tournament-calculator";
import {
  OrganizerVideoReviews,
  type OrganizerReview,
} from "@/components/home/organizer-video-reviews";
import { HeroTournamentShowcase } from "@/components/home/hero-tournament-showcase";
import { OurClientsSection } from "@/components/home/our-clients-section";
import { PricingSection } from "@/components/home/pricing-section";

const PaymentModal = lazy(() =>
  import("@/components/payment-modal").then((m) => ({ default: m.PaymentModal })),
);

const lightHeaderPreset = getBrandSurfacePreset("organizer-dashboard-header");
const landingFooterPreset = getBrandSurfacePreset("landing-footer");
const BRAND_NAME = "BidWar";
const DEMO_WA_MESSAGE =
  "Hi, I want to book a live BidWar demo for my sports tournament. Can you help me set up?";

function scrollToSection(sectionId: string, event?: MouseEvent<HTMLAnchorElement>, surfaceIndex?: number) {
  event?.preventDefault();
  const targetId = resolveSectionId(sectionId);
  const el = document.getElementById(targetId) || document.getElementById(sectionId);
  if (el) {
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const yOffset = -84;
    const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset;
    window.scrollTo({ top: y, behavior: reduce ? "auto" : "smooth" });
  }
  if (surfaceIndex !== undefined) {
    window.dispatchEvent(
      new CustomEvent("bidwar:select-surface", { detail: { index: surfaceIndex } })
    );
  }
}

const brandTextFallback = (className: string) => (
  <span className={className} role="img" aria-label={`${BRAND_NAME} logo`}>
    BidWar<span className="text-amber-600">.in</span>
  </span>
);

function BrandMark({ className }: { className?: string }) {
  const { logos, iconVersion, brandName } = usePublicBranding();
  const adminWordmark = getBrandWordmarkSrc(logos, lightHeaderPreset.logoOrder);
  const src =
    adminWordmark || getPublicBrandLogoSrc(lightHeaderPreset.logoOrder, iconVersion);

  return (
    <BrandLogoImage
      src={src}
      alt={getBrandLogoAlt(brandName || BRAND_NAME)}
      className={className ?? "h-9 w-auto max-w-[156px] object-contain object-left"}
      width={156}
      height={36}
      loading="eager"
      fallback={brandTextFallback("font-display text-xl tracking-tight font-bold text-slate-900")}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Reusable Micro-Components                                          */
/* ------------------------------------------------------------------ */

function StatTile({ value, label, sub }: { value: string; label: string; sub?: string }) {
  return (
    <div className="flex flex-col justify-between gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-xs transition-colors hover:border-slate-300 min-h-[82px]">
      <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-600 leading-tight">
        {label}
      </span>
      <span className="font-display text-lg sm:text-xl font-bold leading-tight text-slate-900">
        {value}
      </span>
      {sub ? (
        <span className="text-xs text-slate-600 leading-tight">
          {sub}
        </span>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page Main Component                                                */
/* ------------------------------------------------------------------ */

export default function LovableHome() {
  const [, navigate] = useLocation();
  const goSignup = () => navigate("/organizer?tab=signup");
  const goBlog = () => navigate("/blog");
  const goAcademy = () => navigate("/how-to-use");
  const goContact = () => navigate("/contact");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const showScrollTop = useScrolledPast();
  const stickyCtaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = stickyCtaRef.current;
    const root = bar?.closest(".lovable-home");
    if (!bar || !(root instanceof HTMLElement)) return;

    const apply = () => {
      const desktop = window.matchMedia("(min-width: 768px)").matches;
      const height = desktop ? 0 : bar.getBoundingClientRect().height;
      root.style.setProperty("--bw-sticky-cta-offset", `${stickyContentOffsetPx(height, desktop)}px`);
    };

    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(bar);
    const query = window.matchMedia("(min-width: 768px)");
    query.addEventListener("change", apply);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", apply);
      root.style.removeProperty("--bw-sticky-cta-offset");
    };
  }, []);

  // Video Modal State
  const [videoModalProps, setVideoModalProps] = useState<VideoModalProps | null>(null);

  // Photo Lightbox State
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxItems, setLightboxItems] = useState<LightboxItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const openLightbox = (items: LightboxItem[], index: number = 0) => {
    setLightboxItems(items);
    setLightboxIndex(index);
    setLightboxOpen(true);
  };

  const handlePlayTournamentVideo = (tour: {
    name: string;
    sportTag: string;
    youtubeId?: string;
  }) => {
    setVideoModalProps({
      isOpen: true,
      onClose: () => setVideoModalProps(null),
      title: `${tour.name} — Event Highlight`,
      subtitle: `Live league highlight from ${tour.name}`,
      tournamentTag: tour.sportTag,
      organizerName: "BidWar Official",
      youtubeId: tour.youtubeId,
      videoUrl: tour.youtubeId
        ? `https://www.youtube.com/watch?v=${tour.youtubeId}`
        : `https://www.youtube.com/@bidwarofficial`,
      comingSoon: !tour.youtubeId,
    });
  };

  const handlePlayReviewVideo = (review: OrganizerReview) => {
    setVideoModalProps({
      isOpen: true,
      onClose: () => setVideoModalProps(null),
      title: `${review.tournament}: Organizer Experience Story`,
      subtitle: `Feedback and auction walkthrough by ${review.name} (${review.role})`,
      organizerName: review.name,
      tournamentTag: review.sport,
      youtubeId: review.youtubeId,
      videoUrl: review.youtubeId
        ? `https://www.youtube.com/watch?v=${review.youtubeId}`
        : `https://www.youtube.com/@bidwarofficial`,
      comingSoon: !review.youtubeId,
    });
  };

  return (
    <>
      <HomeSchemaMarkup />
      <div className="lovable-home bw-home-light has-mobile-sticky-cta min-h-screen min-w-0 max-w-full overflow-x-clip text-foreground bg-stage">
        {/* 1. Simplified Navigation */}
        <Header
          onOpenDrawer={() => setDrawerOpen(true)}
          drawerOpen={drawerOpen}
          goAcademy={goAcademy}
        />
        {drawerOpen && (
          <MobileDrawer
            onClose={() => setDrawerOpen(false)}
            goBlog={goBlog}
            goAcademy={goAcademy}
            goContact={goContact}
          />
        )}

        <main className="min-w-0 max-w-full">
          {/* 2. Clear Organiser-First Hero */}
          <Hero />

          {/* 3. Tournament Evidence and Trust Indicators */}
          <TrustBadges />
          <Ticker />
          <OurClientsSection variant="light" />

          {/* 4. Product Capabilities */}
          <ProductCapabilities />

          {/* 5. Real Product Interface Showcase + Interactive Broadcast Simulator */}
          <ProductShowcase onOpenLightbox={openLightbox} />
          <TournamentCalculator variant="light" onStartTrial={goSignup} />

          {/* 6. How BidWar Works */}
          <HowItWorks />

          {/* 7. Tournament Case Studies */}
          <RealTournaments onOpenLightbox={openLightbox} onPlayVideo={handlePlayTournamentVideo} />

          {/* 8. Verified Organiser Testimonials */}
          <OrganizerVideoReviews variant="light" onPlayVideo={handlePlayReviewVideo} />

          {/* 9. Transparent Pricing */}
          <Pricing goSignup={goSignup} />

          {/* 10. FAQ */}
          <FAQ />

          {/* 11. Contact & Final CTA */}
          <ContactSection onOpen={() => setContactOpen(true)} />
          <FinalCtaBand />

          <Footer />
        </main>

        {/* Video Player Modal */}
        {videoModalProps && (
          <div className="bw-broadcast-dark">
            <VideoModal {...videoModalProps} onClose={() => setVideoModalProps(null)} />
          </div>
        )}

        {/* Photo Lightbox Viewer */}
        <div className="bw-broadcast-dark">
          <PhotoLightbox
            isOpen={lightboxOpen}
            onClose={() => setLightboxOpen(false)}
            items={lightboxItems}
            currentIndex={lightboxIndex}
            onIndexChange={setLightboxIndex}
          />
        </div>

        {/* Sticky Desktop & Mobile CTAs */}
        <a
          href={waMeUrl(DEMO_WA_MESSAGE)}
          target="_blank"
          rel="noopener noreferrer"
          className="gold-button gold-button-hover fixed bottom-6 right-6 z-40 hidden rounded-full px-5 py-3 text-xs font-bold shadow-lg md:inline-flex items-center gap-2"
          aria-label="Book live demo on WhatsApp"
        >
          <span>Book a Live Demo</span>
          <span aria-hidden="true">→</span>
        </a>
        <ScrollToTopButton placement="desktop-left" />
        <div
          ref={stickyCtaRef}
          data-home-sticky-cta=""
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pt-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-md md:hidden pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="flex items-center gap-2">
            <a
              href="/organizer?tab=signup"
              className="gold-button min-h-11 flex-1 inline-flex items-center justify-center rounded-lg px-3 py-2.5 text-xs font-bold"
            >
              Start Free Trial (2 Teams)
            </a>
            {showScrollTop ? (
              <button
                type="button"
                onClick={scrollPageToTop}
                aria-label="Scroll back to top"
                className="bw-scroll-top flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-900 text-amber-400 cursor-pointer"
              >
                <ArrowUp className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {contactOpen && <ContactDrawer onClose={() => setContactOpen(false)} />}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Simplified Header Navigation                                    */
/* ------------------------------------------------------------------ */

function Header({
  onOpenDrawer,
  drawerOpen,
  goAcademy,
}: {
  onOpenDrawer: () => void;
  drawerOpen: boolean;
  goAcademy: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 min-w-0 border-b border-slate-200 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full min-w-0 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <a href="/" className="flex min-w-0 items-center mr-2 xl:mr-6" aria-label={`${BRAND_NAME} Home`}>
          <BrandMark className="h-8 sm:h-9 w-auto max-w-[6.5rem] sm:max-w-[7.5rem] md:max-w-[156px] object-contain object-left" />
        </a>

        <nav aria-label="Primary navigation" className="hidden xl:flex items-center gap-1 2xl:gap-2 text-[13px] font-medium text-slate-700">
          <a
            href="#capabilities"
            onClick={(e) => scrollToSection("capabilities", e)}
            className="px-3 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            Capabilities
          </a>
          <a
            href="#auction-screens"
            onClick={(e) => scrollToSection("auction-screens", e)}
            className="px-3 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            Product Tour
          </a>
          <a
            href="#how-it-works"
            onClick={(e) => scrollToSection("how-it-works", e)}
            className="px-3 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            How It Works
          </a>
          <a
            href="#tournament-galleries"
            onClick={(e) => scrollToSection("tournament-galleries", e)}
            className="px-3 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            Case Studies
          </a>
          <a
            href="#pricing"
            onClick={(e) => scrollToSection("pricing", e)}
            className="px-3 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            Pricing
          </a>
          <a
            href="/bpl"
            className="px-3 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
            title="BidWar Premier League"
          >
            BidWar Premier League
          </a>

          {/* Solutions & Resources Dropdown */}
          <div className="relative group">
            <button
              type="button"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              aria-label="Open more navigation links"
            >
              More <ChevronDown className="w-3.5 h-3.5 text-slate-500 transition-transform group-hover:rotate-180" aria-hidden="true" />
            </button>
            <div className="invisible absolute right-0 top-full z-40 mt-2 w-[620px] rounded-2xl border border-slate-200 bg-white p-5 opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
              <div className="grid grid-cols-3 gap-5">
                <div>
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 font-mono">
                    By Sport
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {SOLUTION_SPORT_LINKS.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 font-mono">
                    Platform
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {SOLUTION_PLATFORM_LINKS.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 font-mono">
                    Resources
                  </div>
                  <div className="space-y-0.5 mt-1">
                    <a
                      href="/how-to-use"
                      onClick={(e) => {
                        e.preventDefault();
                        goAcademy();
                      }}
                      className="block rounded-lg px-2 py-1.5 text-[13px] font-medium text-amber-800 hover:bg-amber-50 transition-colors"
                    >
                      How to Use BidWar Software
                    </a>
                    {MORE_NAV_LINKS.map((link) => (
                      <a
                        key={link.label}
                        href={link.href}
                        onClick={(e) => {
                          if ("sectionId" in link && link.sectionId) {
                            scrollToSection(link.sectionId, e);
                          }
                        }}
                        className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>
              </div>
              <div className="pt-3 mt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 px-1">
                <a
                  href="#simulator"
                  onClick={(e) => scrollToSection("simulator", e)}
                  className="hover:text-slate-900 font-medium transition"
                >
                  Try Live Simulator →
                </a>
                <a href="/contact" className="hover:text-slate-900 font-medium transition">
                  Custom tournament setup? Contact us →
                </a>
              </div>
            </div>
          </div>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-2.5 xl:ml-4">
          <PublicAuthCta variant="homepage" />
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-expanded={drawerOpen}
            className="ghost-button inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg xl:hidden cursor-pointer"
            aria-label="Open navigation menu"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="3" y1="7" x2="21" y2="7" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="17" x2="21" y2="17" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Mobile Drawer Navigation                                           */
/* ------------------------------------------------------------------ */

function MobileDrawer({
  onClose,
  goBlog,
  goAcademy,
  goContact,
}: {
  onClose: () => void;
  goBlog: () => void;
  goAcademy: () => void;
  goContact: () => void;
}) {
  const [solutionsOpen, setSolutionsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Site navigation"
      className="fixed inset-0 z-50 bg-white text-slate-900 xl:hidden flex flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 shrink-0">
        <BrandMark className="h-8 w-auto object-contain" />
        <button
          type="button"
          onClick={onClose}
          className="ghost-button min-h-11 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer"
          aria-label="Close navigation menu"
        >
          Close ✕
        </button>
      </div>
      <nav aria-label="Mobile navigation" className="flex-1 flex flex-col overflow-y-auto p-5 text-base font-medium">
        <div className="mb-4">
          <PublicAuthCta variant="drawer" onBeforeNavigate={onClose} />
        </div>

        {([
          { label: "Capabilities", href: "#capabilities", sectionId: "capabilities" },
          { label: "Product Tour (7 Screens)", href: "#auction-screens", sectionId: "auction-screens" },
          { label: "Live Broadcast Simulator", href: "#simulator", sectionId: "simulator" },
          { label: "How It Works", href: "#how-it-works", sectionId: "how-it-works" },
          { label: "Tournament Case Studies", href: "#tournament-galleries", sectionId: "tournament-galleries" },
          { label: "Organiser Reviews", href: "#reviews", sectionId: "reviews" },
          { label: "Pricing", href: "#pricing", sectionId: "pricing" },
          { label: "FAQ", href: "#faq", sectionId: "faq" },
          { label: "BidWar Premier League", href: "/bpl" },
          { label: "How to Use BidWar Software", href: "/how-to-use", action: goAcademy },
          { label: "Blog", href: "/blog", action: goBlog },
          { label: "Upcoming Auctions", href: "/upcoming-auctions" },
          { label: "Contact Us", href: "/contact", action: goContact },
        ] as const).map((item) => (
          <a
            key={item.label}
            href={item.href}
            onClick={(e) => {
              if ("action" in item && item.action) {
                e.preventDefault();
                item.action();
              } else if ("sectionId" in item && item.sectionId) {
                scrollToSection(item.sectionId, e);
              }
              onClose();
            }}
            className="min-h-11 flex items-center border-b border-slate-100 py-3 text-sm font-semibold text-slate-800 hover:text-amber-800 transition"
          >
            {item.label}
          </a>
        ))}

        <button
          type="button"
          onClick={() => setSolutionsOpen((v) => !v)}
          className="min-h-11 flex w-full items-center justify-between border-b border-slate-100 py-3 text-left text-sm font-semibold text-slate-800 hover:text-amber-800 transition cursor-pointer"
          aria-expanded={solutionsOpen}
        >
          <span>Solutions by Sport</span>
          <span className="text-xs text-slate-500">{solutionsOpen ? "▲" : "▼"}</span>
        </button>
        {solutionsOpen ? (
          <div className="border-b border-slate-100 pb-3 pt-1 text-sm">
            {[...SOLUTION_SPORT_LINKS, ...SOLUTION_PLATFORM_LINKS].map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={onClose}
                className="block py-2 pl-2 text-slate-600 hover:text-slate-900 transition"
              >
                {link.label}
              </a>
            ))}
          </div>
        ) : null}
      </nav>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Organiser-First Hero Section                                    */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section id="top" className="relative overflow-hidden bg-slate-100 border-b border-slate-200">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-80" />

      <div className="relative mx-auto grid min-w-0 max-w-7xl gap-10 px-5 py-10 sm:py-14 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:py-16">
        <div className="flex min-w-0 flex-col justify-center">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
              <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
              Tournament Auction &amp; Live Scoring Platform
            </span>
          </div>

          <h1 className="text-hero font-display text-slate-900">
            Run Your Tournament.{" "}
            <span className="text-amber-700">From Auction Night to the Final Score.</span>
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-700 sm:text-lg">
            Manage player auctions, teams, live cricket and badminton scoring, and broadcast screens from one connected platform.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="/organizer?tab=signup"
              className="gold-button gold-button-hover min-h-11 inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-bold"
            >
              Create a Free Tournament →
            </a>
            <a
              href={waMeUrl(DEMO_WA_MESSAGE)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Book a Live Demo on WhatsApp"
              className="ghost-button ghost-button-hover min-h-11 inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-semibold"
            >
              Book a Live Demo
            </a>
            <a
              href="https://fan.bidwar.in"
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 hover:decoration-amber-500 transition"
            >
              View Live Fan Pages →
            </a>
          </div>

          {/* Transparent Free-Trial Conditions */}
          <div className="mt-5 rounded-xl border border-slate-200 bg-white/90 px-4 py-3 text-xs text-slate-700 shadow-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                Free Trial for up to 2 teams (no card required)
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                Virtual points purses (no cash transactions)
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                Works in any phone browser (zero app install)
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile value="Auctions" label="Player draft" sub="Virtual points purse" />
            <StatTile value="Cricket" label="Live scoring" sub="Including box cricket" />
            <StatTile value="Badminton" label="Live scoring" sub="Courts &amp; standings" />
            <StatTile value="Broadcast" label="Stage &amp; OBS" sub="LED &amp; sponsor screens" />
          </div>
        </div>

        {/* Genuine Tournament Photography Showcase */}
        <div className="relative flex items-center justify-center">
          <HeroTournamentShowcase variant="light" />
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Trust Badges Strip & Tournament Highlights Ticker               */
/* ------------------------------------------------------------------ */

function TrustBadges() {
  const badges = [
    "Multi-Sport Engine",
    "1080p60 LED Ready",
    "OBS Livestream Overlay",
    "Mobile Browser Bidding",
    "Cloud-Hosted Rooms",
    "Zero App Install",
    "Virtual Points Purse",
  ];
  return (
    <section aria-label="Platform capabilities summary" className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-6 gap-y-2 px-5 py-3.5">
        {badges.map((b) => (
          <span
            key={b}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            {b}
          </span>
        ))}
      </div>
    </section>
  );
}

function Ticker() {
  const items = [
    "VNBL 3.0 · 78 Players Auctioned Across 6 Franchises at Hotel Bliss, Banaras",
    "Alumni Premier League 2026 · 65 Alumni Players Allotted at Benaras Club, Varanasi",
    "BidWar Premier League 2026 · 8 Teams & 96 Players at Pitch and Paddle, Sigra",
    "Awadh Corporate Cricket League S2 · 350 Players & 15 Corporate Teams in Lucknow",
    "1080p60 LED Stage Wall + OBS Livestream Lower-Third Overlays",
  ];
  const track = [...items, ...items];
  return (
    <div className="max-w-full border-b border-slate-200 bg-slate-50 py-2.5 overflow-hidden">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 overflow-hidden">
        <div className="shrink-0 flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-900">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-700" aria-hidden="true" />
          <span>Verified Events</span>
        </div>
        <div className="flex max-w-full overflow-hidden">
          <div className="ticker-track flex shrink-0 gap-8 whitespace-nowrap pr-8 font-mono text-xs text-slate-700">
            {track.map((t, i) => (
              <span key={i} className="flex items-center gap-2.5">
                <span className="text-amber-700 font-sans" aria-hidden="true">◆</span>
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Product Capabilities                                            */
/* ------------------------------------------------------------------ */

const PRODUCT_CAPABILITIES = [
  {
    title: "Player Auctions",
    badge: "Auction Module",
    icon: Gavel,
    body: "Run IPL-style live player drafts with virtual points purses, categories, retentions, RTM, and instant operator undo. Team owners bid from any phone.",
    cta: "Explore Auction Screens →",
    href: "#auction-screens",
    sectionId: "auction-screens",
    surfaceIndex: 0,
  },
  {
    title: "Cricket & Box Cricket Scoring",
    badge: "Sports Scoring",
    icon: Activity,
    body: "Ball-by-ball live scoring with box-cricket rule profiles, automatic points tables, Net Run Rate calculations, and synced venue scoreboards.",
    cta: "View Cricket Solutions →",
    href: "/cricket-auction-software",
  },
  {
    title: "Badminton Scoring",
    badge: "Sports Scoring",
    icon: Trophy,
    body: "Court-by-court live match scoring, bracket progression, standings, and real-time match overlays for club and corporate badminton leagues.",
    cta: "Explore Badminton Scoring →",
    href: "/badminton-scoring-software",
  },
  {
    title: "Sponsor & Broadcast Screens",
    badge: "LED & Livestream",
    icon: MonitorPlay,
    body: "Showcase league and team sponsors across the 1080p60 venue LED wall, OBS livestream lower-thirds, and public match scoreboard rails.",
    cta: "Preview LED Screen →",
    href: "#auction-screens",
    sectionId: "auction-screens",
    surfaceIndex: 2,
  },
] as const;

function ProductCapabilities() {
  return (
    <section id="capabilities" className="mx-auto min-w-0 max-w-7xl px-5 py-16 scroll-mt-20">
      <span id="offerings" className="sr-only" aria-hidden="true" />
      <span id="solutions" className="sr-only" aria-hidden="true" />
      <span id="sports" className="sr-only" aria-hidden="true" />

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-amber-900 font-semibold font-mono">
            Product Capabilities
          </div>
          <h2 className="text-display-lg mt-3 text-slate-900">
            Independent Modules Built to Work Together.
          </h2>
        </div>
        <p className="max-w-md text-sm text-slate-600 leading-relaxed">
          Run auctions alone, run live sports scoring alone, or connect both with sponsor-ready broadcast screens inside one organiser workspace.
        </p>
      </div>

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PRODUCT_CAPABILITIES.map((item) => {
          const Icon = item.icon;
          return (
            <a
              key={item.title}
              href={item.href}
              onClick={(event) => {
                if ("sectionId" in item && item.sectionId) {
                  scrollToSection(
                    item.sectionId,
                    event,
                    "surfaceIndex" in item ? item.surfaceIndex : undefined,
                  );
                }
              }}
              className="group flex min-h-11 min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-500/70 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-400">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-700">
                    {item.badge}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-amber-800 transition-colors">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.body}</p>
              </div>
              <span className="mt-4 inline-flex items-center text-xs font-bold text-slate-900 group-hover:text-amber-800">
                {item.cta}
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Real Product Interface Showcase (7 Connected Surfaces)          */
/* ------------------------------------------------------------------ */

function ProductShowcase({
  onOpenLightbox,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
}) {
  const [activeTab, setActiveTab] = useState<number>(0);

  const surfaces = [
    {
      id: "operator",
      title: "Auction Control",
      tag: "CONTROL ROOM",
      icon: Laptop,
      desc: "Total auctioneer command: 1-click bid increments, countdown timer buzzer, category pool selector, RTM, retentions, and instant emergency undo.",
      img: "/assets/evidence/auction-control-live-operator.webp",
      alt: "BidWar Auction Control console interface showing player queue, timer, quick bid increments and team purses",
      features: [
        "1-Click Quick Bid Increments (10k, 25k, 50k, 1L pts)",
        "30s/45s/60s Countdown Timer with Buzzer Audio",
        "Category Pool Filtering (Marquee, Batsmen, Bowlers, All-Rounders)",
        "Instant 1-Click Undo Button for misclicks or disputed bids",
      ],
    },
    {
      id: "owner",
      title: "Team Bidding Screen (Web App)",
      tag: "WEB APP",
      icon: Smartphone,
      desc: "Team owners place real-time bids directly from their mobile phones without app installation. Built-in purse guard prevents overspending and enforces squad quotas.",
      img: "/assets/evidence/team-bidding-screen.webp",
      alt: "BidWar Team Bidding Screen Web App on smartphone",
      features: [
        "Zero App Store Install — Opens instantly via secure tournament link & PIN",
        "Intelligent Purse Guard prevents bidding higher than available budget",
        "Live Squad Quota tracker with category slots remaining",
        "Tactile Bid Confirmation with real-time leading bidder feedback",
      ],
    },
    {
      id: "led",
      title: "Live LED Screen",
      tag: "STAGE DISPLAY",
      icon: Tv,
      desc: "Broadcast-grade graphics designed for giant venue LED walls and stage projectors. High-visibility player cards, dynamic purse bars, and sponsor branding.",
      img: "/assets/evidence/live-led-screen.webp",
      alt: "BidWar Live LED Stage Screen interface showing tournament status, real-time player card, live bid amount, team purse limits, and sponsor branding",
      features: [
        "Crisp 1080p60 full-screen graphics optimized for giant stage screens",
        "Animated SOLD / UNSOLD reveal stamps",
        "Simultaneous Live Team Purse & squad balance display",
        "Rotating Sponsor Banners & tournament logo hoardings",
      ],
    },
    {
      id: "obs",
      title: "OBS Overlay (For Live Streaming)",
      tag: "LIVESTREAM",
      icon: Radio,
      desc: "Direct browser-source link for OBS Studio, vMix, and Streamlabs. Stream your live auction to YouTube, Facebook Live, or TV broadcast with professional lower-thirds.",
      img: "/assets/evidence/obs-live-overlay.webp",
      alt: "BidWar OBS Livestream broadcast overlay graphics running for live streaming",
      features: [
        "1-Click OBS Browser Source link with transparent alpha channel",
        "Real-time Lower-Third Chyron with current lot, bid ticker & leading team",
        "Animated Bid Alerts & Hammer Drops rendered seamlessly on stream",
        "Direct streaming support for YouTube Live, Facebook, Twitch & Local TV",
      ],
    },
    {
      id: "live-view",
      title: "Live Auction View",
      tag: "REMOTE SPECTATOR",
      isPortrait: true,
      icon: Globe,
      desc: "Real-time spectator portal for team members, players, fans, and remote stakeholders who want to follow the auction live from any location.",
      img: "/assets/evidence/live-auction-view.webp",
      alt: "BidWar Live Auction Remote Spectator View showing live player card, real-time bid, team purse balances, and cheer button",
      features: [
        "Live spectator room accessible from anywhere on any phone or PC",
        "Live Lot Tracking showing current player on hammer and live bids",
        "Real-time squad allotment updates & remaining team purse display",
        "Shareable link for WhatsApp groups, remote sponsors & players at home",
      ],
    },
    {
      id: "alerts",
      title: "Communications",
      tag: "INSTANT ALERTS",
      isPortrait: true,
      icon: MessageSquare,
      desc: "Automated WhatsApp, SMS, and email notifications dispatched to players, franchise owners, and captains as soon as allotments happen.",
      img: "/assets/evidence/automated-communications-sms.webp",
      alt: "BidWar instant player allotment SMS alert with congratulations message and winning team details",
      features: [
        "Instant WhatsApp & SMS sent to sold players with winning team & points",
        "Official Team Owner Confirmation Emails with allotment slips",
        "Unsold Player Alerts with invite to accelerated Round 2",
        "Automated Squad WhatsApp group invites & roster announcements",
      ],
    },
    {
      id: "reports",
      title: "Reports & Exports",
      tag: "POST-AUCTION",
      icon: FileSpreadsheet,
      desc: "Comprehensive post-auction reporting and data export. Generate clean rosters, category expenditure breakdowns, and captain sheets in seconds.",
      img: "/assets/evidence/reports-catalogue-dashboard.webp",
      alt: "BidWar Report Catalogue dashboard showing Top 5 Sold Players poster showcase, PDF, Excel, and CSV export options",
      features: [
        "1-Click Excel / CSV Full Squad Export ready before the crowd leaves",
        "Purse Spend Analysis & category allocation breakdowns per franchise",
        "Printable High-Res PDF Player Allotment Cards for team managers",
        "Complete Audit Log of every bid transaction and timestamp",
      ],
    },
  ];

  const current = surfaces[activeTab] || surfaces[0];
  const tabsScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleSelect = (e: Event) => {
      const custom = e as CustomEvent<{ index?: number }>;
      if (typeof custom.detail?.index === "number" && custom.detail.index >= 0 && custom.detail.index < surfaces.length) {
        setActiveTab(custom.detail.index);
      }
    };
    window.addEventListener("bidwar:select-surface", handleSelect);
    return () => window.removeEventListener("bidwar:select-surface", handleSelect);
  }, [surfaces.length]);

  useEffect(() => {
    const container = tabsScrollRef.current;
    const tab = container?.querySelector<HTMLElement>(`[data-surface-index="${activeTab}"]`);
    if (!container || !tab) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tabLeft =
      tab.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
    container.scrollTo({
      left: centeredScrollLeft(container.clientWidth, tabLeft, tab.offsetWidth),
      behavior: reduce ? "auto" : "smooth",
    });
  }, [activeTab]);

  const scrollTabs = (direction: "left" | "right") => {
    if (tabsScrollRef.current) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const scrollAmount = Math.max(180, tabsScrollRef.current.clientWidth * 0.7);
      tabsScrollRef.current.scrollBy({
        left: direction === "left" ? -scrollAmount : scrollAmount,
        behavior: reduce ? "auto" : "smooth",
      });
    }
  };

  const handleInspect = () => {
    onOpenLightbox(
      surfaces.map((s) => ({
        src: s.img,
        title: s.title,
        description: s.desc,
        tag: s.tag,
        alt: s.alt,
        isPortrait: s.isPortrait,
      })),
      activeTab
    );
  };

  return (
    <section id="auction-screens" data-alias="surfaces" className="mx-auto max-w-7xl px-5 py-14 scroll-mt-24">
      <span id="experience-bidding" className="sr-only" aria-hidden="true" />
      <span id="surfaces" className="sr-only" aria-hidden="true" />
      <span id="features" className="sr-only" aria-hidden="true" />

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-amber-900 font-semibold font-mono">
            Real Product Interface Showcase
          </div>
          <h2 className="text-display-lg mt-3 max-w-2xl text-slate-900">
            One Live Room. 7 Connected Product Screens.
          </h2>
        </div>
        <p className="max-w-md text-sm text-slate-600 leading-relaxed">
          Every screen below is captured directly from BidWar&rsquo;s live platform — operator console, mobile owner bidding, stage LED, OBS overlay, remote viewer, alerts, and reports.
        </p>
      </div>

      {/* Scrollable Screen Tabs */}
      <div className="relative mb-5 flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={() => scrollTabs("left")}
          aria-label="Scroll product screens left"
          className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 transition shadow-xs sm:flex cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <div
          ref={tabsScrollRef}
          role="tablist"
          aria-label="Connected auction screens"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            const next = event.key === "ArrowRight"
              ? Math.min(surfaces.length - 1, activeTab + 1)
              : Math.max(0, activeTab - 1);
            setActiveTab(next);
          }}
          className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain pb-2 snap-x snap-mandatory"
        >
          <div className="flex w-max gap-2.5">
            {surfaces.map((s, idx) => {
              const Icon = s.icon;
              const selected = activeTab === idx;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  data-surface-tab=""
                  data-surface-index={idx}
                  aria-selected={selected}
                  onClick={() => setActiveTab(idx)}
                  className={`flex min-h-11 max-w-[15rem] items-center gap-2.5 px-4 py-2.5 rounded-xl border text-left transition shrink-0 snap-start cursor-pointer ${
                    selected
                      ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      selected ? "bg-amber-400 text-slate-950" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 whitespace-normal">
                    <div className={`text-xs font-bold leading-snug ${selected ? "text-white" : "text-slate-900"}`}>
                      {s.title}
                    </div>
                    <div className={`font-mono text-[9px] uppercase tracking-wider ${selected ? "text-amber-300" : "text-slate-500"}`}>
                      {s.tag}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => scrollTabs("right")}
          aria-label="Scroll product screens right"
          className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 transition shadow-xs sm:flex cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* White Product Display Card */}
      <div className="panel-rail relative min-w-0 overflow-hidden p-5 sm:p-7 lg:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-amber-900 font-bold">
              {current.tag}
            </span>
            <span className="font-mono text-xs text-slate-500">
              Screen 0{activeTab + 1} of 0{surfaces.length}
            </span>
          </div>
          <h3 className="w-full font-display text-2xl font-bold text-slate-900 lg:text-3xl">
            {current.title}
          </h3>
        </div>

        <div className="grid min-w-0 gap-7 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          {/* Device Frame Preview */}
          {current.isPortrait ? (
            <div className="relative group flex items-center justify-center p-5 sm:p-6 rounded-2xl border border-slate-200 bg-slate-900 shadow-inner min-h-[380px] sm:min-h-[440px] overflow-hidden">
              <div className="relative w-[210px] sm:w-[235px] aspect-[9/18.5] rounded-[36px] border-[3px] border-slate-700 bg-black shadow-2xl overflow-hidden flex flex-col z-10">
                <div className="absolute top-2.5 inset-x-0 z-20 flex justify-center pointer-events-none">
                  <div className="h-3.5 w-20 bg-black rounded-full border border-white/10 flex items-center justify-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-neutral-900 border border-neutral-700" />
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-900/60" />
                  </div>
                </div>

                <div className="relative flex-1 overflow-hidden bg-neutral-950">
                  <picture>
                    <source type="image/webp" srcSet={current.img.endsWith(".webp") ? current.img : current.img.replace(/\.(png|jpg)$/, ".webp")} />
                    <img
                      src={current.img}
                      alt={current.alt}
                      width={235}
                      height={482}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain object-top"
                    />
                  </picture>
                </div>

                <div className="absolute bottom-1.5 inset-x-0 z-20 flex justify-center pointer-events-none">
                  <div className="h-1 w-20 bg-white/40 rounded-full" />
                </div>
              </div>

              <button
                type="button"
                onClick={handleInspect}
                aria-label={`Open fullscreen view of ${current.title}`}
                className="absolute right-3 bottom-3 flex min-h-11 items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 font-mono text-xs font-bold text-slate-900 border border-slate-300 shadow-md hover:bg-amber-50 transition z-20 cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> Fullscreen View
              </button>
            </div>
          ) : (
            <div className="relative group overflow-hidden rounded-2xl border border-slate-300 bg-slate-950 shadow-lg aspect-video flex flex-col">
              <div className="flex items-center justify-between border-b border-white/10 bg-slate-900 px-3.5 py-2 shrink-0">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                </div>
                <span className="font-mono text-[11px] tracking-wider text-slate-300 uppercase truncate px-2 font-medium">
                  {current.title} — Product Capture
                </span>
                <div className="w-8" />
              </div>

              <div className="relative flex-1 overflow-hidden bg-black">
                <picture>
                  <source type="image/webp" srcSet={current.img.endsWith(".webp") ? current.img : current.img.replace(/\.(png|jpg)$/, ".webp")} />
                  <img
                    src={current.img}
                    alt={current.alt}
                    width={1280}
                    height={720}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain object-center"
                  />
                </picture>

                <button
                  type="button"
                  onClick={handleInspect}
                  aria-label={`Open fullscreen view of ${current.title}`}
                  className="absolute right-3 bottom-3 flex min-h-11 items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 font-mono text-xs font-bold text-slate-900 border border-slate-300 shadow-md hover:bg-amber-50 transition cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> Fullscreen View
                </button>
              </div>
            </div>
          )}

          {/* Details & Features List */}
          <div className="min-w-0">
            <p className="text-sm sm:text-base leading-relaxed text-slate-700">
              {current.desc}
            </p>

            <div className="mt-5 space-y-3">
              {current.features.map((f, i) => (
                <div key={i} className="flex items-start gap-2.5 text-sm text-slate-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-1" aria-hidden="true" />
                  <span>{f}</span>
                </div>
              ))}
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="/organizer?tab=signup"
                className="gold-button gold-button-hover min-h-11 inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                Try This Screen in Free Trial →
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 6. How BidWar Works (4-Step Organiser Workflow)                    */
/* ------------------------------------------------------------------ */

function HowItWorks() {
  const [, navigate] = useLocation();

  const steps = [
    {
      step: "STEP 01",
      tag: "Setup · ~5 mins",
      title: "Create Tournament, Teams & Points Purse",
      desc: "Set your franchise count, virtual points purse, squad size rules, player categories, and shareable QR player registration link.",
      href: "/how-to-use/how-to-run-your-first-auction",
      cta: "Read Step 1 Guide →",
    },
    {
      step: "STEP 02",
      tag: "Onboarding",
      title: "Approve Players & Share Owner Links",
      desc: "Import rosters or verify QR sign-ups, then send each team owner a browser link and PIN — no Play Store or App Store download needed.",
      href: "/how-to-use",
      cta: "Open Setup Checklist →",
    },
    {
      step: "STEP 03",
      tag: "Auction Night",
      title: "Run Live Bids on LED, Phones & OBS",
      desc: "Operate the live auction console with quick increments, countdown timers, instant undo, 1080p60 venue LED walls, and OBS overlays.",
      href: "/how-to-use",
      cta: "See Operator Guide →",
    },
    {
      step: "STEP 04",
      tag: "Match Day & Reports",
      title: "Score Matches & Export Official Squads",
      desc: "Download Excel/PDF squad lists immediately after the hammer drops, then run live cricket or badminton scoring with automatic standings.",
      href: "/how-to-use",
      cta: "Explore Scoring & Reports →",
    },
  ];

  return (
    <section id="how-it-works" className="mx-auto max-w-7xl px-5 py-14 scroll-mt-24">
      <span id="academy" className="sr-only" aria-hidden="true" />
      <span id="how-to-use" className="sr-only" aria-hidden="true" />

      <div className="rounded-2xl border border-slate-200 bg-white p-6 md:p-10 shadow-sm">
        <div className="grid gap-8 lg:grid-cols-[1.05fr_1.95fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-amber-900 font-semibold font-mono">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> How to Use BidWar Software
            </div>
            <h2 className="text-display-lg mt-3 text-slate-900">
              How to Use BidWar Software — From Setup to Final Score.
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Designed for first-time tournament committees and experienced league producers. Set purses, test with 2 free teams, connect your stage LED, and manage match-day scoring without spreadsheets.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate("/how-to-use")}
                className="gold-button gold-button-hover min-h-11 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold cursor-pointer"
              >
                <span>Open Full Software Guide</span>
                <span aria-hidden="true">→</span>
              </button>
              <a
                href="#simulator"
                onClick={(e) => scrollToSection("simulator", e)}
                className="ghost-button ghost-button-hover min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Try Live Simulator</span>
              </a>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            {steps.map((item) => (
              <div
                key={item.step}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4.5 transition hover:bg-white hover:border-amber-500/60 hover:shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="font-mono text-[11px] uppercase tracking-widest text-amber-800 font-bold">
                      {item.step}
                    </span>
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {item.tag}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {item.desc}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-200 pt-2.5">
                  <button
                    type="button"
                    onClick={() => navigate(item.href)}
                    className="inline-flex min-h-10 items-center gap-1 text-xs font-bold text-slate-900 hover:text-amber-800 hover:underline cursor-pointer"
                  >
                    {item.cta}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Tournament Case Studies                                         */
/* ------------------------------------------------------------------ */

type Tournament = {
  id: string;
  tabLabel: string;
  name: string;
  seasonTag: string;
  sportTag: string;
  location: string;
  blurb: string;
  stats: Array<{ v: string; l: string; sub?: string }>;
  image: string;
  reelLabel: string;
  youtubeId?: string;
};

function RealTournaments({
  onOpenLightbox,
  onPlayVideo,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  onPlayVideo: (tour: Tournament) => void;
}) {
  const tournaments: Tournament[] = [
    {
      id: "vnbl3-2026",
      tabLabel: "VNBL 3.0",
      name: "VNBL 3.0 (Vyapari Network Badminton League 2026)",
      seasonTag: "VERIFIED · 2026 LIVE LEAGUE",
      sportTag: "Badminton Auction",
      location: "Hotel Bliss, Banaras",
      blurb:
        "Vyapari Network Badminton League 3.0 conducted live at Hotel Bliss, Banaras. 78 players auctioned across 6 franchise teams with real-time stage LED projection, mobile purse guard, and instant squad exports.",
      stats: [
        { v: "6", l: "Teams", sub: "Franchises" },
        { v: "78", l: "Players", sub: "Auctioned" },
        { v: "100%", l: "Purse Accuracy", sub: "Zero Overspend" },
        { v: "0", l: "Disputed Bids", sub: "Stage LED Sync" },
      ],
      image: "/assets/evidence/vnbl-chhavi-gera-bidding.webp",
      reelLabel: "VNBL 3.0 · Stage Highlight",
      youtubeId: "491ZSvhuxVg",
    },
    {
      id: "apl2026",
      tabLabel: "Alumni Premier League",
      name: "Alumni Premier League 2026",
      seasonTag: "VERIFIED · ALUMNI TOURNAMENT",
      sportTag: "Cricket Auction",
      location: "Benaras Club, Varanasi",
      blurb:
        "St. John's Marhauli Alumni Association (SJMAA) Alumni Premier League 2026 hosted live at Benaras Club. 5 franchise teams auctioned 65 alumni players with instant squad exports and big-screen auctioneer console.",
      stats: [
        { v: "5", l: "Teams", sub: "Franchises" },
        { v: "65", l: "Players", sub: "Auctioned" },
        { v: "100%", l: "Purse Accuracy", sub: "Zero Errors" },
        { v: "0", l: "Disputed Bids", sub: "Console Sync" },
      ],
      image: "/assets/evidence/real-auction-laptop-vncl.webp",
      reelLabel: "APL 2026 · Benaras Club Photo",
    },
    {
      id: "bpl2026",
      tabLabel: "BidWar Premier League",
      name: "BidWar Premier League 2026",
      seasonTag: "VERIFIED · 2026 TOURNAMENT",
      sportTag: "Box Cricket Scoring",
      location: "Pitch and Paddle, Sigra",
      blurb:
        "Official BidWar Premier League conducted at Pitch and Paddle, Sigra. Ball-by-ball box cricket live scoring, real-time LED screen match overlays, automated points table with NRR, and player performance analytics.",
      stats: [
        { v: "8", l: "Teams", sub: "Franchises" },
        { v: "96", l: "Players", sub: "Squad Pool" },
        { v: "Live", l: "Stage Overlay", sub: "LED Screen Sync" },
        { v: "Ball-by-Ball", l: "Scoring", sub: "NRR & Standings" },
      ],
      image: "/assets/evidence/bpl-2026-poster.webp",
      reelLabel: "BPL 2026 · Box Cricket Highlight",
      youtubeId: "nJOcC2Ed-Rs",
    },
  ];

  const [idx, setIdx] = useState(0);
  const tournamentTabsRef = useRef<HTMLDivElement>(null);
  const t = tournaments[idx];

  useEffect(() => {
    const container = tournamentTabsRef.current;
    const tab = container?.querySelector<HTMLElement>(`[data-tournament-index="${idx}"]`);
    if (!container || !tab) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tabLeft =
      tab.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
    container.scrollTo({
      left: centeredScrollLeft(container.clientWidth, tabLeft, tab.offsetWidth),
      behavior: reduce ? "auto" : "smooth",
    });
  }, [idx]);

  const handleInspectPhoto = () => {
    onOpenLightbox(
      tournaments.map((tour) => ({
        src: tour.image,
        title: tour.name,
        description: tour.blurb,
        tag: tour.sportTag,
        location: tour.location,
      })),
      idx
    );
  };

  return (
    <section id="tournament-galleries" data-alias="tournaments" className="mx-auto max-w-7xl px-5 py-14 scroll-mt-28">
      <div className="mb-8">
        <div className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-amber-900 font-semibold font-mono">
          Tournament Case Studies
        </div>
        <h2 className="text-display-lg mt-3 max-w-2xl text-slate-900">
          Real Tournaments Run End-to-End on BidWar.
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 leading-relaxed">
          Verified leagues operated on venue LED walls, team-owner phones, and live scoring tables across cricket and badminton.
        </p>
      </div>

      <div className="panel-rail relative min-w-0 overflow-hidden p-5 sm:p-7 md:p-8">
        <div className="relative mb-6 min-w-0">
          <div
            ref={tournamentTabsRef}
            role="tablist"
            aria-label="Tournament case studies"
            className="flex gap-2.5 overflow-x-auto overscroll-x-contain pb-1"
          >
            {tournaments.map((tour, i) => (
              <button
                key={tour.id}
                type="button"
                role="tab"
                data-tournament-index={i}
                aria-selected={i === idx}
                onClick={() => setIdx(i)}
                className={`min-h-11 shrink-0 cursor-pointer snap-start whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold transition ${
                  i === idx
                    ? "bg-slate-900 text-white shadow-sm"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {tour.tabLabel || tour.name}
              </button>
            ))}
          </div>
        </div>

        <div className="relative grid min-w-0 gap-7 lg:grid-cols-[1.15fr_1fr] lg:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="max-w-full break-words rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[10px] font-bold tracking-[0.12em] text-emerald-800">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-600 mr-1.5 align-middle" aria-hidden="true" />
                {t.seasonTag}
              </span>
              <span className="max-w-full break-words rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-slate-700 font-mono font-semibold">
                {t.sportTag}
              </span>
              <span className="max-w-full break-words rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-slate-700 font-mono font-semibold">
                {t.location}
              </span>
            </div>
            <h3 className="text-display-md mt-4 max-w-full break-words font-display font-bold text-slate-900">
              {t.name}
            </h3>
            <p className="mt-3 max-w-lg text-sm text-slate-600 leading-relaxed">{t.blurb}</p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {t.stats.map((s) => (
                <div key={s.l} className="scoreboard-tile flex flex-col justify-between gap-1 px-3.5 py-3 min-h-[82px]">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600 leading-tight">
                    {s.l}
                  </span>
                  <span className="font-display text-lg sm:text-xl font-bold leading-tight text-slate-900 tabular-nums">
                    {s.v}
                  </span>
                  {s.sub ? (
                    <span className="text-[11px] text-slate-600 leading-tight">{s.sub}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* Photo & Video Reel Frame */}
          <div className="relative overflow-hidden p-2.5 rounded-2xl border border-slate-200 bg-slate-900 shadow-lg">
            <div className="group relative aspect-video overflow-hidden rounded-xl bg-black">
              <picture>
                <source type="image/webp" srcSet={t.image.replace(/\.(png|jpg)(\?.*)?$/, ".webp")} />
                <img
                  src={t.image}
                  alt={`Live event photo: ${t.name} - ${t.sportTag}`}
                  width={640}
                  height={360}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              </picture>
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

              <div className="absolute inset-0 flex items-center justify-center">
                {t.youtubeId ? (
                  <button
                    type="button"
                    onClick={() => onPlayVideo(t)}
                    className="gold-button gold-button-hover flex h-12 w-12 items-center justify-center rounded-full text-lg shadow-lg cursor-pointer"
                    aria-label={`Play highlight video for ${t.name}`}
                  >
                    <Play className="h-5 w-5 fill-current ml-0.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleInspectPhoto}
                    className="gold-button gold-button-hover flex h-12 w-12 items-center justify-center rounded-full text-lg shadow-lg cursor-pointer"
                    aria-label={`Zoom event photo for ${t.name}`}
                  >
                    <Maximize2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.12em] text-white font-mono">
                <span className="min-w-0 break-words font-semibold">{t.reelLabel}</span>
                <button
                  type="button"
                  onClick={handleInspectPhoto}
                  className="inline-flex min-h-10 items-center gap-1 rounded-md bg-black/65 px-2.5 py-1 text-amber-300 hover:text-amber-200 hover:bg-black/80 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> Zoom Photo
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 9. Transparent Pricing Section                                     */
/* ------------------------------------------------------------------ */

function Pricing({ goSignup }: { goSignup: () => void }) {
  const [payingPlan, setPayingPlan] = useState<PaymentPlan | null>(null);

  return (
    <>
      <PricingSection
        variant="light"
        onSelectPlan={(plan) => {
          if (!plan.discountedPrice) {
            goSignup();
            return;
          }
          setPayingPlan(plan);
        }}
      />

      {payingPlan ? (
        <div className="bw-broadcast-dark">
          <Suspense fallback={null}>
            <PaymentModal plan={payingPlan} onClose={() => setPayingPlan(null)} />
          </Suspense>
        </div>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 10. Crisp FAQ Section                                              */
/* ------------------------------------------------------------------ */

function FAQ() {
  const qas = [
    {
      q: "What is sports auction software?",
      a: "It is the technology that runs an IPL-style live player auction — team owners bid virtual points in real time for players from a pool, with categories, points purses, retentions and RTM. BidWar packages the operator console, team-owner mobile panel, and 1080p60 LED display into one live-synced platform.",
    },
    {
      q: "Are players sold for money on BidWar?",
      a: "No. On BidWar, players are allotted against a virtual points purse only. The software does not process player purchase payments or cash transfers between teams, owners, or organizers. Any registration fees or internal settlements outside BidWar are arranged independently by the organizer.",
    },
    {
      q: "Do team owners need to install an app from App Store or Play Store?",
      a: "No. Team owners simply open a direct web link on any phone browser (Safari, Chrome) and log in. It works across Android, iOS, tablets, and laptops with zero downloads.",
    },
    {
      q: "How does the big-screen LED display work at the venue?",
      a: "The operator opens the LED Display URL on any laptop connected to the venue LED wall or HDMI projector. It outputs crisp 1080p60 broadcast graphics with lower-thirds, SOLD/UNSOLD stamps, live purse counters, and rotating sponsor banners.",
    },
    {
      q: "How much does a BidWar tournament license cost?",
      a: "BidWar uses one-time per-tournament software licensing with zero recurring charges. Free Trial is available for up to 2 teams. Paid Auction License tiers (with current 25% discount): Starter ₹3,750 (4 teams), Pro ₹4,500 (8 teams), Advanced ₹6,000 (12 teams), Elite ₹6,750 (16 teams), Premium ₹8,250 (22 teams), Champion ₹9,000 (30 teams).",
    },
    {
      q: "What if the operator makes a mistake during live bidding?",
      a: "The operator console has an instant 'Undo Last Action' button and 'Re-Auction' control that immediately resets the player lot and restores the previous team purses on all screens simultaneously.",
    },
  ];

  return (
    <section id="faq" className="mx-auto max-w-7xl px-5 py-14 scroll-mt-24">
      <div className="mb-8">
        <div className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-amber-900 font-semibold font-mono">
          FAQ
        </div>
        <h2 className="text-display-lg mt-3 text-slate-900">Frequently Asked Questions</h2>
      </div>
      <div className="grid gap-3.5 md:grid-cols-2">
        {qas.map((f) => (
          <details
            key={f.q}
            className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs open:border-amber-400 open:shadow-sm [&_summary::-webkit-details-marker]:hidden"
          >
            <summary className="flex min-h-10 cursor-pointer items-start justify-between gap-4 list-none">
              <h3 className="text-base font-bold leading-snug text-slate-900">{f.q}</h3>
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-50 font-mono text-sm font-bold text-slate-700 transition group-open:rotate-45 group-open:bg-slate-900 group-open:text-white group-open:border-slate-900"
              >
                +
              </span>
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 11. Contact Section, Final CTA Band & Navy Footer                  */
/* ------------------------------------------------------------------ */

function ContactSection({ onOpen }: { onOpen: () => void }) {
  return (
    <section id="contact" className="mx-auto max-w-7xl px-5 py-14 scroll-mt-24">
      <div className="panel-rail relative overflow-hidden p-6 sm:p-8 md:p-12">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <div className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] uppercase tracking-[0.16em] text-amber-900 font-semibold font-mono">
              Book Your Auction or Demo
            </div>
            <h2 className="text-display-lg mt-3 text-slate-900">Talk to a Tournament Specialist.</h2>
            <p className="mt-4 max-w-md text-sm sm:text-base text-slate-600 leading-relaxed">
              Share your tournament details — we will walk you through the platform, help configure your free 2-team trial, and get your auction or scoring room ready.
            </p>
            <div className="mt-8 space-y-4 text-sm">
              <a
                href={waMeUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 text-slate-700 hover:text-slate-900 transition"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 border border-slate-200 text-slate-800">
                  <Phone className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">Call / WhatsApp</span>
                  <span className="font-semibold text-slate-900">{SITE_CONTACT.phoneDisplay}</span>
                </span>
              </a>
              <a
                href={`mailto:${SITE_CONTACT.email}`}
                className="flex items-center gap-3 text-slate-700 hover:text-slate-900 transition"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 border border-slate-200 text-slate-800">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">Email</span>
                  <span className="font-semibold text-slate-900">{SITE_CONTACT.email}</span>
                </span>
              </a>
              <div className="flex items-center gap-3 text-slate-700">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 border border-slate-200 text-slate-800">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">HQ Address</span>
                  <span className="font-medium text-slate-800">{SITE_CONTACT.addressLine}</span>
                </span>
              </div>
            </div>
          </div>
          <ContactForm />
        </div>
      </div>
      <div className="mt-5 text-center">
        <button
          type="button"
          onClick={onOpen}
          className="min-h-10 rounded-lg px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-slate-600 hover:text-slate-900 hover:underline transition font-mono cursor-pointer"
        >
          Prefer a quick popup? Open contact drawer →
        </button>
      </div>
    </section>
  );
}

function FinalCtaBand() {
  return (
    <section aria-label="Get started with BidWar" className="mx-auto max-w-7xl px-5 pb-14">
      <div className="bw-broadcast-dark rounded-2xl border border-slate-800 bg-[#0F172A] px-6 py-10 sm:px-10 sm:py-12 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Free 2-Team Trial · No Credit Card Required
            </span>
            <h2 className="text-display-lg mt-3 text-white">
              Ready to Run Your Next Tournament Without Auction Chaos?
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-slate-300 leading-relaxed">
              Create your organiser room in minutes, test live mobile bidding with 2 teams for free, or book a guided demo with our Varanasi team.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href="/organizer?tab=signup"
              className="gold-button gold-button-hover min-h-11 inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-bold"
            >
              Create a Free Tournament →
            </a>
            <a
              href={waMeUrl(DEMO_WA_MESSAGE)}
              target="_blank"
              rel="noopener noreferrer"
              className="ghost-button ghost-button-hover min-h-11 inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-semibold"
            >
              Book a Live Demo
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function ContactForm({ compact = false }: { compact?: boolean }) {
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const name = String(fd.get("name") || "").trim();
    const mobile = String(fd.get("mobile") || "").trim();
    const email = String(fd.get("email") || "").trim();
    const city = String(fd.get("city") || "").trim();
    const sport = String(fd.get("sport") || "").trim();
    const teams = String(fd.get("teams") || "").trim();
    const contact = String(fd.get("contact") || "").trim();
    const message = String(fd.get("message") || "").trim();
    if (name.length < 2) {
      setFormError("Enter your name before requesting a consultation.");
      return;
    }
    const text = [
      "Hi, I want a live BidWar demo for my sports auction.",
      name && `Name: ${name}`,
      mobile && `Mobile: ${mobile}`,
      email && `Email: ${email}`,
      city && `City: ${city}`,
      sport && `Sport: ${sport}`,
      teams && `Teams: ${teams}`,
      contact && `Preferred contact: ${contact}`,
      message && `Details: ${message}`,
    ].filter(Boolean).join("\n");
    const whatsapp = window.open("", "_blank");
    setSending(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: name,
          email,
          phone: mobile,
          inquiryType: "demo",
          subject: "Live consultation request",
          message: message || "No extra tournament details provided.",
          consent: true,
          source: "homepage_consultation",
          city,
          sport,
          teamCount: teams,
          preferredContact: contact,
        }),
      });
      const data = (await response.json().catch(() => null)) as { emailDelivered?: boolean } | null;
      if (!response.ok || data?.emailDelivered === false) {
        setFormError("The request email could not be sent. WhatsApp is opening with the same details.");
      } else {
        setFormSuccess("Consultation request sent. WhatsApp is also opening for immediate follow-up.");
        form.reset();
      }
    } catch {
      setFormError("The request email could not be sent. WhatsApp is opening with the same details.");
    } finally {
      setSending(false);
      const url = waMeUrl(text);
      if (whatsapp) {
        whatsapp.location.href = url;
      } else {
        window.location.href = url;
      }
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className={`space-y-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-5 sm:p-6 ${compact ? "text-sm" : ""}`}
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="Your Name" name="name" required />
        <Field label="Mobile" name="mobile" type="tel" required />
      </div>
      <Field label="Email" name="email" type="email" required />
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="City" name="city" />
        <Select label="Primary Sport" name="sport" options={["Cricket", "Football", "Kabaddi", "Badminton", "Basketball", "Volleyball", "Esports", "Corporate League"]} />
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label="Number of Teams" name="teams" type="number" placeholder="e.g. 8" />
        <Select label="Preferred Contact" name="contact" options={["WhatsApp", "Phone Call", "Email"]} />
      </div>
      <Field label="Tournament Details" name="message" as="textarea" />
      <button
        type="submit"
        disabled={sending}
        className="gold-button gold-button-hover min-h-11 w-full rounded-xl py-3 text-xs font-bold disabled:cursor-wait disabled:opacity-70 cursor-pointer"
      >
        {sending ? "Sending…" : "Request Live Consultation →"}
      </button>
      {formError ? (
        <p role="alert" className="text-center text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {formError}
        </p>
      ) : null}
      {formSuccess ? (
        <p role="status" className="text-center text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          {formSuccess}
        </p>
      ) : null}
      <p className="text-center text-[11px] text-slate-600 font-mono">
        We respond within 24 hours · Verified sports auction support
      </p>
    </form>
  );
}

function Field({ label, name, type = "text", as, required, placeholder }: {
  label: string; name: string; type?: string; as?: "textarea"; required?: boolean; placeholder?: string;
}) {
  const cls =
    "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none";
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-700 font-mono">
        {label}{required && " *"}
      </span>
      {as === "textarea"
        ? <textarea name={name} rows={3} className={cls} placeholder={placeholder} />
        : <input name={name} type={type} required={required} placeholder={placeholder} className={cls} />}
    </label>
  );
}

function Select({ label, name, options }: { label: string; name: string; options: string[] }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-700 font-mono">
        {label}
      </span>
      <select
        name={name}
        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none"
      >
        <option value="">Select…</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

function ContactDrawer({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Book a demo form" className="fixed inset-0 z-50 flex justify-end">
      <button type="button" aria-label="Close contact drawer" onClick={onClose} className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs" />
      <div className="relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-200 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-amber-800 font-semibold font-mono">
              Live Line
            </div>
            <h3 className="font-display text-2xl font-bold text-slate-900">Book a Demo</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ghost-button min-h-11 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer"
            aria-label="Close"
          >
            Close ✕
          </button>
        </div>
        <ContactForm compact />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Deep Navy Footer                                                   */
/* ------------------------------------------------------------------ */

function SocialMark({ label }: { label: "IN" | "FB" | "YT" | "TW" }) {
  const className = "h-[18px] w-[18px]";
  if (label === "IN") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" />
      </svg>
    );
  }
  if (label === "FB") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path fill="currentColor" d="M14.2 8.4V6.9c0-.7.4-1 1.1-1H17V3.2h-2.2C12.1 3.2 11 4.5 11 6.7v1.7H9v2.6h2V21h3.2v-9.9h2.2l.4-2.7h-2.6z" />
      </svg>
    );
  }
  if (label === "YT") {
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
        <path fill="currentColor" d="M22.5 7.2a2.8 2.8 0 0 0-2-2C18.8 4.8 12 4.8 12 4.8s-6.8 0-8.5.4a2.8 2.8 0 0 0-2 2A29 29 0 0 0 1.1 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.7.4 8.5.4 8.5.4s6.8 0 8.5-.4a2.8 2.8 0 0 0 2-2 29 29 0 0 0 .4-4.8 29 29 0 0 0-.4-4.8zM9.8 15.5v-7l6.2 3.5-6.2 3.5z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="currentColor" d="M14.7 10.3 22.2 2h-1.8l-6.5 7L8.5 2H2.2l8 10.8L2.2 22h1.8l7-7.6L15.4 22h6.3l-8.3-11.2.1-.5zm-2.5 2.7-.8-1.1L4.7 3.3h2.7l5.1 6.8.8 1.1 6.7 8.9h-2.7l-5.1-6.8-.1-.3z" />
    </svg>
  );
}

function FooterBrandMark() {
  const { logos, iconVersion, brandName } = usePublicBranding();
  const adminWordmark = getBrandWordmarkSrc(logos, landingFooterPreset.logoOrder);
  const src =
    adminWordmark || getPublicBrandLogoSrc(landingFooterPreset.logoOrder, iconVersion);

  return (
    <BrandLogoImage
      src={src}
      alt={getBrandLogoAlt(brandName || BRAND_NAME)}
      className="h-10 w-auto max-w-[168px] object-contain object-left"
      width={168}
      height={40}
      loading="lazy"
      fallback={brandTextFallback("font-display text-2xl tracking-wider font-bold text-white")}
    />
  );
}

function Footer() {
  type FooterItem = { label: string; href?: string; surfaceIndex?: number };
  const cols: Array<{ h: string; items: FooterItem[] }> = [
    {
      h: "Auction Screens & Platform",
      items: [
        { label: "Auction Control", href: "#auction-screens", surfaceIndex: 0 },
        { label: "Team Bidding Screen (Web App)", href: "#auction-screens", surfaceIndex: 1 },
        { label: "Live LED Screen", href: "#auction-screens", surfaceIndex: 2 },
        { label: "OBS Overlay (For Live Streaming)", href: "#auction-screens", surfaceIndex: 3 },
        { label: "Live Auction View", href: "#auction-screens", surfaceIndex: 4 },
        { label: "Communications", href: "#auction-screens", surfaceIndex: 5 },
        { label: "Reports", href: "#auction-screens", surfaceIndex: 6 },
      ],
    },
    {
      h: "Sports Solutions",
      items: [
        { label: "Cricket Auctions", href: "/cricket-auction-software" },
        { label: "Football Draft", href: "/football-player-auction" },
        { label: "Badminton Draft", href: "/badminton-auction-platform" },
        { label: "Badminton Scoring", href: "/badminton-scoring-software" },
        { label: "Kabaddi Platform", href: "/kabaddi-auction-platform" },
        { label: "Corporate T20", href: "/business-league-auction" },
      ],
    },
    {
      h: "Resources & Media",
      items: [
        { label: "How to Use BidWar Software", href: "/how-to-use" },
        { label: "Blog & Guides", href: "/blog" },
        { label: "Organisations & Partners", href: "#our-clients" },
        { label: "Case Studies", href: "#tournament-galleries" },
        { label: "Organizer Reviews", href: "#reviews" },
        { label: "Upcoming Auctions", href: "/upcoming-auctions" },
      ],
    },
    {
      h: "Company & Trust",
      items: [
        { label: "Pricing & Plans", href: "/pricing" },
        { label: "Contact & HQ", href: "/contact" },
        { label: "Auction Tips", href: "/auction-tips" },
        { label: "auth-cta" },
      ],
    },
  ];

  const socialLabels = ["IN", "FB", "YT", "TW"] as const;
  const socialByLabel = Object.fromEntries(SITE_SOCIAL.map((s) => [s.label, s]));
  const placeholderSocial = new Set<string>(SITE_SOCIAL_PLACEHOLDERS);

  return (
    <footer className="bw-broadcast-dark border-t border-slate-800 bg-[#0F172A] pt-16 text-slate-300">
      <div className="mx-auto max-w-7xl px-5 pb-10">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_2fr]">
          <div>
            <a href="/" className="flex items-center gap-2" aria-label={`${BRAND_NAME} Home`}>
              <FooterBrandMark />
            </a>
            <p className="mt-4 max-w-sm text-sm text-slate-300 leading-relaxed">
              India&rsquo;s platform for player auctions, live cricket and badminton scoring, and sponsor screens. Team owners bid in virtual points — not money.
            </p>
            <div className="mt-6 flex gap-2.5">
              {socialLabels.map((label) => {
                const social = socialByLabel[label];
                if (social) {
                  return (
                    <a
                      key={label}
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`BidWar on ${social.name}`}
                      className="ghost-button ghost-button-hover flex h-10 w-10 items-center justify-center rounded-lg"
                    >
                      <SocialMark label={label} />
                    </a>
                  );
                }
                return (
                  <span
                    key={label}
                    title={placeholderSocial.has(label) ? "Coming soon" : undefined}
                    className="ghost-button flex h-10 w-10 cursor-default items-center justify-center rounded-lg opacity-45"
                    aria-disabled="true"
                    aria-label={label === "TW" ? "X, coming soon" : undefined}
                  >
                    <SocialMark label={label} />
                  </span>
                );
              })}
            </div>
            <div className="mt-6 space-y-1.5 text-xs text-slate-300">
              <a href={`mailto:${SITE_CONTACT.email}`} className="block hover:text-white transition">
                {SITE_CONTACT.email}
              </a>
              <a href={waMeUrl()} target="_blank" rel="noopener noreferrer" className="block hover:text-white transition">
                {SITE_CONTACT.phoneDisplay}
              </a>
              <p className="text-slate-400">{SITE_CONTACT.addressLine}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {cols.map((c) => (
              <div key={c.h}>
                <div className="mb-3 break-words text-[11px] font-semibold uppercase leading-snug tracking-[0.14em] text-amber-400 font-mono">
                  {c.h}
                </div>
                <ul className="space-y-2.5 text-xs sm:text-sm text-slate-300 break-words">
                  {c.items.map((i) => (
                    <li key={i.label}>
                      {i.label === "auth-cta" ? (
                        <PublicAuthCta variant="footer-link" />
                      ) : i.href ? (
                        <a
                          href={i.href}
                          onClick={(e) => {
                            if (i.href?.startsWith("#")) {
                              scrollToSection(i.href.slice(1), e, i.surfaceIndex);
                            }
                          }}
                          className="hover:text-white transition"
                        >
                          {i.label}
                        </a>
                      ) : (
                        <span className="cursor-default opacity-60" title="Coming soon">{i.label}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800">
        <div className="mx-auto max-w-7xl px-5 py-4 text-xs leading-relaxed text-slate-300">
          Bidding on BidWar uses a virtual <strong className="text-white">points purse</strong> only.
          Players are not bought or sold for money through the platform. BidWar provides sports auction and scoring software
          and is not responsible for how organizers run tournament fees or internal arrangements outside BidWar.
        </div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-4 text-[11px] uppercase tracking-[0.14em] text-slate-400 font-mono">
          <div>© {new Date().getFullYear()} BidWar Technologies · Made in India · Operated by {SITE_CONTACT.billingEntity}</div>
          <div className="flex flex-wrap gap-4">
            <a href="/legal/privacy" className="hover:text-white transition">Privacy Policy</a>
            <a href="/legal/terms" className="hover:text-white transition">Terms &amp; Conditions</a>
            <a href="/legal/refund" className="hover:text-white transition">Refund Policy</a>
            <a href="/legal" className="hover:text-white transition" title={`GSTIN ${SITE_CONTACT.gstin}`}>GST Info</a>
          </div>
        </div>
      </div>
    </footer>
  );
}
