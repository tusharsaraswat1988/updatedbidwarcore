import { useEffect, useState, type FormEvent } from "react";
import {
  OrganizerVideoReviews,
  type OrganizerReview,
} from "@/components/home/organizer-video-reviews";
import type { LightboxItem } from "@/components/home/photo-lightbox";
import { PublicAuthCta } from "@/components/public-auth-cta";
import {
  PUBLIC_ICON_STROKE_WIDTH,
  PUBLIC_SOCIAL_ICONS,
  PUBLIC_UI_ICONS,
  type PublicSocialBrandKey,
} from "@/lib/public-icon-system";
import {
  SITE_CONTACT,
  SITE_SOCIAL,
  SITE_SOCIAL_PLACEHOLDERS,
  waMeUrl,
} from "@/lib/public-site-links";
import {
  ArenaBrandMark,
  BRAND_NAME,
  DEMO_WA_MESSAGE,
  LIVE_FAN_PAGES_URL,
  scrollToSection,
} from "./arena-shared";

const {
  arrowRight: ArrowRight,
  close: X,
  fullscreen: Maximize2,
  location: MapPin,
  mail: Mail,
  phone: Phone,
} = PUBLIC_UI_ICONS;

const REAL_EVENT_PHOTOS: LightboxItem[] = [
  {
    src: "/assets/evidence/vnbl-chhavi-gera-bidding.webp",
    title: "VNBL 3.0 Women's Edition — Live Stage Bidding",
    tag: "Varanasi · Badminton",
    location: "Hotel Bliss, Varanasi",
    description: "Real auctioneer stage with synchronized dual LED screens running BidWar live.",
    alt: "Live player bidding on stage at Vyapari Network Badminton League Women's Edition",
  },
  {
    src: "/assets/evidence/vnbl-stage-team-group.webp",
    title: "VNBL Franchise Owners & Organising Committee",
    tag: "Varanasi · 6 Franchises",
    location: "Hotel Bliss, Varanasi",
    description: "78 players auctioned cleanly across 6 franchises with mobile owner bidding.",
    alt: "Franchise owners and tournament committee on stage at VNBL auction",
  },
  {
    src: "/assets/evidence/real-stage-auction-vnbl.webp",
    title: "Marquee Player Reveal on Main Stage LED",
    tag: "VNBL 3.0 Men's",
    location: "Varanasi, UP",
    description: "High-visibility player cards and live bid ticker driving auditorium excitement.",
    alt: "Auctioneer presenting marquee player on giant venue LED wall at VNBL 3.0",
  },
  {
    src: "/assets/evidence/vnbl-audience-stage-purse.webp",
    title: "Packed Auditorium & Live 6-Team Purse Matrix",
    tag: "Live Telemetry",
    location: "Varanasi, UP",
    description: "Audience and franchise tables watching live remaining purses and max-bid limits.",
    alt: "Packed audience watching team purse wall at VNBL auction",
  },
  {
    src: "/assets/evidence/real-auction-laptop-vncl.webp",
    title: "VNCL Premier League 2026 — Live Operator Desk",
    tag: "Cricket · 2026",
    location: "Varanasi, UP",
    description: "Real on-ground operator screen during live cricket franchise bidding.",
    alt: "Actual laptop showing VNCL Premier League 2026 live auction on BidWar",
  },
];

