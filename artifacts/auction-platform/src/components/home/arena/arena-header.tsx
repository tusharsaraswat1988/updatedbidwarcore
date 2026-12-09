import { useEffect, useRef, useState } from "react";
import { PublicAuthCta } from "@/components/public-auth-cta";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_NAV_ICONS,
  PUBLIC_SPORT_ICONS,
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
  liveFanPages: RadioTower,
  menu: Menu,
  tournament: LayoutGrid,
} = PUBLIC_UI_ICONS;

function sportLinkIcon(href: string) {
  if (href.includes("cricket")) return PUBLIC_SPORT_ICONS.cricket;
  if (href.includes("football")) return PUBLIC_SPORT_ICONS.football;
  if (href.includes("kabaddi")) return PUBLIC_SPORT_ICONS.kabaddi;
  if (href.includes("basketball")) return PUBLIC_SPORT_ICONS.basketball;
  if (href.includes("badminton")) return PUBLIC_SPORT_ICONS.badminton;
  if (href.includes("volleyball")) return PUBLIC_SPORT_ICONS.volleyball;
  if (href.includes("esports")) return PUBLIC_SPORT_ICONS.esports;
  return PUBLIC_NAV_ICONS.businessLeague;
}

function guideLinkIcon(label: string) {
  const lower = label.toLowerCase();
  if (lower.includes("client")) return PUBLIC_NAV_ICONS.ourClients;
  if (lower.includes("blog")) return PUBLIC_NAV_ICONS.blog;
  if (lower.includes("review")) return PUBLIC_NAV_ICONS.communications;
  if (lower.includes("upcoming")) return PUBLIC_NAV_ICONS.fanPages;
  if (lower.includes("tip") || lower.includes("faq")) return PUBLIC_NAV_ICONS.howToUse;
  return PUBLIC_NAV_ICONS.playerAuctions;
}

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
      desc: "Operator control, Team Build, Fan Pages & WhatsApp",
      icon: PUBLIC_NAV_ICONS.playerAuctions,
      hoverTone: "group-hover:text-[#F5B82E]",
      sectionId: "auction-screens",
      href: "#auction-screens",
    },
    {
      title: "Cricket Scoring",
      desc: "Ball-by-ball live scoring, scorecards & NRR standings",
      icon: PUBLIC_NAV_ICONS.cricketScoring,
      hoverTone: "group-hover:text-[#00BFA5]",
      sectionId: "scoring-showcase",
      href: "#scoring-showcase",
    },
    {
      title: "Badminton Scoring",
      desc: "Multi-court match operations, singles & doubles",
      icon: PUBLIC_NAV_ICONS.badmintonScoring,
      hoverTone: "group-hover:text-[#00BFA5]",
      sectionId: "scoring-showcase",
      href: "#scoring-showcase",
    },
    {
      title: "Broadcast & OBS",
      desc: "Venue LED walls & OBS overlays for livestreams",
      icon: PUBLIC_NAV_ICONS.broadcastObs,
      hoverTone: "group-hover:text-[#F5B82E]",
      sectionId: "simulator",
      href: "#simulator",
    },
  ];

  return (
    <header className="sticky top-0 z-40 min-w-0 border-b border-white/10 bg-[#0B1224]/95 backdrop-blur-md">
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
          className="hidden items-center gap-1 text-[13.5px] font-medium text-[#F6F4EF]/85 xl:flex"
        >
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
                className={`h-[18px] w-[18px] text-slate-400 transition-transform ${
                  productOpen ? "rotate-180 text-[#F5B82E]" : ""
                }`}
                strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                aria-hidden="true"
              />
            </button>

            <div
              role="menu"
              aria-label="Platform and sport solutions"
              className={`absolute left-0 top-full z-50 mt-2 w-[min(calc(100vw-2rem),740px)] rounded-xl border border-white/15 bg-[#151F38] p-5 text-[#F6F4EF] shadow-2xl ${
                productOpen ? "block" : "hidden"
              }`}
            >
              <div className="grid grid-cols-[1.2fr_0.9fr_0.95fr] gap-6">
                <div>
                  <div className="px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F5B82E]">
                    Core Modules
                  </div>
                  <div className="mt-2 space-y-1">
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
                          className="group flex items-start gap-3 rounded-lg border border-transparent p-2.5 transition-colors hover:border-white/10 hover:bg-white/5"
                        >
                          <Icon
                            className={`mt-0.5 h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors ${item.hoverTone}`}
                            strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                            aria-hidden="true"
                          />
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
                    {SOLUTION_SPORT_LINKS.map((link) => {
                      const Icon = sportLinkIcon(link.href);
                      return (
                        <a
                          key={link.href}
                          href={link.href}
                          role="menuitem"
                          onClick={() => setProductOpen(false)}
                          className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                        >
                          <Icon
                            className="h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors group-hover:text-[#F5B82E]"
                            strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                            aria-hidden="true"
                          />
                          <span>{link.label}</span>
                        </a>
                      );
                    })}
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
                      className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] font-semibold text-[#F5B82E] transition-colors hover:bg-white/8"
                    >
                      <PUBLIC_NAV_ICONS.badmintonScoring
                        className="h-[18px] w-[18px] shrink-0 text-[#F5B82E]"
                        strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                        aria-hidden="true"
                      />
                      <span>BidWar Premier League</span>
                    </a>
                    <a
                      href="/how-to-use"
                      role="menuitem"
                      onClick={(e) => {
                        e.preventDefault();
                        setProductOpen(false);
                        goAcademy();
                      }}
                      className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                    >
                      <PUBLIC_NAV_ICONS.howToUse
                        className="h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors group-hover:text-[#00BFA5]"
                        strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                        aria-hidden="true"
                      />
                      <span>How to Use BidWar</span>
                    </a>
                    {SOLUTION_PLATFORM_LINKS.slice(0, 3).map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        role="menuitem"
                        onClick={() => setProductOpen(false)}
                        className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                      >
                        <LayoutGrid
                          className="h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors group-hover:text-[#F5B82E]"
                          strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                          aria-hidden="true"
                        />
                        <span>{link.label}</span>
                      </a>
                    ))}
                    {MORE_NAV_LINKS.slice(0, 4).map((link) => {
                      const Icon = guideLinkIcon(link.label);
                      return (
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
                          className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] text-slate-200 transition-colors hover:bg-white/8 hover:text-white"
                        >
                          <Icon
                            className="h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors group-hover:text-[#00BFA5]"
                            strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                            aria-hidden="true"
                          />
                          <span>{link.label}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/10 px-2 pt-3.5 text-xs">
                <a
                  href={LIVE_FAN_PAGES_URL}
                  className="inline-flex items-center gap-2 font-semibold text-[#00BFA5] transition-colors hover:text-[#2dd4bf]"
                >
                  <RadioTower
                    className="h-[18px] w-[18px]"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                  <span>Open Live Fan Pages</span>
                  <ArrowUpRight
                    className="h-4 w-4"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                </a>
                <a
                  href="/contact"
                  onClick={() => setProductOpen(false)}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-300 transition-colors hover:text-white"
                >
                  <span>Contact Tournament Desk</span>
                  <ArrowRight
                    className="h-4 w-4"
                    strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                    aria-hidden="true"
                  />
                </a>
              </div>
            </div>
          </div>

          <a
            href="#auction-screens"
            onClick={(e) => scrollToSection("auction-screens", e)}
            className="rounded-lg px-3 py-2 whitespace-nowrap transition-colors hover:bg-white/8 hover:text-white"
          >
            Auctions
          </a>
          <a
            href="#scoring-showcase"
            onClick={(e) => scrollToSection("scoring-showcase", e)}
            className="rounded-lg px-3 py-2 whitespace-nowrap transition-colors hover:bg-white/8 hover:text-white"
          >
            Scoring
          </a>
          <a
            href="#simulator"
            onClick={(e) => scrollToSection("simulator", e)}
            className="rounded-lg px-3 py-2 whitespace-nowrap transition-colors hover:bg-white/8 hover:text-white"
          >
            Simulators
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
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#00BFA5]/50 bg-[#00BFA5]/12 px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#5eead4] whitespace-nowrap transition-colors hover:border-[#00BFA5] hover:bg-[#00BFA5]/22 sm:px-3.5 sm:text-[11px]"
          >
            <RadioTower
              className="h-[18px] w-[18px] text-[#00BFA5]"
              strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
              aria-hidden="true"
            />
            <span>LIVE FAN PAGES</span>
            <ArrowUpRight
              className="hidden h-4 w-4 sm:inline-block"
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
          className="mb-3 flex min-h-12 items-center justify-between rounded-lg border border-[#00BFA5]/50 bg-[#00BFA5]/12 px-4 py-3 text-[#5eead4] transition-colors hover:bg-[#00BFA5]/22"
        >
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em]">
            <RadioTower
              className="h-[18px] w-[18px] text-[#00BFA5]"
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

        <div className="mb-4 rounded-lg border border-white/10 bg-[#151F38]/70 p-3">
          <PublicAuthCta variant="drawer" onBeforeNavigate={onClose} />
        </div>

        {(
          [
            { label: "Organisations & Partners", href: "#our-clients", sectionId: "our-clients" },
            { label: "Four Built-in Pillars", href: "#offerings", sectionId: "offerings" },
            { label: "Complete Auction Experience", href: "#auction-screens", sectionId: "auction-screens" },
            { label: "Complete Scoring Experience", href: "#scoring-showcase", sectionId: "scoring-showcase" },
            { label: "Interactive Simulators", href: "#simulator", sectionId: "simulator" },
            { label: "Real Tournaments & Reviews", href: "#reviews", sectionId: "reviews" },
            { label: "Pricing & Plans", href: "/pricing" },
            { label: "BidWar Premier League", href: "/bpl" },
            { label: "How to Use BidWar", href: "/how-to-use", action: goAcademy },
            { label: "Blog & Articles", href: "/blog", action: goBlog },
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
            className={`h-[18px] w-[18px] text-slate-400 transition-transform ${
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
