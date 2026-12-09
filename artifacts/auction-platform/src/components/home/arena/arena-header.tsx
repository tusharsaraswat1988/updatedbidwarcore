import { useEffect, useRef, useState } from "react";
import { PublicAuthCta } from "@/components/public-auth-cta";
import { BadmintonSportIcon, CricketSportIcon } from "@/components/home/hero-sports-icons";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_PRODUCT_ICONS,
  PUBLIC_UI_ICONS,
} from "@/lib/public-icon-system";
import {
  MORE_NAV_LINKS,
  SOLUTION_PLATFORM_LINKS,
  SOLUTION_SPORT_LINKS,
} from "@/lib/public-site-links";
import {
  ArenaBrandMark,
  BRAND_NAME,
  LIVE_FAN_PAGES_URL,
  scrollToSection,
} from "./arena-shared";

const {
  arrowRight: ArrowRight,
  arrowUpRight: ArrowUpRight,
  chevronDown: ChevronDown,
  close: X,
  liveFanPages: Radio,
  menu: Menu,
} = PUBLIC_UI_ICONS;

export function ArenaHeader({
  onOpenDrawer,
  drawerOpen,
  goAcademy,
}: {
  onOpenDrawer: () => void;
  drawerOpen: boolean;
  goAcademy: () => void;
}) {
  const [productOpen, setProductOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!productOpen) return;
    const onOutsideOrEsc = (event: globalThis.MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") {
          setProductOpen(false);
          triggerRef.current?.focus();
        }
        return;
      }
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProductOpen(false);
      }
    };
    window.addEventListener("keydown", onOutsideOrEsc);
    window.addEventListener("mousedown", onOutsideOrEsc);
    return () => {
      window.removeEventListener("keydown", onOutsideOrEsc);
      window.removeEventListener("mousedown", onOutsideOrEsc);
    };
  }, [productOpen]);

  const productItems = [
    {
      title: "Player Auctions",
      desc: "Live bidding, points purses & operator control",
      icon: PUBLIC_PRODUCT_ICONS.playerAuctions,
      tone: "text-[#F5B82E] bg-[#F5B82E]/10 border-[#F5B82E]/25",
      sectionId: "auction-screens",
      href: "#auction-screens",
    },
    {
      title: "Cricket Scoring",
      desc: "Ball-by-ball live scoring, NRR & standings",
      icon: CricketSportIcon,
      tone: "text-[#00BFA5] bg-[#00BFA5]/10 border-[#00BFA5]/25",
      sectionId: "scoring-showcase",
      href: "#scoring-showcase",
    },
    {
      title: "Badminton Scoring",
      desc: "Multi-court match control, singles & doubles",
      icon: BadmintonSportIcon,
      tone: "text-sky-400 bg-sky-400/10 border-sky-400/25",
      sectionId: "scoring-showcase",
      href: "#scoring-showcase",
    },
    {
      title: "Broadcast & OBS",
      desc: "1080p60 stage LED walls & OBS stream overlays",
      icon: PUBLIC_PRODUCT_ICONS.broadcastObs,
      tone: "text-amber-300 bg-amber-300/10 border-amber-300/25",
      sectionId: "broadcast-obs",
      href: "#broadcast-obs",
    },
  ];

  return (
    <header className="sticky top-0 z-40 min-w-0 border-b border-white/10 bg-[#0B1224]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full min-w-0 max-w-[1440px] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <a
          href="/"
          className="mr-1 flex min-w-0 shrink-0 items-center xl:mr-6"
          aria-label={`${BRAND_NAME} Home`}
        >
          <ArenaBrandMark variant="header" />
        </a>

        {/* Primary Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 text-[13.5px] font-medium text-[#F6F4EF]/80 xl:flex"
        >
          {/* Product Dropdown Navigation */}
          <div ref={dropdownRef} className="relative">
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setProductOpen((v) => !v)}
              aria-expanded={productOpen}
              aria-haspopup="menu"
              aria-label="Open platform and products menu"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-2 whitespace-nowrap transition-colors ${
                productOpen
                  ? "bg-white/10 font-semibold text-white"
                  : "hover:bg-white/8 hover:text-white"
              }`}
            >
              <span>Platform</span>
              <ChevronDown
                className={`h-4 w-4 text-[#F5B82E] transition-transform ${
                  productOpen ? "rotate-180" : ""
                }`}
                strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                aria-hidden="true"
              />
            </button>

            <div
              role="menu"
              aria-label="Platform and sport solutions"
              className={`absolute left-0 top-full z-50 mt-2 w-[min(calc(100vw-2rem),720px)] rounded-2xl border border-white/15 bg-[#151F38] p-5 text-[#F6F4EF] shadow-2xl ${
                productOpen ? "block" : "hidden"
              }`}
            >
              <div className="grid grid-cols-[1.2fr_0.9fr_0.9fr] gap-6">
                <div>
                  <div className="px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F5B82E]">
                    Core Modules
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {productItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <a
                          key={item.title}
                          href={item.href}
                          role="menuitem"
                          onClick={(e) => {
                            setProductOpen(false);
                            scrollToSection(item.sectionId, e);
                          }}
                          className="flex items-start gap-3 rounded-xl border border-transparent p-2.5 transition-colors hover:border-white/10 hover:bg-white/5"
                        >
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${item.tone}`}
                          >
                            <Icon
                              className="h-4 w-4"
                              strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                              aria-hidden="true"
                            />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-white">
                              {item.title}
                            </span>
                            <span className="block text-[11.5px] leading-snug text-slate-300">
                              {item.desc}
                            </span>
                          </span>
                        </a>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                    By Sport
                  </div>
                  <div className="mt-2 space-y-0.5">
                    {SOLUTION_SPORT_LINKS.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        role="menuitem"
                        onClick={() => setProductOpen(false)}
                        className="block rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                    Explore &amp; Guides
                  </div>
                  <div className="mt-2 space-y-0.5">
                    <a
                      href="/bpl"
                      role="menuitem"
                      onClick={() => setProductOpen(false)}
                      className="block rounded-lg px-2 py-1.5 text-[12.5px] font-semibold text-[#F5B82E] transition-colors hover:bg-white/8"
                    >
                      BidWar Premier League
                    </a>
                    <a
                      href="/how-to-use"
                      role="menuitem"
                      onClick={(e) => {
                        e.preventDefault();
                        setProductOpen(false);
                        goAcademy();
                      }}
                      className="block rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                    >
                      How to Use BidWar
                    </a>
                    {SOLUTION_PLATFORM_LINKS.slice(0, 3).map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        role="menuitem"
                        onClick={() => setProductOpen(false)}
                        className="block rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                      >
                        {link.label}
                      </a>
                    ))}
                    {MORE_NAV_LINKS.slice(0, 4).map((link) => (
                      <a
                        key={link.label}
                        href={link.href}
                        role="menuitem"
                        onClick={(e) => {
                          setProductOpen(false);
                          if ("sectionId" in link && link.sectionId) {
                            scrollToSection(link.sectionId, e);
                          }
                        }}
                        className="block rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                      >
                        {link.label}
                      </a>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/10 px-2 pt-3.5 text-xs">
                <a
                  href={LIVE_FAN_PAGES_URL}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#00BFA5] transition-colors hover:text-[#2dd4bf]"
                >
                  <Radio
                    className="h-3.5 w-3.5"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                  <span>Open Live Fan Pages</span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                </a>
                <a
                  href="/contact"
                  onClick={() => setProductOpen(false)}
                  className="inline-flex items-center gap-1 font-medium text-slate-300 transition-colors hover:text-white"
                >
                  <span>Contact Tournament Desk</span>
                  <ArrowRight
                    className="h-3.5 w-3.5"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                </a>
              </div>
            </div>
          </div>

          <a
            href="#multi-sports"
            onClick={(e) => scrollToSection("multi-sports", e)}
            className="rounded-lg px-3 py-2 whitespace-nowrap transition-colors hover:bg-white/8 hover:text-white"
          >
            Sports
          </a>
          <a
            href="#broadcast-obs"
            onClick={(e) => scrollToSection("broadcast-obs", e)}
            className="rounded-lg px-3 py-2 whitespace-nowrap transition-colors hover:bg-white/8 hover:text-white"
          >
            Broadcast &amp; OBS
          </a>
          <a
            href="#reviews"
            onClick={(e) => scrollToSection("reviews", e)}
            className="rounded-lg px-3 py-2 whitespace-nowrap transition-colors hover:bg-white/8 hover:text-white"
          >
            Events
          </a>
          <a
            href="/pricing"
            className="rounded-lg px-3 py-2 whitespace-nowrap transition-colors hover:bg-white/8 hover:text-white"
          >
            Pricing
          </a>
        </nav>

        {/* Right Action Cluster */}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5 xl:ml-4">
          <a
            href={LIVE_FAN_PAGES_URL}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[#00BFA5]/50 bg-[#00BFA5]/15 px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5eead4] whitespace-nowrap transition-colors hover:border-[#00BFA5] hover:bg-[#00BFA5]/25 sm:px-3.5 sm:text-[11px]"
          >
            <Radio
              className="h-3.5 w-3.5 text-[#00BFA5]"
              strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
              aria-hidden="true"
            />
            <span>LIVE FAN PAGES</span>
            <ArrowUpRight
              className="hidden h-3.5 w-3.5 sm:inline-block"
              strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
              aria-hidden="true"
            />
          </a>

          <div className="hidden items-center gap-2 sm:flex">
            <PublicAuthCta variant="homepage" />
          </div>

          <button
            type="button"
            onClick={onOpenDrawer}
            aria-expanded={drawerOpen}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#151F38] text-[#F6F4EF] transition-colors hover:border-white/30 hover:bg-white/10 sm:h-11 sm:w-11 xl:hidden"
            aria-label="Open navigation menu"
          >
            <Menu
              className="h-5 w-5"
              strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </header>
  );
}

export function ArenaMobileDrawer({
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
      className="fixed inset-0 z-50 flex flex-col bg-[#0B1224] text-[#F6F4EF] xl:hidden"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-3.5">
        <ArenaBrandMark variant="header" className="h-8 w-auto object-contain" />
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#151F38] px-3.5 py-2 text-xs font-semibold text-[#F6F4EF]"
          aria-label="Close navigation menu"
        >
          <X
            className="h-4 w-4"
            strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
            aria-hidden="true"
          />
          <span>Close</span>
        </button>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex flex-1 flex-col overflow-y-auto p-5 text-base font-medium"
      >
        <a
          href={LIVE_FAN_PAGES_URL}
          onClick={onClose}
          className="mb-3 flex min-h-12 items-center justify-between rounded-xl border border-[#00BFA5]/50 bg-[#00BFA5]/15 px-4 py-3 text-[#5eead4] transition-colors hover:bg-[#00BFA5]/25"
        >
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em]">
            <Radio
              className="h-4 w-4 text-[#00BFA5]"
              strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
              aria-hidden="true"
            />
            <span>LIVE FAN PAGES</span>
          </span>
          <ArrowUpRight
            className="h-4 w-4"
            strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
            aria-hidden="true"
          />
        </a>

        <div className="mb-4 rounded-xl border border-white/10 bg-[#151F38]/70 p-3">
          <PublicAuthCta variant="drawer" onBeforeNavigate={onClose} />
        </div>

        {(
          [
            { label: "Platform Overview", href: "#offerings", sectionId: "offerings" },
            { label: "Multi-Sports Arena", href: "#multi-sports", sectionId: "multi-sports" },
            { label: "Player Auction Experience", href: "#auction-screens", sectionId: "auction-screens" },
            { label: "Cricket & Badminton Scoring", href: "#scoring-showcase", sectionId: "scoring-showcase" },
            { label: "Broadcast & OBS", href: "#broadcast-obs", sectionId: "broadcast-obs" },
            { label: "Real Events & Reviews", href: "#reviews", sectionId: "reviews" },
            { label: "Pricing & Plans", href: "/pricing" },
            { label: "BidWar Premier League", href: "/bpl" },
            { label: "How to Use BidWar", href: "/how-to-use", action: goAcademy },
            { label: "Blog & Articles", href: "/blog", action: goBlog },
            { label: "Upcoming Auctions", href: "/upcoming-auctions" },
            { label: "Contact Us", href: "/contact", action: goContact },
          ] as const
        ).map((item) => (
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
            className="flex min-h-11 items-center border-b border-white/10 py-3 text-sm font-medium text-[#F6F4EF]/90 transition hover:text-[#F5B82E]"
          >
            {item.label}
          </a>
        ))}

        <button
          type="button"
          onClick={() => setSolutionsOpen((v) => !v)}
          className="flex min-h-11 w-full cursor-pointer items-center justify-between border-b border-white/10 py-3 text-left text-sm font-medium text-[#F6F4EF]/90 transition hover:text-[#F5B82E]"
          aria-expanded={solutionsOpen}
        >
          <span>Solutions by Sport</span>
          <ChevronDown
            className={`h-4 w-4 text-slate-400 transition-transform ${
              solutionsOpen ? "rotate-180" : ""
            }`}
            strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
            aria-hidden="true"
          />
        </button>
        {solutionsOpen ? (
          <div className="border-b border-white/10 pb-3 pt-1 text-sm">
            {[...SOLUTION_SPORT_LINKS, ...SOLUTION_PLATFORM_LINKS].map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={onClose}
                className="block py-2 pl-2 text-slate-300 transition hover:text-white"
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