export function ArenaEventsAndTestimonials({
  onOpenLightbox,
  onPlayVideo,
}: {
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  onPlayVideo: (review: OrganizerReview) => void;
}) {
  return (
    <section
      id="events-testimonials"
      className="arena-surface-warm relative border-b border-slate-300/70 pt-14 pb-6 sm:pt-20 scroll-mt-20"
    >
      <div className="mx-auto max-w-7xl px-5">
        <div className="mb-8 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A6700]">
              07 · Real Tournament Gallery &amp; Organiser Feedback
            </p>
            <h2 className="text-display-lg mt-2 text-[#0B1224]">
              Real Tournaments. Real Stages.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-slate-600">
            Unfiltered photography from BidWar-powered venues in Varanasi, Lucknow, and Kanpur alongside verified organizer feedback.
          </p>
        </div>

        {/* Editorial Rectangular Event Gallery */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          {REAL_EVENT_PHOTOS.map((photo, idx) => {
            const span = idx < 2 ? "lg:col-span-6" : "lg:col-span-4";
            return (
              <button
                key={photo.title}
                type="button"
                onClick={() => onOpenLightbox(REAL_EVENT_PHOTOS, idx)}
                className={`group relative flex min-h-[235px] cursor-pointer flex-col justify-end overflow-hidden rounded-xl border border-slate-300/80 bg-[#0B1224] text-left shadow-md ${span}`}
              >
                <img
                  src={photo.src}
                  alt={photo.alt || photo.title}
                  width={800}
                  height={520}
                  loading="lazy"
                  decoding="async"
                  className="arena-zoom-media absolute inset-0 h-full w-full object-cover object-top"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1224] via-[#0B1224]/35 to-transparent"
                />
                <div className="relative z-10 flex items-end justify-between gap-3 p-4 sm:p-5">
                  <div className="min-w-0">
                    <span className="inline-block rounded-md border border-[#F5B82E]/40 bg-[#0B1224]/88 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-[#F5B82E]">
                      {photo.tag}
                    </span>
                    <h3 className="mt-1.5 text-sm font-bold text-white sm:text-base">
                      {photo.title}
                    </h3>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-[#0B1224]/80 text-white transition group-hover:bg-[#F5B82E] group-hover:text-[#0B1224]">
                    <Maximize2 className="h-3.5 w-3.5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Verified Organiser Testimonials */}
      <div className="[&>section]:!border-y-0 [&>section]:!bg-transparent [&>section]:!py-12">
        <OrganizerVideoReviews variant="light" onPlayVideo={onPlayVideo} />
      </div>
    </section>
  );
}

export function ArenaFinalCta({
  goSignup,
  onOpenContactDrawer,
}: {
  goSignup: () => void;
  onOpenContactDrawer: () => void;
}) {
  return (
    <section
      id="get-started"
      aria-label="Get started with BidWar"
      className="arena-surface-midnight relative overflow-hidden border-b border-white/10 py-14 sm:py-20"
    >
      <div className="relative z-10 mx-auto max-w-7xl px-5">
        <div className="relative overflow-hidden rounded-xl border border-[#F5B82E]/30 bg-[#0B1224] p-7 shadow-2xl sm:p-12 lg:p-14">
          <img
            src="/assets/arena/broadcast-obs-banner.webp"
            alt=""
            width={1280}
            height={720}
            loading="lazy"
            decoding="async"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-22"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B1224] via-[#0B1224]/92 to-[#0B1224]/75"
          />

          <div className="relative z-10 flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B82E]">
                08 · Free 2-Team Trial · One-Time Per-Tournament License
              </p>
              <h2 className="text-display-lg mt-3 text-white">
                Your Next Tournament Starts Here.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Bring your auctions, scoring and tournament operations together with BIDWAR.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
                <a
                  href={`mailto:${SITE_CONTACT.email}`}
                  className="inline-flex items-center gap-1.5 transition hover:text-white"
                >
                  <Mail className="h-4 w-4 text-[#F5B82E]" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  <span>{SITE_CONTACT.email}</span>
                </a>
                <a
                  href={waMeUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 transition hover:text-white"
                >
                  <Phone className="h-4 w-4 text-[#00BFA5]" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                  <span>{SITE_CONTACT.phoneDisplay}</span>
                </a>
                <a href="/pricing" className="font-semibold text-[#F5B82E] hover:underline">
                  View Pricing →
                </a>
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col">
              <a
                href="/organizer?tab=signup"
                onClick={(e) => {
                  e.preventDefault();
                  goSignup();
                }}
                className="arena-btn-gold inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-7 py-3.5 text-sm"
              >
                <span>Create a Free Tournament</span>
                <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
              </a>
              <div className="flex flex-wrap gap-2.5">
                <a
                  href={waMeUrl(DEMO_WA_MESSAGE)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="arena-btn-ghost-dark inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-lg px-5 py-2.5 text-xs"
                >
                  Book a Demo
                </a>
                <button
                  type="button"
                  onClick={onOpenContactDrawer}
                  className="arena-btn-ghost-dark inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-lg px-5 py-2.5 text-xs"
                >
                  Request Callback
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function SocialMark({ label }: { label: PublicSocialBrandKey }) {
  const BrandIcon = PUBLIC_SOCIAL_ICONS[label];
  return <BrandIcon className="h-4 w-4" aria-hidden />;
}

export function ArenaFooter() {
  type FooterItem = { label: string; href?: string; surfaceIndex?: number };
  const cols: Array<{ h: string; items: FooterItem[] }> = [
    {
      h: "Platform & Modules",
      items: [
        { label: "Auction Control", href: "#auction-screens", surfaceIndex: 0 },
        { label: "Team Build", href: "#auction-screens", surfaceIndex: 1 },
        { label: "Fan Pages", href: "#auction-screens", surfaceIndex: 2 },
        { label: "WhatsApp Communications", href: "#auction-screens", surfaceIndex: 3 },
        { label: "Reports & Exports", href: "#auction-screens", surfaceIndex: 4 },
        { label: "Scoring Experience", href: "#scoring-showcase" },
      ],
    },
    {
      h: "Sports Solutions",
      items: [
        { label: "Cricket Auctions", href: "/cricket-auction-software" },
        { label: "Badminton Scoring", href: "/badminton-scoring-software" },
        { label: "Badminton Auctions", href: "/badminton-auction-platform" },
        { label: "Football Draft", href: "/football-player-auction" },
        { label: "Kabaddi Platform", href: "/kabaddi-auction-platform" },
        { label: "Business League", href: "/business-league-auction" },
      ],
    },
    {
      h: "Resources & Live",
      items: [
        { label: "Live Fan Pages", href: LIVE_FAN_PAGES_URL },
        { label: "BidWar Premier League", href: "/bpl" },
        { label: "How to Use BidWar", href: "/how-to-use" },
        { label: "Blog & Guides", href: "/blog" },
        { label: "Organisations & Partners", href: "#our-clients" },
        { label: "Interactive Simulators", href: "#simulator" },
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
    <footer className="bw-broadcast-dark arena-surface-navy bg-[#0B1224] pt-14 text-slate-300">
      <div className="mx-auto max-w-7xl px-5 pb-12">
        <div className="grid gap-10 lg:grid-cols-[1.35fr_2fr]">
          <div>
            <a href="/" className="flex items-center gap-2" aria-label={`${BRAND_NAME} Home`}>
              <ArenaBrandMark variant="footer" loading="lazy" />
            </a>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-300">
              India&rsquo;s platform for player auctions, cricket and badminton live scoring, stage LEDs, and OBS broadcast overlays. Team owners bid in virtual points — not money.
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
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#151F38] text-slate-200 transition hover:border-[#F5B82E] hover:text-[#F5B82E]"
                    >
                      <SocialMark label={label} />
                    </a>
                  );
                }
                return (
                  <span
                    key={label}
                    title={placeholderSocial.has(label) ? "Coming soon" : undefined}
                    className="flex h-10 w-10 cursor-default items-center justify-center rounded-lg border border-white/10 bg-[#151F38]/50 text-slate-500 opacity-50"
                    aria-disabled="true"
                    aria-label={label === "TW" ? "X, coming soon" : undefined}
                  >
                    <SocialMark label={label} />
                  </span>
                );
              })}
            </div>

            <div className="mt-6 space-y-1.5 text-xs text-slate-300">
              <a
                href={`mailto:${SITE_CONTACT.email}`}
                className="inline-flex items-center gap-2 hover:text-white transition"
              >
                <Mail className="h-4 w-4 text-[#F5B82E]" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                <span>{SITE_CONTACT.email}</span>
              </a>
              <br />
              <a
                href={waMeUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 hover:text-white transition"
              >
                <Phone className="h-4 w-4 text-[#00BFA5]" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                <span>{SITE_CONTACT.phoneDisplay}</span>
              </a>
              <p className="flex items-start gap-2 text-slate-400">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
                <span>{SITE_CONTACT.addressLine}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            {cols.map((c) => (
              <div key={c.h}>
                <div className="mb-3.5 break-words font-mono text-[11px] font-bold uppercase leading-snug tracking-[0.14em] text-[#F5B82E]">
                  {c.h}
                </div>
                <ul className="space-y-2.5 break-words text-xs text-slate-300 sm:text-sm">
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
                          className="transition hover:text-white"
                        >
                          {i.label}
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 bg-[#070C18]">
        <div className="mx-auto max-w-7xl px-5 py-4 text-xs leading-relaxed text-slate-400">
          Bidding on BidWar uses a virtual <strong className="text-white">points purse</strong> only. Players are not bought or sold for money through the platform. BidWar provides sports auction and scoring software and is not responsible for how organizers run tournament fees or internal arrangements outside BidWar.
        </div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 pt-5 pb-8 md:pb-16 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">
          <div>
            © {new Date().getFullYear()} BidWar Technologies · Made in India · Operated by{" "}
            {SITE_CONTACT.billingEntity}
          </div>
          <div className="flex flex-wrap gap-4">
            <a href="/legal/privacy" className="transition hover:text-white">
              Privacy Policy
            </a>
            <a href="/legal/terms" className="transition hover:text-white">
              Terms &amp; Conditions
            </a>
            <a href="/legal/refund" className="transition hover:text-white">
              Refund Policy
            </a>
            <a
              href="/legal"
              className="transition hover:text-white"
              title={`GSTIN ${SITE_CONTACT.gstin}`}
            >
              GST Info
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function ArenaContactDrawer({ onClose }: { onClose: () => void }) {
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const name = String(fd.get("name") || "").trim();
    const mobile = String(fd.get("mobile") || "").trim();
    const email = String(fd.get("email") || "").trim();
    const sport = String(fd.get("sport") || "").trim();
    const teams = String(fd.get("teams") || "").trim();
    const message = String(fd.get("message") || "").trim();
    if (name.length < 2) {
      setFormError("Enter your name before requesting a consultation.");
      return;
    }
    const text = [
      "Hi, I want a live BidWar demo for my sports tournament.",
      name && `Name: ${name}`,
      mobile && `Mobile: ${mobile}`,
      email && `Email: ${email}`,
      sport && `Sport: ${sport}`,
      teams && `Teams: ${teams}`,
      message && `Details: ${message}`,
    ]
      .filter(Boolean)
      .join("\n");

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
          sport,
          teamCount: teams,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        emailDelivered?: boolean;
      } | null;
      if (!response.ok || data?.emailDelivered === false) {
        setFormError(
          "The request email could not be sent. WhatsApp is opening with the same details.",
        );
      } else {
        setFormSuccess(
          "Consultation request sent. WhatsApp is also opening for immediate follow-up.",
        );
        form.reset();
      }
    } catch {
      setFormError(
        "The request email could not be sent. WhatsApp is opening with the same details.",
      );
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

  const inputCls =
    "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B1224] focus:outline-none";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Book a demo form"
      className="fixed inset-0 z-50 flex justify-end"
    >
      <button
        type="button"
        aria-label="Close contact drawer"
        onClick={onClose}
        className="absolute inset-0 bg-[#0B1224]/75 backdrop-blur-xs"
      />
      <div className="relative flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-slate-200 bg-[#F6F4EF] p-6 text-[#0B1224] shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-300 pb-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Tournament Desk
            </p>
            <h3 className="text-2xl font-extrabold text-[#0B1224]">Book a Live Demo</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0B1224]"
            aria-label="Close"
          >
            <X className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-3.5">
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Your Name *
            </span>
            <input name="name" required className={inputCls} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Mobile *
            </span>
            <input name="mobile" type="tel" required className={inputCls} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Email *
            </span>
            <input name="email" type="email" required className={inputCls} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Primary Sport
              </span>
              <select name="sport" className={inputCls}>
                <option value="">Select…</option>
                {[
                  "Cricket",
                  "Badminton",
                  "Football",
                  "Kabaddi",
                  "Basketball",
                  "Volleyball",
                  "Corporate League",
                ].map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Teams
              </span>
              <input name="teams" type="number" placeholder="e.g. 8" className={inputCls} />
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Tournament Details
            </span>
            <textarea name="message" rows={3} className={inputCls} />
          </label>
          <button
            type="submit"
            disabled={sending}
            className="arena-btn-gold inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg py-3 text-xs disabled:opacity-70"
          >
            <span>{sending ? "Sending…" : "Request Live Consultation"}</span>
            {!sending && (
              <ArrowRight className="h-4 w-4" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
            )}
          </button>
          {formError ? (
            <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {formError}
            </p>
          ) : null}
          {formSuccess ? (
            <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
              {formSuccess}
            </p>
          ) : null}
        </form>
      </div>
    </div>
  );
}
