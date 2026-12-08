import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useLocation } from "wouter";
import { ArrowRight, ArrowUpRight, ChevronDown, Menu, Radio, X } from "lucide-react";
import { PUBLIC_ICON_STROKE_WIDTH } from "@/lib/public-icon-system";
import { usePublicBranding } from "@/lib/initial-data/use-public-branding";
import { useLiveFanPagesUrl } from "@/lib/initial-data/use-live-fan-pages-url";
import { getBrandLogoAlt, getBrandWordmarkSrc, getPublicBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import { BrandLogoImage } from "@/components/brand-logo-image";
import { PublicAuthCta } from "@/components/public-auth-cta";
import {
  MORE_NAV_LINKS,
  SOLUTION_PLATFORM_LINKS,
  SOLUTION_SPORT_LINKS,
  isExternalFanPlatformUrl,
  resolveSectionId,
} from "@/lib/public-site-links";

const lightHeaderPreset = getBrandSurfacePreset("organizer-dashboard-header");

type NavBlogPost = { slug: string; title: string; publishedAt: string };

const ALL_SOLUTION_HREFS = new Set<string>([
  ...SOLUTION_SPORT_LINKS.map((l) => l.href),
  ...SOLUTION_PLATFORM_LINKS.map((l) => l.href),
]);

/**
 * Shared public-site header. Renders inside `.lovable-home.bw-home-light`
 * so every marketing route shares the unified light-mode navigation,
 * dark-text primary logo, crisp mega-menu, and accessible mobile drawer.
 */
export function PublicNavbar() {
  const [path] = useLocation();
  const { colors, brandName, iconVersion, logos } = usePublicBranding();
  const liveFanPagesUrl = useLiveFanPagesUrl();
  const isExternalFanLink = isExternalFanPlatformUrl(liveFanPagesUrl);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSolutionsOpen, setMobileSolutionsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMoreMenuOpen(false);
    setMobileMenuOpen(false);
    setMobileSolutionsOpen(false);
  }, [path]);
  const headerLogoSrc = useMemo(() => {
    const adminWordmark = getBrandWordmarkSrc(logos, lightHeaderPreset.logoOrder);
    return adminWordmark || getPublicBrandLogoSrc(lightHeaderPreset.logoOrder, iconVersion);
  }, [logos, iconVersion]);
  const logoAlt = getBrandLogoAlt(brandName);

  const isHome = useMemo(() => path === "/", [path]);
  const isBlogPath = useMemo(() => path === "/blog" || path.startsWith("/blog/"), [path]);
  const isPricingPath = useMemo(() => path === "/pricing", [path]);
  const isUpcomingPath = useMemo(() => path === "/upcoming-auctions", [path]);
  const isContactPath = useMemo(() => path === "/contact", [path]);
  const isAuctionTipsPath = useMemo(() => path === "/auction-tips", [path]);
  const isAcademyPath = useMemo(
    () => path === "/academy" || path.startsWith("/academy/") || path === "/how-to-use" || path.startsWith("/how-to-use/"),
    [path],
  );
  const isSolutionsPath = useMemo(() => ALL_SOLUTION_HREFS.has(path), [path]);
  const [navBlogPosts, setNavBlogPosts] = useState<NavBlogPost[]>([]);
  const isMorePath = useMemo(
    () => isUpcomingPath || isContactPath || isAuctionTipsPath || path.startsWith("/legal/"),
    [isUpcomingPath, isContactPath, isAuctionTipsPath, path],
  );

  const closeMobileMenu = useCallback(() => {
    setMobileMenuOpen(false);
    setMobileSolutionsOpen(false);
  }, []);

  const onSectionClick = useCallback(
    (sectionId: string, event?: MouseEvent<HTMLAnchorElement>) => {
      const targetId = resolveSectionId(sectionId);

      if (!isHome) {
        closeMobileMenu();
        return;
      }
      event?.preventDefault();
      const el = document.getElementById(targetId) || document.getElementById(sectionId);
      if (el) {
        const yOffset = -84;
        const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: y, behavior: "smooth" });
      }
      closeMobileMenu();
    },
    [isHome, closeMobileMenu],
  );

  useEffect(() => {
    if (isAcademyPath || navBlogPosts.length > 0) return;
    let cancelled = false;
    void import("@workspace/blog-data").then((mod) => {
      if (cancelled) return;
      setNavBlogPosts(
        [...mod.BLOG_POSTS_META]
          .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
          .slice(0, 9),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [isAcademyPath, navBlogPosts.length]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEscape);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handleOutsideOrEscape = (event: globalThis.MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") {
          setMoreMenuOpen(false);
          moreTriggerRef.current?.focus();
        }
        return;
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleOutsideOrEscape);
    window.addEventListener("mousedown", handleOutsideOrEscape);
    return () => {
      window.removeEventListener("keydown", handleOutsideOrEscape);
      window.removeEventListener("mousedown", handleOutsideOrEscape);
    };
  }, [moreMenuOpen]);

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <nav aria-label="Primary navigation" className="h-16 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
          <a href="/" className="flex items-center shrink-0 mr-2 xl:mr-6" aria-label="BidWar Home">
            <BrandLogoImage
              src={headerLogoSrc}
              alt={logoAlt}
              className="block h-8 sm:h-9 w-auto max-w-[156px] object-contain object-left"
              width={156}
              height={36}
              loading="eager"
            />
          </a>

          <div className="hidden xl:flex items-center gap-1 2xl:gap-2 text-[13px] font-medium text-slate-600">
            <a
              href="/#offerings"
              onClick={(e) => onSectionClick("offerings", e)}
              className="px-2.5 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Platform
            </a>
            <a
              href="/how-to-use"
              className={`px-2.5 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap ${
                isAcademyPath ? "text-slate-900 bg-slate-100 font-semibold" : ""
              }`}
            >
              How It Works
            </a>
            <a
              href="/#tournament-galleries"
              onClick={(e) => onSectionClick("tournament-galleries", e)}
              className="px-2.5 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              Events
            </a>
            <a
              href="/pricing"
              onClick={(e) => { if (isHome) onSectionClick("pricing", e); }}
              className={`px-2.5 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap ${
                isPricingPath ? "text-slate-900 bg-slate-100 font-semibold" : ""
              }`}
            >
              Pricing
            </a>

            {/* More / Solutions Mega Dropdown */}
            <div
              ref={moreMenuRef}
              className="relative"
            >
              <button
                ref={moreTriggerRef}
                className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer ${
                  isMorePath || isSolutionsPath || isBlogPath || moreMenuOpen ? "text-slate-900 bg-slate-100 font-semibold" : ""
                }`}
                type="button"
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                aria-label="Open more and solutions navigation menu"
              >
                <span>More</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 transition-transform ${moreMenuOpen ? "rotate-180" : ""}`}
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
              </button>
              <div
                role="menu"
                aria-label="More navigation links"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest("a")) {
                    setMoreMenuOpen(false);
                  }
                }}
                className={`bw-dropdown-panel absolute left-1/2 -translate-x-1/2 top-full z-40 mt-2 w-[min(calc(100vw-2rem),600px)] p-4 transition ${
                  moreMenuOpen ? "visible opacity-100" : "invisible pointer-events-none opacity-0"
                }`}
              >
                <div className="grid grid-cols-3 gap-5">
                  <div>
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 font-mono">By Sport</div>
                    <div className="space-y-0.5 mt-1">
                      {SOLUTION_SPORT_LINKS.map((link) => (
                        <a
                          key={link.href}
                          href={link.href}
                          role="menuitem"
                          className={`block rounded-lg px-2 py-1.5 text-[13px] transition-colors ${
                            path === link.href
                              ? "bg-slate-100 text-slate-900 font-semibold"
                              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {link.label}
                        </a>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 font-mono">Platform</div>
                    <div className="space-y-0.5 mt-1">
                      <a
                        href="/#auction-screens"
                        role="menuitem"
                        onClick={(e) => onSectionClick("auction-screens", e)}
                        className="block rounded-lg px-2 py-1.5 text-[13px] font-medium text-slate-900 hover:bg-slate-100 transition-colors"
                      >
                        Product Screens (7)
                      </a>
                      <a
                        href="/#simulator"
                        role="menuitem"
                        onClick={(e) => onSectionClick("simulator", e)}
                        className="block rounded-lg px-2 py-1.5 text-[13px] text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                      >
                        Live Auction Simulator
                      </a>
                      {SOLUTION_PLATFORM_LINKS.map((link) => (
                        <a
                          key={link.href}
                          href={link.href}
                          role="menuitem"
                          className={`block rounded-lg px-2 py-1.5 text-[13px] transition-colors ${
                            path === link.href
                              ? "bg-slate-100 text-slate-900 font-semibold"
                              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {link.label}
                        </a>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 font-mono">Resources</div>
                    <div className="space-y-0.5 mt-1">
                      <a
                        href="/bpl"
                        role="menuitem"
                        className={`block rounded-lg px-2 py-1.5 text-[13px] font-medium transition-colors ${
                          path === "/bpl" || path.startsWith("/bpl/")
                            ? "bg-slate-100 text-slate-900 font-semibold"
                            : "text-slate-900 hover:bg-slate-100"
                        }`}
                      >
                        BidWar Premier League
                      </a>
                      <a
                        href="/how-to-use"
                        role="menuitem"
                        className={`block rounded-lg px-2 py-1.5 text-[13px] transition-colors ${
                          isAcademyPath
                            ? "bg-slate-100 text-slate-900 font-semibold"
                            : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                        }`}
                      >
                        How to Use BidWar
                      </a>
                      {MORE_NAV_LINKS.map((link) => (
                        <a
                          key={link.label}
                          href={link.href}
                          role="menuitem"
                          onClick={(e) => {
                            if ("sectionId" in link && link.sectionId) {
                              onSectionClick(link.sectionId, e);
                            }
                          }}
                          className={`block rounded-lg px-2 py-1.5 text-[13px] transition-colors ${
                            path === link.href
                              ? "bg-slate-100 text-slate-900 font-semibold"
                              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {link.label}
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="pt-3 mt-3.5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 px-1">
                  <a
                    href={liveFanPagesUrl}
                    target={isExternalFanLink ? "_blank" : undefined}
                    rel={isExternalFanLink ? "noopener noreferrer" : undefined}
                    className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800 transition-colors"
                  >
                    <Radio className="w-3.5 h-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                    <span>Open Live Fan Pages</span>
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  </a>
                  <a href="/contact" className="inline-flex items-center gap-1 hover:text-slate-900 transition font-medium">
                    <span>Contact Tournament Desk</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 ml-auto xl:ml-4">
            <a
              href={liveFanPagesUrl}
              target={isExternalFanLink ? "_blank" : undefined}
              rel={isExternalFanLink ? "noopener noreferrer" : undefined}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-700 px-3 sm:px-3.5 py-1.5 text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-xs transition-colors hover:border-emerald-800 hover:bg-emerald-800 whitespace-nowrap"
              aria-label="Live Fan Pages — open live scores and auction results"
            >
              <Radio className="h-3.5 w-3.5 text-emerald-200 shrink-0" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              <span className="hidden sm:inline">LIVE FAN PAGES</span>
              <span className="inline sm:hidden">LIVE FANS</span>
              <ArrowUpRight className="hidden sm:inline h-3.5 w-3.5 text-emerald-100 shrink-0" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            </a>
            <PublicAuthCta
              variant="navbar"
              primaryColor={colors.primary || undefined}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="ghost-button xl:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg cursor-pointer"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>
      </header>

      {mobileMenuOpen ? (
        <>
          <button
            type="button"
            onClick={closeMobileMenu}
            className="xl:hidden fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[2px]"
            aria-label="Close mobile navigation"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            className="xl:hidden fixed top-0 right-0 bottom-0 z-50 w-[86vw] max-w-sm bg-white text-slate-900 shadow-2xl border-l border-slate-200 p-6 pt-20 overflow-y-auto flex flex-col justify-between"
          >
            <div className="space-y-1">
              <div className="mb-4">
                <PublicAuthCta
                  variant="drawer"
                  onBeforeNavigate={closeMobileMenu}
                  primaryColor={colors.primary || undefined}
                />
              </div>

              <a
                href={liveFanPagesUrl}
                target={isExternalFanLink ? "_blank" : undefined}
                rel={isExternalFanLink ? "noopener noreferrer" : undefined}
                onClick={closeMobileMenu}
                className="mb-3 min-h-11 flex items-center justify-between gap-2 rounded-xl border border-emerald-700 bg-emerald-700 px-4 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-white shadow-xs transition hover:bg-emerald-800"
              >
                <span className="inline-flex items-center gap-2">
                  <Radio className="h-4 w-4 text-emerald-200" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  <span>LIVE FAN PAGES</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-emerald-100" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </a>

              {[
                { label: "Platform", href: "/#offerings", sectionId: "offerings" },
                { label: "Product Tour (7 Screens)", href: "/#auction-screens", sectionId: "auction-screens" },
                { label: "Events & Case Studies", href: "/#tournament-galleries", sectionId: "tournament-galleries" },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={(e) => {
                    onSectionClick(item.sectionId, e);
                  }}
                  className="flex min-h-11 items-center w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-slate-800 hover:text-slate-950 hover:bg-slate-100 transition-colors"
                >
                  {item.label}
                </a>
              ))}

              <div className="rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setMobileSolutionsOpen((prev) => !prev)}
                  className={`flex min-h-11 w-full items-center justify-between px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    isSolutionsPath ? "bg-slate-100 text-slate-900" : "text-slate-800 hover:text-slate-950 hover:bg-slate-100"
                  }`}
                  aria-expanded={mobileSolutionsOpen}
                >
                  <span>Solutions by Sport</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${mobileSolutionsOpen ? "rotate-180" : ""}`}
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                </button>
                {mobileSolutionsOpen ? (
                  <div className="px-2 pb-2 space-y-3 border-b border-slate-100">
                    <div>
                      <p className="px-2 py-1 text-[11px] uppercase tracking-wider text-slate-500 font-mono font-semibold">By Sport</p>
                      {SOLUTION_SPORT_LINKS.map((link) => (
                        <a
                          key={link.href}
                          href={link.href}
                          onClick={closeMobileMenu}
                          className={`block rounded-md px-2 py-2 text-sm transition-colors ${
                            path === link.href
                              ? "bg-slate-100 text-slate-900 font-semibold"
                              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {link.label}
                        </a>
                      ))}
                    </div>
                    <div>
                      <p className="px-2 py-1 text-[11px] uppercase tracking-wider text-slate-500 font-mono font-semibold">Platform</p>
                      {SOLUTION_PLATFORM_LINKS.map((link) => (
                        <a
                          key={link.href}
                          href={link.href}
                          onClick={closeMobileMenu}
                          className={`block rounded-md px-2 py-2 text-sm transition-colors ${
                            path === link.href
                              ? "bg-slate-100 text-slate-900 font-semibold"
                              : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {link.label}
                        </a>
                      ))}
                    </div>
                    <a
                      href="/#offerings"
                      onClick={(e) => onSectionClick("offerings", e)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                    >
                      <span>Explore all modules</span>
                      <ArrowRight className="w-3.5 h-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                    </a>
                  </div>
                ) : null}
              </div>

              {[
                { label: "How It Works & Academy", href: "/how-to-use" },
                { label: "Pricing", href: "/pricing" },
                { label: "BidWar Premier League (BPL)", href: "/bpl" },
                { label: "Blog", href: "/blog" },
                { label: "Organizer Reviews", href: "/#reviews", sectionId: "reviews" },
                { label: "Live Simulator", href: "/#simulator", sectionId: "simulator" },
                { label: "Upcoming Auctions", href: "/upcoming-auctions" },
                { label: "Auction Tips", href: "/auction-tips" },
                { label: "Contact Us", href: "/contact" },
                { label: "FAQs", href: "/#faq", sectionId: "faq" },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={(e) => {
                    if ("sectionId" in item && item.sectionId) {
                      onSectionClick(item.sectionId, e);
                    } else {
                      closeMobileMenu();
                    }
                  }}
                  className={`flex min-h-11 items-center w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                    (item.label === "Blog" && isBlogPath)
                    || (item.label === "Pricing" && isPricingPath)
                    || (item.href === "/how-to-use" && isAcademyPath)
                    || (item.label === "Upcoming Auctions" && isUpcomingPath)
                    || (item.label === "Contact Us" && isContactPath)
                    || (item.label === "Auction Tips" && isAuctionTipsPath)
                      ? "bg-slate-100 text-slate-900"
                      : "text-slate-800 hover:text-slate-950 hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </a>
              ))}
            </div>
            <div className="mt-6 pt-6 border-t border-slate-200">
              <PublicAuthCta
                variant="drawer"
                onBeforeNavigate={closeMobileMenu}
                primaryColor={colors.primary || undefined}
              />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
