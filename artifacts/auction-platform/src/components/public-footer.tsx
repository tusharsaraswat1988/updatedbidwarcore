import { Mail, Phone, Globe } from "lucide-react";
import { PUBLIC_ICON_STROKE_WIDTH, PUBLIC_SOCIAL_ICONS } from "@/lib/public-icon-system";
import { getBrandLogoAlt, getBrandWordmarkSrc, getPublicBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import { usePublicBranding } from "@/lib/initial-data/use-public-branding";
import { useLiveFanPagesUrl } from "@/lib/initial-data/use-live-fan-pages-url";
import { BrandLogoImage } from "@/components/brand-logo-image";
import { PublicAuthCta } from "@/components/public-auth-cta";
import { LEGAL_LINKS, SITE_CONTACT, SITE_SOCIAL, waMeUrl } from "@/lib/public-site-links";

const landingFooterPreset = getBrandSurfacePreset("landing-footer");

type FooterItem = { label: string; href?: string };

const LIVE_FAN_PAGES_SENTINEL = "__LIVE_FAN_PAGES__";

const FOOTER_COLUMNS: Array<{ h: string; items: FooterItem[] }> = [
  {
    h: "Platform",
    items: [
      { label: "Live Fan Pages", href: LIVE_FAN_PAGES_SENTINEL },
      { label: "Auction Screens", href: "/#auction-screens" },
      { label: "Tournament Galleries", href: "/#tournament-galleries" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    h: "Solutions",
    items: [
      { label: "Cricket Auctions", href: "/cricket-auction-software" },
      { label: "Badminton Scoring", href: "/badminton-scoring-software" },
      { label: "Football Draft", href: "/football-player-auction" },
      { label: "Corporate Leagues", href: "/business-league-auction" },
    ],
  },
  {
    h: "Resources",
    items: [
      { label: "How to Use BidWar", href: "/how-to-use" },
      { label: "Blog", href: "/blog" },
      { label: "Organizer Reviews", href: "/#reviews" },
      { label: "Upcoming Auctions", href: "/upcoming-auctions" },
    ],
  },
  {
    h: "Company",
    items: [
      { label: "Contact", href: "/contact" },
      { label: "auth-cta" },
    ],
  },
];

/**
 * Single shared footer for every public page (home, blog, academy, pricing,
 * solutions, contact, legal). Uses the dark footer band (`.bw-broadcast-dark`)
 * with centralized Simple Icons social marks and Lucide UI icons.
 */
export function PublicFooter() {
  const { brandName, iconVersion, logos } = usePublicBranding();
  const liveFanPagesUrl = useLiveFanPagesUrl();
  const logoAlt = getBrandLogoAlt(brandName);
  const adminWordmark = getBrandWordmarkSrc(logos, landingFooterPreset.logoOrder);
  const logoSrc =
    adminWordmark || getPublicBrandLogoSrc(landingFooterPreset.logoOrder, iconVersion);

  return (
    <footer className="bw-broadcast-dark border-t border-slate-800 bg-[#0F172A] pt-16 text-slate-300">
      <div className="mx-auto max-w-7xl px-5 pb-10">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_2fr]">
          <div>
            <a href="/" className="flex items-center gap-2" aria-label={`${brandName} Home`}>
              <BrandLogoImage
                src={logoSrc}
                alt={logoAlt}
                className="h-10 w-auto max-w-[168px] object-contain object-left"
                width={168}
                height={40}
                loading="lazy"
                fallback={
                  <span className="font-display text-2xl tracking-wider" role="img" aria-label={logoAlt}>
                    BidWar<span className="text-primary">.in</span>
                  </span>
                }
              />
            </a>
            <p className="mt-4 max-w-sm text-sm text-slate-300">
              India&rsquo;s auction-first platform for live sports player auctions. Team owners bid in
              points — not money. From street leagues to state finals — from auction to champion.
            </p>
            <div className="mt-6 flex gap-2">
              {SITE_SOCIAL.map((social) => {
                const Icon = PUBLIC_SOCIAL_ICONS[social.name as keyof typeof PUBLIC_SOCIAL_ICONS];
                return (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${brandName} on ${social.name}`}
                    className="ghost-button ghost-button-hover flex h-9 w-9 items-center justify-center rounded-md"
                  >
                    {Icon ? <Icon className="h-4 w-4" aria-hidden /> : social.label}
                  </a>
                );
              })}
            </div>
            <div className="mt-6 space-y-2 text-xs text-slate-300">
              <a href={`mailto:${SITE_CONTACT.email}`} className="flex items-center gap-2 hover:text-white">
                <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" /> {SITE_CONTACT.email}
              </a>
              <a href={waMeUrl()} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-white">
                <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" /> {SITE_CONTACT.phoneDisplay}
              </a>
              <a href={SITE_CONTACT.website} className="flex items-center gap-2 hover:text-white">
                <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" /> {SITE_CONTACT.websiteLabel}
              </a>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {FOOTER_COLUMNS.map((c) => (
              <div key={c.h}>
                <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{c.h}</div>
                <ul className="space-y-2 text-sm text-slate-300">
                  {c.items.map((i) => {
                    const resolvedHref =
                      i.href === LIVE_FAN_PAGES_SENTINEL ? liveFanPagesUrl : i.href;
                    const isExternal = Boolean(resolvedHref?.startsWith("http"));
                    return (
                      <li key={i.label}>
                        {i.label === "auth-cta" ? (
                          <PublicAuthCta variant="footer-link" />
                        ) : resolvedHref ? (
                          <a
                            href={resolvedHref}
                            target={isExternal ? "_blank" : undefined}
                            rel={isExternal ? "noopener noreferrer" : undefined}
                            className="hover:text-white"
                          >
                            {i.label}
                          </a>
                        ) : (
                          <span className="cursor-default opacity-60" title="Coming soon">{i.label}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t border-slate-800">
        <div className="mx-auto max-w-7xl px-5 py-4 text-xs leading-relaxed text-slate-300">
          Bidding on BidWar uses a virtual <strong className="text-white">points purse</strong> only.
          Players are not bought or sold for money through the platform. BidWar provides auction software
          and is not responsible for how organizers run tournament fees, settlements, or other internal
          arrangements outside BidWar.
        </div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-5 py-5 text-[11px] uppercase tracking-[0.2em] text-slate-400">
          <div>© {new Date().getFullYear()} {brandName} · Made in India · Operated by {SITE_CONTACT.billingEntity}</div>
          <div className="flex gap-5">
            {LEGAL_LINKS.slice(1).map((l) => (
              <a key={l.href} href={l.href} className="hover:text-white">{l.label.replace(" Policy", "").replace(" & Conditions", "")}</a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
