import {
  Suspense,
  lazy,
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type MouseEvent,
} from "react";
import { useLocation } from "wouter";
import { motion } from "framer-motion";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_PRODUCT_ICONS,
  PUBLIC_SHOWCASE_ICONS,
  PUBLIC_SOCIAL_ICONS,
  PUBLIC_UI_ICONS,
  type PublicSocialBrandKey,
} from "@/lib/public-icon-system";
import {
  BadmintonSportIcon,
  CricketSportIcon,
} from "@/components/home/hero-sports-icons";
import { HomeSchemaMarkup } from "@/components/schema-markup";
import type { PaymentPlan } from "@/components/payment-modal";
import { BrandLogoImage } from "@/components/brand-logo-image";
import { PublicAuthCta } from "@/components/public-auth-cta";
import { ScrollToTopButton, scrollPageToTop, useScrolledPast } from "@/components/scroll-to-top-button";
import { centeredScrollLeft, stickyContentOffsetPx } from "@/lib/home-mobile-chrome";
import { getBrandLogoAlt, getBrandWordmarkSrc, getPublicBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import { usePublicBranding } from "@/lib/initial-data/use-public-branding";
const LIVE_FAN_PAGES_URL = "https://fan.bidwar.in";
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
import { TalkToUsWidget } from "@/components/home/talk-to-us-widget";

const PaymentModal = lazy(() =>
  import("@/components/payment-modal").then((m) => ({ default: m.PaymentModal })),
);

const {
  arrowRight: ArrowRight,
  arrowUp: ArrowUp,
  arrowUpRight: ArrowUpRight,
  check: Check,
  checkCircle: CheckCircle2,
  chevronDown: ChevronDown,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  close: X,
  demoMessage: MessageSquare,
  fullscreen: Maximize2,
  liveFanPages: Radio,
  location: MapPin,
  mail: Mail,
  menu: Menu,
  phone: Phone,
  play: Play,
  plus: Plus,
} = PUBLIC_UI_ICONS;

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
      new CustomEvent("bidwar:select-surface", { detail: { index: surfaceIndex } }),
    );
  }
}

