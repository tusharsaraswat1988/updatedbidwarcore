import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { MotionConfig } from "framer-motion";
import { HomeSchemaMarkup } from "@/components/schema-markup";
import { ScrollToTopButton, scrollPageToTop, useScrolledPast } from "@/components/scroll-to-top-button";
import { stickyContentOffsetPx } from "@/lib/home-mobile-chrome";
import { PUBLIC_ICON_STROKE_WIDTH, PUBLIC_UI_ICONS } from "@/lib/public-icon-system";
import { VideoModal, type VideoModalProps } from "@/components/home/video-modal";
import { PhotoLightbox, type LightboxItem } from "@/components/home/photo-lightbox";
import type { OrganizerReview } from "@/components/home/organizer-video-reviews";
import { TalkToUsWidget } from "@/components/home/talk-to-us-widget";
import { ArenaHeader, ArenaMobileDrawer } from "@/components/home/arena/arena-header";
import { ArenaHero } from "@/components/home/arena/arena-hero";
import {
  ArenaPlatformOverview,
  ArenaTrustStrip,
} from "@/components/home/arena/arena-trust-and-platform";
import { ArenaMultiSportsGallery } from "@/components/home/arena/arena-multisports-gallery";
import {
  ArenaBroadcastShowcase,
  ArenaPlayerAuctionExperience,
  ArenaScoringShowcase,
} from "@/components/home/arena/arena-product-experiences";
import {
  ArenaContactDrawer,
  ArenaEventsAndTestimonials,
  ArenaFinalCta,
  ArenaFooter,
} from "@/components/home/arena/arena-events-cta-footer";

const {
  arrowRight: ArrowRight,
  arrowUp: ArrowUp,
  demoMessage: MessageSquare,
} = PUBLIC_UI_ICONS;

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
      root.style.setProperty(
        "--bw-sticky-cta-offset",
        `${stickyContentOffsetPx(height, desktop)}px`,
      );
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
    <MotionConfig reducedMotion="user">
      <HomeSchemaMarkup />
      <div className="lovable-home bw-home-light bw-arena-home has-mobile-sticky-cta min-h-screen min-w-0 max-w-full overflow-x-clip text-foreground bg-stage">
        <ArenaHeader
          onOpenDrawer={() => setDrawerOpen(true)}
          drawerOpen={drawerOpen}
          goAcademy={goAcademy}
        />
        {drawerOpen && (
          <ArenaMobileDrawer
            onClose={() => setDrawerOpen(false)}
            goBlog={goBlog}
            goAcademy={goAcademy}
            goContact={goContact}
          />
        )}

        <main className="min-w-0 max-w-full">
          {/* 01. Cinematic Hero — The Arena */}
          <ArenaHero goSignup={goSignup} />

          {/* 02. Trust Strip — Verified Event Stats & Actual Partners */}
          <ArenaTrustStrip />

          {/* 03. Platform Overview — Four Distinct Visual Experiences */}
          <ArenaPlatformOverview />

          {/* 04. Multi-Sports Gallery — Image-Led Sporting Experiences */}
          <ArenaMultiSportsGallery />

          {/* 05. Player Auction Experience — Full-Width Stage & Authentic UI */}
          <ArenaPlayerAuctionExperience
            onOpenLightbox={openLightbox}
            goSignup={goSignup}
          />

          {/* 06. Cricket & Badminton Scoring — Real Product Screenshots */}
          <ArenaScoringShowcase onOpenLightbox={openLightbox} />

          {/* 07. Broadcast & OBS — LED Walls, Overlays & Interactive Simulator */}
          <ArenaBroadcastShowcase
            onOpenLightbox={openLightbox}
            goSignup={goSignup}
          />

          {/* 08. Real Events & Testimonials — Genuine Approved Content */}
          <ArenaEventsAndTestimonials
            onOpenLightbox={openLightbox}
            onPlayVideo={handlePlayReviewVideo}
          />

          {/* 09. Final CTA & 10. Professional Footer */}
          <div ref={footerZoneRef}>
            <ArenaFinalCta
              goSignup={goSignup}
              onOpenContactDrawer={() => setContactOpen(true)}
            />
            <ArenaFooter />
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

        {/* Floating Interactive Chat Widget */}
        <TalkToUsWidget
          hideFloatingCta={!showFloatingLauncher}
          externalOpenSignal={talkOpenSignal}
        />

        <ScrollToTopButton placement="desktop-left" />

        {/* Sticky Mobile Bottom CTA */}
        <div
          ref={stickyCtaRef}
          data-home-sticky-cta=""
          className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-[#0B1224]/95 px-3 pt-3 shadow-[0_-6px_24px_rgba(0,0,0,0.45)] backdrop-blur-md md:hidden pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="flex items-center gap-2">
            <a
              href="/organizer?tab=signup"
              onClick={(e) => {
                e.preventDefault();
                goSignup();
              }}
              className="arena-btn-gold min-h-11 flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs"
            >
              <span>Create a Free Tournament</span>
              <ArrowRight
                className="h-4 w-4"
                strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                aria-hidden="true"
              />
            </a>
            <button
              type="button"
              onClick={() => setTalkOpenSignal((n) => n + 1)}
              aria-label="Talk to us !"
              className="arena-btn-ghost-dark inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs"
            >
              <MessageSquare
                className="h-4 w-4 text-[#F5B82E]"
                strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                aria-hidden="true"
              />
              <span>Talk to us</span>
            </button>
            {showScrollTop ? (
              <button
                type="button"
                onClick={scrollPageToTop}
                aria-label="Scroll back to top"
                className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/20 bg-[#151F38] text-[#F6F4EF]"
              >
                <ArrowUp
                  className="h-4 w-4"
                  strokeWidth={PUBLIC_ICON_STROKE_WIDTH}
                  aria-hidden="true"
                />
              </button>
            ) : null}
          </div>
        </div>

        {contactOpen && <ArenaContactDrawer onClose={() => setContactOpen(false)} />}
      </div>
    </MotionConfig>
  );
}