const brandTextFallback = (className: string) => (
  <span className={className} role="img" aria-label={`${BRAND_NAME} logo`}>
    BidWar<span className="text-amber-700">.in</span>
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
      className={className ?? "h-9 w-auto max-w-[148px] object-contain object-left"}
      width={148}
      height={36}
      loading="eager"
      fallback={brandTextFallback("font-display text-xl tracking-tight font-bold text-slate-950")}
    />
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
  const [hideFloatingCta, setHideFloatingCta] = useState(false);
  const [talkOpenSignal, setTalkOpenSignal] = useState(0);
  const showScrollTop = useScrolledPast();
  const showFloatingLauncher = useScrolledPast(560) && !hideFloatingCta;
  const stickyCtaRef = useRef<HTMLDivElement>(null);
  const footerZoneRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    const target = footerZoneRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setHideFloatingCta(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: "120px 0px 0px 0px", threshold: 0.01 },
    );
    observer.observe(target);
    return () => observer.disconnect();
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
        {/* 1. Simplified Editorial Navigation with Prominent LIVE FAN PAGES */}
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
          {/* 2. Editorial Hero + 4 Connected Product Discovery Cards */}
          <Hero goSignup={goSignup} />

          {/* 3. Verified Live Events Ticker & Partner Organisations */}
          <VerifiedEventsTicker />
          <OurClientsSection variant="light" />

          {/* 4. Real Product Interface Showcase (7 Connected Screens) */}
          <ProductShowcase onOpenLightbox={openLightbox} />

          {/* 5. Interactive Broadcast Simulator (Dark Arena Preview) */}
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

          {/* 11. Contact, Final CTA & Navy Footer */}
          <div ref={footerZoneRef}>
            <ContactSection onOpen={() => setContactOpen(true)} />
            <FinalCtaBand />
            <Footer />
          </div>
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

        {/* Restrained Floating "Talk to us !" Interactive Chat Widget */}
        <TalkToUsWidget
          hideFloatingCta={!showFloatingLauncher}
          externalOpenSignal={talkOpenSignal}
        />

        <ScrollToTopButton placement="desktop-left" />

        {/* Sticky Mobile Bottom CTA */}
        <div
          ref={stickyCtaRef}
          data-home-sticky-cta=""
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pt-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)] backdrop-blur-md md:hidden pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="flex items-center gap-2">
            <a
              href="/organizer?tab=signup"
              onClick={(e) => {
                e.preventDefault();
                goSignup();
              }}
              className="gold-button gold-button-hover min-h-11 flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <span>Create a Free Tournament</span>
              <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => setTalkOpenSignal((n) => n + 1)}
              aria-label="Talk to us !"
              className="ghost-button ghost-button-hover inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-medium cursor-pointer"
            >
              <MessageSquare className="h-4 w-4 text-slate-700" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Talk to us</span>
            </button>
            {showScrollTop ? (
              <button
                type="button"
                onClick={scrollPageToTop}
                aria-label="Scroll back to top"
                className="bw-scroll-top flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-900 cursor-pointer"
              >
                <ArrowUp className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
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
/* 1. Simplified Editorial Header Navigation                          */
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
  const liveFanPagesUrl = LIVE_FAN_PAGES_URL;
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onOutsideOrEsc = (event: globalThis.MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") {
          setMoreOpen(false);
          moreTriggerRef.current?.focus();
        }
        return;
      }
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onOutsideOrEsc);
    window.addEventListener("mousedown", onOutsideOrEsc);
    return () => {
      window.removeEventListener("keydown", onOutsideOrEsc);
      window.removeEventListener("mousedown", onOutsideOrEsc);
    };
  }, [moreOpen]);

  return (
    <header className="sticky top-0 z-40 min-w-0 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 w-full min-w-0 max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <a href="/" className="flex min-w-0 shrink-0 items-center mr-1 xl:mr-6" aria-label={`${BRAND_NAME} Home`}>
          <BrandMark className="h-7 sm:h-8 md:h-9 w-auto max-w-[5.75rem] sm:max-w-[7.5rem] md:max-w-[148px] object-contain object-left" />
        </a>

        {/* Primary Desktop Navigation: Platform, How It Works, Events, Pricing, More */}
        <nav aria-label="Primary navigation" className="hidden xl:flex items-center gap-1 text-[13.5px] font-medium text-slate-600">
          <a
            href="#offerings"
            onClick={(e) => scrollToSection("offerings", e)}
            className="rounded-lg px-3 py-2 transition-colors hover:bg-slate-100 hover:text-slate-950 whitespace-nowrap"
          >
            Platform
          </a>
          <a
            href="#how-it-works"
            onClick={(e) => scrollToSection("how-it-works", e)}
            className="rounded-lg px-3 py-2 transition-colors hover:bg-slate-100 hover:text-slate-950 whitespace-nowrap"
          >
            How It Works
          </a>
          <a
            href="#tournament-galleries"
            onClick={(e) => scrollToSection("tournament-galleries", e)}
            className="rounded-lg px-3 py-2 transition-colors hover:bg-slate-100 hover:text-slate-950 whitespace-nowrap"
          >
            Events
          </a>
          <a
            href="#pricing"
            onClick={(e) => scrollToSection("pricing", e)}
            className="rounded-lg px-3 py-2 transition-colors hover:bg-slate-100 hover:text-slate-950 whitespace-nowrap"
          >
            Pricing
          </a>

          {/* Secondary Links Dropdown */}
          <div
            ref={moreRef}
            className="relative"
          >
            <button
              ref={moreTriggerRef}
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              aria-label="Open more navigation links"
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-2 transition-colors whitespace-nowrap cursor-pointer ${
                moreOpen
                  ? "bg-slate-100 text-slate-950 font-semibold"
                  : "hover:bg-slate-100 hover:text-slate-950"
              }`}
            >
              <span>More</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-500 transition-transform ${moreOpen ? "rotate-180" : ""}`}
                strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                aria-hidden="true"
              />
            </button>

            <div
              role="menu"
              aria-label="More navigation links"
              style={{ backgroundColor: "#FFFFFF" }}
              className={`bw-dropdown-panel absolute left-1/2 -translate-x-1/2 top-full z-50 mt-2 w-[min(calc(100vw-2rem),600px)] p-4 ${
                moreOpen ? "block" : "hidden"
              }`}
            >
              <div className="grid grid-cols-3 gap-6">
                <div>
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    By Sport
                  </div>
                  <div className="mt-1.5 space-y-0.5">
                    {SOLUTION_SPORT_LINKS.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        role="menuitem"
                        onClick={() => setMoreOpen(false)}
                        className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Platform
                  </div>
                  <div className="mt-1.5 space-y-0.5">
                    <a
                      href="#auction-screens"
                      role="menuitem"
                      onClick={(e) => {
                        setMoreOpen(false);
                        scrollToSection("auction-screens", e);
                      }}
                      className="block rounded-lg px-2 py-1.5 text-[13px] font-medium text-slate-900 hover:bg-slate-100 transition-colors"
                    >
                      Product Screens (7)
                    </a>
                    <a
                      href="#simulator"
                      role="menuitem"
                      onClick={(e) => {
                        setMoreOpen(false);
                        scrollToSection("simulator", e);
                      }}
                      className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
                    >
                      Live Auction Simulator
                    </a>
                    {SOLUTION_PLATFORM_LINKS.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        role="menuitem"
                        onClick={() => setMoreOpen(false)}
                        className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Resources
                  </div>
                  <div className="mt-1.5 space-y-0.5">
                    <a
                      href="/bpl"
                      role="menuitem"
                      onClick={() => setMoreOpen(false)}
                      className="block rounded-lg px-2 py-1.5 text-[13px] font-medium text-slate-900 hover:bg-slate-100 transition-colors"
                    >
                      BidWar Premier League
                    </a>
                    <a
                      href="/how-to-use"
                      role="menuitem"
                      onClick={(e) => {
                        e.preventDefault();
                        setMoreOpen(false);
                        goAcademy();
                      }}
                      className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
                    >
                      How to Use BidWar
                    </a>
                    {MORE_NAV_LINKS.map((link) => (
                      <a
                        key={link.label}
                        href={link.href}
                        role="menuitem"
                        onClick={(e) => {
                          setMoreOpen(false);
                          if ("sectionId" in link && link.sectionId) {
                            scrollToSection(link.sectionId, e);
                          }
                        }}
                        className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-950 transition-colors"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3.5 px-2 text-xs">
                <a
                  href={liveFanPagesUrl}
                  className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800 transition-colors"
                >
                  <Radio className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  <span>Open Live Fan Pages</span>
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </a>
                <a
                  href="/contact"
                  onClick={() => setMoreOpen(false)}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-950 transition-colors"
                >
                  <span>Contact Tournament Desk</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </nav>

        {/* Right Action Cluster: Prominent LIVE FAN PAGES + Auth + Mobile Menu */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5 xl:ml-4">
          <a
            href={liveFanPagesUrl}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-700 px-3 sm:px-3.5 py-1.5 text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-xs transition-colors hover:border-emerald-800 hover:bg-emerald-800 whitespace-nowrap"
          >
            <Radio className="h-3.5 w-3.5 text-emerald-200" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            <span>LIVE FAN PAGES</span>
            <ArrowUpRight className="hidden sm:inline-block h-3.5 w-3.5 text-emerald-100" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </a>

          <div className="hidden sm:flex items-center gap-2">
            <PublicAuthCta variant="homepage" />
          </div>

          <button
            type="button"
            onClick={onOpenDrawer}
            aria-expanded={drawerOpen}
            className="ghost-button inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-lg xl:hidden cursor-pointer"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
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
  const liveFanPagesUrl = LIVE_FAN_PAGES_URL;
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
      className="fixed inset-0 z-50 flex flex-col bg-white text-slate-900 xl:hidden"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
        <BrandMark className="h-8 w-auto object-contain" />
        <button
          type="button"
          onClick={onClose}
          className="ghost-button inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      <nav aria-label="Mobile navigation" className="flex flex-1 flex-col overflow-y-auto p-5 text-base font-medium">
        {/* Prominent LIVE FAN PAGES entry in Mobile Nav */}
        <a
          href={liveFanPagesUrl}
          onClick={onClose}
          className="mb-3 flex min-h-12 items-center justify-between rounded-xl border border-emerald-700 bg-emerald-700 px-4 py-3 text-white shadow-xs transition-colors hover:bg-emerald-800"
        >
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em]">
            <Radio className="h-4 w-4 text-emerald-200" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            <span>LIVE FAN PAGES</span>
          </span>
          <ArrowUpRight className="h-4 w-4 text-emerald-100" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
        </a>

        <div className="mb-4">
          <PublicAuthCta variant="drawer" onBeforeNavigate={onClose} />
        </div>

        {([
          { label: "Platform", href: "#offerings", sectionId: "offerings" },
          { label: "How It Works", href: "#how-it-works", sectionId: "how-it-works" },
          { label: "Events", href: "#tournament-galleries", sectionId: "tournament-galleries" },
          { label: "Pricing", href: "#pricing", sectionId: "pricing" },
          { label: "Product Screens (7)", href: "#auction-screens", sectionId: "auction-screens" },
          { label: "Live Broadcast Simulator", href: "#simulator", sectionId: "simulator" },
          { label: "Organiser Reviews", href: "#reviews", sectionId: "reviews" },
          { label: "FAQ", href: "#faq", sectionId: "faq" },
          { label: "BidWar Premier League", href: "/bpl" },
          { label: "How to Use BidWar", href: "/how-to-use", action: goAcademy },
          { label: "Blog & Articles", href: "/blog", action: goBlog },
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
            className="flex min-h-11 items-center border-b border-slate-100 py-3 text-sm font-medium text-slate-800 hover:text-slate-950 transition"
          >
            {item.label}
          </a>
        ))}

        <button
          type="button"
          onClick={() => setSolutionsOpen((v) => !v)}
          className="flex min-h-11 w-full items-center justify-between border-b border-slate-100 py-3 text-left text-sm font-medium text-slate-800 hover:text-slate-950 transition cursor-pointer"
          aria-expanded={solutionsOpen}
        >
          <span>Solutions by Sport</span>
          <ChevronDown
            className={`h-4 w-4 text-slate-500 transition-transform ${solutionsOpen ? "rotate-180" : ""}`}
            strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
            aria-hidden="true"
          />
        </button>
        {solutionsOpen ? (
          <div className="border-b border-slate-100 pb-3 pt-1 text-sm">
            {[...SOLUTION_SPORT_LINKS, ...SOLUTION_PLATFORM_LINKS].map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={onClose}
                className="block py-2 pl-2 text-slate-600 hover:text-slate-950 transition"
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
/* 2. Editorial Hero + 4 Connected Product Discovery Cards            */
/* ------------------------------------------------------------------ */

const PRODUCT_DISCOVERY_CARDS = [
  {
    title: "Player Auctions",
    tag: "LIVE BIDDING",
    description: "Live bidding, player selection and team purse management.",
    icon: PUBLIC_PRODUCT_ICONS.playerAuctions,
    accentBar: "from-amber-500 to-orange-500",
    iconPlate: "border-amber-200 bg-amber-50 text-amber-700 group-hover:bg-amber-100/80",
    tagTone: "text-amber-800 bg-amber-50 border-amber-200/80",
    href: "#auction-screens",
    sectionId: "auction-screens",
    surfaceIndex: 0,
  },
  {
    title: "Cricket Scoring",
    tag: "BALL-BY-BALL",
    description: "Ball-by-ball scoring, box cricket and match statistics.",
    icon: CricketSportIcon,
    accentBar: "from-emerald-500 to-teal-600",
    iconPlate: "border-emerald-200 bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100/80",
    tagTone: "text-emerald-800 bg-emerald-50 border-emerald-200/80",
    href: "/cricket-auction-software",
  },
  {
    title: "Badminton Scoring",
    tag: "COURT SCORING",
    description: "Court scoring, fixtures and tournament standings.",
    icon: BadmintonSportIcon,
    accentBar: "from-blue-600 to-indigo-600",
    iconPlate: "border-blue-200 bg-blue-50 text-blue-700 group-hover:bg-blue-100/80",
    tagTone: "text-blue-800 bg-blue-50 border-blue-200/80",
    href: "/badminton-scoring-software",
  },
  {
    title: "Broadcast & OBS",
    tag: "1080P60 & OBS",
    description: "Live LED screens, OBS overlays and sponsor visibility.",
    icon: PUBLIC_PRODUCT_ICONS.broadcastObs,
    accentBar: "from-slate-800 to-slate-950",
    iconPlate: "border-slate-300 bg-slate-100 text-slate-900 group-hover:bg-slate-200/80",
    tagTone: "text-slate-700 bg-slate-100 border-slate-200",
    href: "#auction-screens",
    sectionId: "auction-screens",
    surfaceIndex: 2,
  },
] as const;

function Hero({ goSignup }: { goSignup: () => void }) {
  return (
    <section id="top" className="bw-hero-stadium-bg relative overflow-hidden border-b border-slate-200">
      <div aria-hidden="true" className="bw-hero-court-grid pointer-events-none absolute inset-0" />

      <div className="relative mx-auto max-w-7xl px-5 pt-7 pb-9 sm:pt-9 sm:pb-11 lg:pt-10 lg:pb-12">
        <div className="grid min-w-0 gap-7 lg:grid-cols-[1.06fr_0.94fr] lg:items-center lg:gap-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="flex min-w-0 flex-col justify-center"
          >
            <div className="mb-3.5 inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-amber-200/90 bg-amber-50/90 px-3 py-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.11em] sm:tracking-[0.16em] text-amber-950 shadow-2xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse shrink-0" aria-hidden="true" />
              <span>SPORTS AUCTION &amp; TOURNAMENT MANAGEMENT PLATFORM</span>
            </div>

            <h1 className="text-hero font-display text-slate-950">
              <span className="block">Run Your Tournament.</span>
              <span className="text-hero-sub bw-hero-accent-text mt-1.5 block lg:whitespace-nowrap">
                From First Bid to Final Score.
              </span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
              Manage player auctions, teams, live cricket and badminton scoring, and broadcast screens from one connected platform.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="/organizer?tab=signup"
                onClick={(e) => {
                  e.preventDefault();
                  goSignup();
                }}
                className="group bw-cta-glamour min-h-11 inline-flex items-center justify-center gap-2 rounded-xl px-5.5 py-2.5 text-sm font-semibold"
              >
                <span>Create a Free Tournament</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </a>
              <a
                href={waMeUrl(DEMO_WA_MESSAGE)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Book a Live Demo on WhatsApp"
                className="ghost-button ghost-button-hover min-h-11 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" aria-hidden="true" />
                <span>Book a Live Demo</span>
              </a>
            </div>

            {/* Restrained Inline Sports-Proof Indicators */}
            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-4 text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white/80 px-2.5 py-1 shadow-2xs">
                <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                Free trial for up to 2 teams.
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white/80 px-2.5 py-1 shadow-2xs">
                <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                Virtual points purses.
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white/80 px-2.5 py-1 shadow-2xs">
                <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                Works in any phone browser.
              </span>
            </div>
          </motion.div>

          {/* Genuine Tournament Photography Showcase */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08, ease: "easeOut" }}
            className="relative flex min-w-0 w-full items-center justify-center"
          >
            <HeroTournamentShowcase variant="light" />
          </motion.div>
        </div>

        {/* 4 Connected Product Discovery Cards (Single Authoritative Product Row) */}
        <div id="offerings" className="mt-7 lg:mt-8 scroll-mt-24">
          <span id="capabilities" className="sr-only" aria-hidden="true" />
          <span id="solutions" className="sr-only" aria-hidden="true" />
          <span id="sports" className="sr-only" aria-hidden="true" />

          <div className="grid min-w-0 grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {PRODUCT_DISCOVERY_CARDS.map((card, i) => {
              const Icon = card.icon;
              return (
                <motion.a
                  key={card.title}
                  href={card.href}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.12 + i * 0.05, ease: "easeOut" }}
                  onClick={(event) => {
                    if ("sectionId" in card && card.sectionId) {
                      scrollToSection(
                        card.sectionId,
                        event,
                        "surfaceIndex" in card ? card.surfaceIndex : undefined,
                      );
                    }
                  }}
                  className="group relative flex h-full min-h-[140px] min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-slate-300 hover:shadow-md"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${card.accentBar} opacity-75 transition-opacity duration-200 group-hover:opacity-100`}
                  />
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${card.iconPlate}`}>
                        <Icon className="h-5 w-5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${card.tagTone}`}>
                          {card.tag}
                        </span>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 text-slate-300 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-800"
                          strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                    <h2 className="font-display text-[15px] font-semibold tracking-tight text-slate-950">
                      {card.title}
                    </h2>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
                      {card.description}
                    </p>
                  </div>
                </motion.a>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Verified Live Events Ticker                                     */
/* ------------------------------------------------------------------ */

function VerifiedEventsTicker() {
  const items = [
    "VNBL 3.0 · 78 Players Auctioned Across 6 Franchises at Hotel Bliss, Banaras",
    "Alumni Premier League 2026 · 65 Alumni Players Allotted at Benaras Club, Varanasi",
    "BidWar Premier League 2026 · 8 Teams & 96 Players at Pitch and Paddle, Sigra",
    "Awadh Corporate Cricket League S2 · 350 Players & 15 Corporate Teams in Lucknow",
    "1080p60 LED Stage Wall + OBS Livestream Lower-Third Overlays",
  ];
  const track = [...items, ...items];
  return (
    <div className="max-w-full border-b border-slate-200 bg-slate-50 py-3 overflow-hidden">
      <div className="mx-auto flex max-w-7xl items-center gap-3.5 px-5 overflow-hidden">
        <div className="shrink-0 inline-flex items-center gap-2 rounded-full bg-slate-900 px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-white shadow-2xs">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
          <span>Verified Events</span>
        </div>
        <div className="relative flex flex-1 min-w-0 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_3%,black_97%,transparent)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_3%,black_97%,transparent)]">
          <div className="ticker-track flex shrink-0 gap-8 whitespace-nowrap pr-8 font-mono text-xs font-medium text-slate-700">
            {track.map((t, i) => (
              <span key={i} className="flex items-center gap-3">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500/80" aria-hidden="true" />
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
/* 4. Real Product Interface Showcase (7 Connected Surfaces)          */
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
      tag: "Control Room",
      icon: PUBLIC_SHOWCASE_ICONS.operator,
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
      title: "Team Bidding Screen",
      tag: "Mobile Web App",
      icon: PUBLIC_SHOWCASE_ICONS.owner,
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
      tag: "Stage Display",
      icon: PUBLIC_SHOWCASE_ICONS.led,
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
      title: "OBS Overlay",
      tag: "Livestream",
      icon: PUBLIC_SHOWCASE_ICONS.obs,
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
      tag: "Remote Spectator",
      isPortrait: true,
      icon: PUBLIC_SHOWCASE_ICONS.liveView,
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
      tag: "Instant Alerts",
      isPortrait: true,
      icon: PUBLIC_SHOWCASE_ICONS.alerts,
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
      tag: "Post-Auction",
      icon: PUBLIC_SHOWCASE_ICONS.reports,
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
      activeTab,
    );
  };

  return (
    <section
      id="auction-screens"
      data-alias="surfaces"
      className="border-y border-slate-200 bg-slate-50 py-16 sm:py-20 scroll-mt-24"
    >
      <div className="mx-auto max-w-7xl px-5">
        <span id="experience-bidding" className="sr-only" aria-hidden="true" />
        <span id="surfaces" className="sr-only" aria-hidden="true" />
        <span id="features" className="sr-only" aria-hidden="true" />

        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Product Interface
            </p>
            <h2 className="text-display-lg mt-2.5 max-w-2xl text-slate-950">
              One Live Room. 7 Connected Product Screens.
            </h2>
          </div>
          <p className="max-w-md text-sm text-slate-600 leading-relaxed">
            Every screen below is captured directly from BidWar&rsquo;s live platform — operator console, mobile owner bidding, stage LED, OBS overlay, remote viewer, alerts, and reports.
          </p>
        </div>

        {/* Clean Scrollable Screen Tabs (No Native Scrollbar Clutter) */}
        <div className="relative mb-5 flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => scrollTabs("left")}
            aria-label="Scroll product screens left"
            className="bw-carousel-btn shrink-0"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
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
            className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain py-1 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div className="flex w-max gap-2">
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
                    className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-3.5 py-2 text-left transition shrink-0 snap-start cursor-pointer ${
                      selected
                        ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-white"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${selected ? "text-slate-200" : "text-slate-500"}`}
                      strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap text-xs font-semibold">
                      {s.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => scrollTabs("right")}
            aria-label="Scroll product screens right"
            className="bw-carousel-btn shrink-0"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
          </button>
        </div>

        {/* White Product Display Card */}
        <div className="panel-rail relative min-w-0 overflow-hidden p-5 sm:p-7 lg:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="flex items-center gap-2.5 text-xs font-mono text-slate-500">
                <span className="uppercase tracking-[0.14em] font-semibold text-slate-700">
                  {current.tag}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Screen 0{activeTab + 1} / 0{surfaces.length}
                </span>
              </div>
              <h3 className="mt-1 font-display text-2xl font-bold text-slate-950 lg:text-3xl">
                {current.title}
              </h3>
            </div>

            <button
              type="button"
              onClick={handleInspect}
              aria-label={`Open fullscreen view of ${current.title}`}
              className="ghost-button ghost-button-hover inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span>Fullscreen</span>
            </button>
          </div>

          <div className="grid min-w-0 gap-7 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            {/* Device Frame Preview */}
            {current.isPortrait ? (
              <div className="relative flex min-h-[380px] sm:min-h-[440px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 p-5 sm:p-6">
                <div className="relative z-10 flex w-[210px] sm:w-[235px] aspect-[9/18.5] flex-col overflow-hidden rounded-[36px] border-[3px] border-slate-700 bg-black shadow-2xl">
                  <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex justify-center">
                    <div className="flex h-3.5 w-20 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-black">
                      <span className="h-1.5 w-1.5 rounded-full border border-neutral-700 bg-neutral-900" />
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

                  <div className="pointer-events-none absolute inset-x-0 bottom-1.5 z-20 flex justify-center">
                    <div className="h-1 w-20 rounded-full bg-white/40" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative flex aspect-video flex-col overflow-hidden rounded-2xl border border-slate-300 bg-slate-950 shadow-md">
                <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-900 px-3.5 py-2">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-600" />
                  </div>
                  <span className="truncate px-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-300">
                    {current.title} — Live Product Capture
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
                </div>
              </div>
            )}

            {/* Details & Features List */}
            <div className="min-w-0">
              <p className="text-sm sm:text-base leading-relaxed text-slate-600">
                {current.desc}
              </p>

              <div className="mt-5 space-y-3">
                {current.features.map((f, i) => (
                  <div key={i} className="flex items-start gap-2.5 text-sm text-slate-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-1" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                    <span>{f}</span>
                  </div>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="/organizer?tab=signup"
                  className="gold-button gold-button-hover min-h-11 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold"
                >
                  <span>Try This Screen in Free Trial</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </a>
              </div>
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
      step: "01",
      tag: "Setup · ~5 mins",
      title: "Create Tournament, Teams & Points Purse",
      desc: "Set your franchise count, virtual points purse, squad size rules, player categories, and shareable QR player registration link.",
      href: "/how-to-use/how-to-run-your-first-auction",
      cta: "Read Step 1 Guide",
    },
    {
      step: "02",
      tag: "Onboarding",
      title: "Approve Players & Share Owner Links",
      desc: "Import rosters or verify QR sign-ups, then send each team owner a browser link and PIN — no Play Store or App Store download needed.",
      href: "/how-to-use",
      cta: "Open Setup Checklist",
    },
    {
      step: "03",
      tag: "Auction Night",
      title: "Run Live Bids on LED, Phones & OBS",
      desc: "Operate the live auction console with quick increments, countdown timers, instant undo, 1080p60 venue LED walls, and OBS overlays.",
      href: "/how-to-use",
      cta: "See Operator Guide",
    },
    {
      step: "04",
      tag: "Match Day & Reports",
      title: "Score Matches & Export Official Squads",
      desc: "Download Excel/PDF squad lists immediately after the hammer drops, then run live cricket or badminton scoring with automatic standings.",
      href: "/how-to-use",
      cta: "Explore Scoring & Reports",
    },
  ];

  return (
    <section
      id="how-it-works"
      className="border-y border-slate-200 bg-slate-50 py-16 sm:py-20 scroll-mt-24"
    >
      <div className="mx-auto max-w-7xl px-5">
        <span id="academy" className="sr-only" aria-hidden="true" />
        <span id="how-to-use" className="sr-only" aria-hidden="true" />

        <div className="grid gap-10 lg:grid-cols-[0.95fr_1.85fr] lg:items-start">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              How It Works
            </p>
            <h2 className="text-display-lg mt-2.5 text-slate-950">
              From First Setup to Final Score in Four Steps.
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Built for first-time tournament committees and experienced league producers. Configure purses, test with 2 free teams, connect your stage LED, and score every match without spreadsheets.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate("/how-to-use")}
                className="gold-button gold-button-hover min-h-11 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <span>Open Software Guide</span>
                <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </button>
              <a
                href="#simulator"
                onClick={(e) => scrollToSection("simulator", e)}
                className="ghost-button ghost-button-hover min-h-11 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                <span>Try Live Simulator</span>
              </a>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {steps.map((item) => (
              <div
                key={item.step}
                className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 hover:shadow-sm"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider text-slate-800">
                      STEP {item.step}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500">
                      {item.tag}
                    </span>
                  </div>

                  <h3 className="text-[15px] font-semibold text-slate-950 leading-snug">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[13px] text-slate-600 leading-relaxed">
                    {item.desc}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => navigate(item.href)}
                    className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-slate-900 hover:text-slate-700 cursor-pointer"
                  >
                    <span>{item.cta}</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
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
      seasonTag: "Verified 2026 League",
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
      image: "/assets/evidence/real-stage-auction-vnbl.webp",
      reelLabel: "VNBL 3.0 · Stage Highlight",
      youtubeId: "491ZSvhuxVg",
    },
    {
      id: "apl2026",
      tabLabel: "Alumni Premier League",
      name: "Alumni Premier League 2026",
      seasonTag: "Verified Alumni Event",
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
      seasonTag: "Verified 2026 Season",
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
      idx,
    );
  };

  return (
    <section
      id="tournament-galleries"
      data-alias="tournaments"
      className="bg-white py-16 sm:py-20 scroll-mt-24"
    >
      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Events &amp; Case Studies
            </p>
            <h2 className="text-display-lg mt-2.5 max-w-2xl text-slate-950">
              Real Tournaments Run End-to-End on BidWar.
            </h2>
          </div>
          <p className="max-w-md text-sm text-slate-600 leading-relaxed">
            Verified leagues operated on venue LED walls, team-owner phones, and live scoring tables across cricket and badminton.
          </p>
        </div>

        <div className="panel-rail relative min-w-0 overflow-hidden p-5 sm:p-7 md:p-8">
          <div className="relative mb-6 min-w-0">
            <div
              ref={tournamentTabsRef}
              role="tablist"
              aria-label="Tournament case studies"
              className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {tournaments.map((tour, i) => (
                <button
                  key={tour.id}
                  type="button"
                  role="tab"
                  data-tournament-index={i}
                  aria-selected={i === idx}
                  onClick={() => setIdx(i)}
                  className={`min-h-10 shrink-0 cursor-pointer snap-start whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold transition ${
                    i === idx
                      ? "bg-slate-900 text-white shadow-xs"
                      : "border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {tour.tabLabel || tour.name}
                </button>
              ))}
            </div>
          </div>

          <div className="relative grid min-w-0 gap-8 lg:grid-cols-[1.12fr_1fr] lg:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  {t.seasonTag}
                </span>
                <span aria-hidden="true">·</span>
                <span>{t.sportTag}</span>
                <span aria-hidden="true">·</span>
                <span>{t.location}</span>
              </div>

              <h3 className="text-display-md mt-3 max-w-full break-words font-display font-bold text-slate-950">
                {t.name}
              </h3>
              <p className="mt-3 max-w-lg text-sm text-slate-600 leading-relaxed">{t.blurb}</p>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {t.stats.map((s) => (
                  <div key={s.l} className="scoreboard-tile flex min-h-[82px] flex-col justify-between gap-1 px-3.5 py-3">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 leading-tight">
                      {s.l}
                    </span>
                    <span className="font-display text-lg sm:text-xl font-bold leading-tight text-slate-950 tabular-nums">
                      {s.v}
                    </span>
                    {s.sub ? (
                      <span className="text-[11px] text-slate-500 leading-tight">{s.sub}</span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            {/* Photo & Video Reel Frame */}
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 p-2 shadow-sm">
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
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/15 to-transparent" />

                <div className="absolute inset-0 flex items-center justify-center">
                  {t.youtubeId ? (
                    <button
                      type="button"
                      onClick={() => onPlayVideo(t)}
                      className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-950 shadow-lg transition hover:scale-105 hover:bg-slate-100 cursor-pointer"
                      aria-label={`Play highlight video for ${t.name}`}
                    >
                      <Play className="h-5 w-5 ml-0.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleInspectPhoto}
                      className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-950 shadow-lg transition hover:scale-105 hover:bg-slate-100 cursor-pointer"
                      aria-label={`Zoom event photo for ${t.name}`}
                    >
                      <Maximize2 className="h-5 w-5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
                  <span className="min-w-0 break-words font-medium">{t.reelLabel}</span>
                  <button
                    type="button"
                    onClick={handleInspectPhoto}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs hover:bg-slate-950 cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                    <span>Zoom</span>
                  </button>
                </div>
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
    <div className="bg-white">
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
    </div>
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
    <section
      id="faq"
      className="border-y border-slate-200 bg-slate-50 py-16 sm:py-20 scroll-mt-20"
    >
      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Frequently Asked Questions
          </p>
          <h2 className="text-display-lg mt-2.5 text-slate-950">Common Questions from Organisers.</h2>
        </div>
        <div className="grid items-start gap-3.5 md:grid-cols-2">
          {qas.map((f) => (
            <details
              key={f.q}
              className="group rounded-xl border border-slate-200 bg-white p-5 shadow-xs open:border-slate-300 open:shadow-sm [&_summary::-webkit-details-marker]:hidden"
            >
              <summary className="flex min-h-10 cursor-pointer items-start justify-between gap-4 list-none">
                <h3 className="text-[15px] font-semibold leading-snug text-slate-950">{f.q}</h3>
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition group-open:bg-slate-900 group-open:text-white group-open:border-slate-900"
                >
                  <Plus className="h-4 w-4 transition-transform group-open:rotate-45" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} />
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 11. Contact Section, Final CTA Band & Navy Footer                  */
/* ------------------------------------------------------------------ */

function ContactSection({ onOpen }: { onOpen: () => void }) {
  return (
    <section id="contact" className="bg-white py-16 sm:py-20 scroll-mt-20">
      <div className="mx-auto max-w-7xl px-5">
        <div className="panel-rail relative overflow-hidden p-6 sm:p-8 md:p-12">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.05fr]">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Book Your Auction or Demo
              </p>
              <h2 className="text-display-lg mt-2.5 text-slate-950">Talk to a Tournament Specialist.</h2>
              <p className="mt-4 max-w-md text-sm sm:text-base text-slate-600 leading-relaxed">
                Share your tournament details — we will walk you through the platform, help configure your free 2-team trial, and get your auction or scoring room ready.
              </p>
              <div className="mt-8 space-y-4 text-sm">
                <a
                  href={waMeUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 text-slate-700 hover:text-slate-950 transition"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800">
                    <Phone className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">Call / WhatsApp</span>
                    <span className="font-semibold text-slate-950">{SITE_CONTACT.phoneDisplay}</span>
                  </span>
                </a>
                <a
                  href={`mailto:${SITE_CONTACT.email}`}
                  className="flex items-center gap-3 text-slate-700 hover:text-slate-950 transition"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800">
                    <Mail className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">Email</span>
                    <span className="font-semibold text-slate-950">{SITE_CONTACT.email}</span>
                  </span>
                </a>
                <div className="flex items-center gap-3 text-slate-700">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-800">
                    <MapPin className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">HQ Address</span>
                    <span className="font-medium text-slate-800">{SITE_CONTACT.addressLine}</span>
                  </span>
                </div>
              </div>

              <div className="mt-8 pt-5 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onOpen}
                  className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 transition cursor-pointer"
                >
                  <span>Prefer a compact side form? Open quick drawer</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                </button>
              </div>
            </div>

            <ContactForm />
          </div>
        </div>
      </div>
    </section>
  );
}

function FinalCtaBand() {
  return (
    <section aria-label="Get started with BidWar" className="bg-white pb-16">
      <div className="mx-auto max-w-7xl px-5">
        <div className="bw-broadcast-dark rounded-2xl border border-slate-800 bg-slate-950 px-6 py-10 sm:px-10 sm:py-12 shadow-lg">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                Free 2-Team Trial · No Credit Card Required
              </p>
              <h2 className="text-display-lg mt-2.5 text-white">
                Ready to Run Your Next Tournament Without Auction Chaos?
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                Create your organiser room in minutes, test live mobile bidding with 2 teams for free, or book a guided demo with our team.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href="/organizer?tab=signup"
                className="gold-button gold-button-hover min-h-12 inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold"
              >
                <span>Create a Free Tournament</span>
                <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </a>
              <a
                href={waMeUrl(DEMO_WA_MESSAGE)}
                target="_blank"
                rel="noopener noreferrer"
                className="ghost-button ghost-button-hover min-h-12 inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-semibold"
              >
                Book a Live Demo
              </a>
            </div>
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
        className="gold-button gold-button-hover min-h-11 w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-semibold disabled:cursor-wait disabled:opacity-70 cursor-pointer"
      >
        <span>{sending ? "Sending…" : "Request Live Consultation"}</span>
        {!sending ? <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" /> : null}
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
      <p className="text-center text-[11px] text-slate-500">
        We respond within 24 hours · Verified sports auction support
      </p>
    </form>
  );
}

function Field({
  label,
  name,
  type = "text",
  as,
  required,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  as?: "textarea";
  required?: boolean;
  placeholder?: string;
}) {
  const cls =
    "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none";
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-600">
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
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-600">
        {label}
      </span>
      <select
        name={name}
        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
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
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Tournament Desk
            </p>
            <h3 className="font-display text-2xl font-bold text-slate-950">Book a Demo</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ghost-button inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            <span>Close</span>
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

function SocialMark({ label }: { label: PublicSocialBrandKey }) {
  const BrandIcon = PUBLIC_SOCIAL_ICONS[label];
  return <BrandIcon className="h-4 w-4" aria-hidden />;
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
  const liveFanPagesUrl = LIVE_FAN_PAGES_URL;
  type FooterItem = { label: string; href?: string; surfaceIndex?: number; external?: boolean };
  const cols: Array<{ h: string; items: FooterItem[] }> = [
    {
      h: "Platform & Screens",
      items: [
        { label: "Auction Control", href: "#auction-screens", surfaceIndex: 0 },
        { label: "Team Bidding Screen", href: "#auction-screens", surfaceIndex: 1 },
        { label: "Live LED Screen", href: "#auction-screens", surfaceIndex: 2 },
        { label: "OBS Livestream Overlay", href: "#auction-screens", surfaceIndex: 3 },
        { label: "Live Auction View", href: "#auction-screens", surfaceIndex: 4 },
        { label: "Communications", href: "#auction-screens", surfaceIndex: 5 },
        { label: "Reports & Exports", href: "#auction-screens", surfaceIndex: 6 },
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
      h: "Resources & Live",
      items: [
        { label: "Live Fan Pages", href: liveFanPagesUrl },
        { label: "How to Use BidWar", href: "/how-to-use" },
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

  const socialLabels: PublicSocialBrandKey[] = ["IN", "FB", "YT", "TW"];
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
                <div className="mb-3 break-words text-[11px] font-semibold uppercase leading-snug tracking-[0.14em] text-slate-400">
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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-5 text-[11px] uppercase tracking-[0.12em] text-slate-400 font-mono">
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
