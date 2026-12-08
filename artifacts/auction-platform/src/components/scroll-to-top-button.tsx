import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { PUBLIC_ICON_STROKE_WIDTH } from "@/lib/public-icon-system";
import {
  HOME_SCROLL_TOP_THRESHOLD,
  isPastScrollThreshold,
  scrollBehavior,
} from "@/lib/home-mobile-chrome";

export function scrollPageToTop() {
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: scrollBehavior(reduce) });
}

export function useScrolledPast(threshold = HOME_SCROLL_TOP_THRESHOLD) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    const toggleVisible = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const scrolled = window.scrollY || document.documentElement.scrollTop;
        setVisible((current) => {
          const next = isPastScrollThreshold(scrolled, threshold);
          return current === next ? current : next;
        });
      });
    };

    window.addEventListener("scroll", toggleVisible, { passive: true });
    toggleVisible();
    return () => {
      window.removeEventListener("scroll", toggleVisible);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [threshold]);

  return visible;
}

export function ScrollToTopButton({
  placement = "default",
}: {
  /** Homepage parks this control on the left so it stays clear of the desktop demo pill. */
  placement?: "default" | "desktop-left";
}) {
  const visible = useScrolledPast();

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={scrollPageToTop}
      aria-label="Scroll back to top"
      title="Scroll to top"
      className={cn(
        "bw-scroll-top fixed z-40 flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-900 shadow-md backdrop-blur-md transition-colors hover:border-slate-900 hover:bg-slate-900 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 cursor-pointer",
        placement === "desktop-left"
          ? "bottom-6 left-6 right-auto max-md:hidden"
          : "bottom-20 right-4 sm:bottom-6 sm:right-6",
      )}
    >
      <ArrowUp className="h-5 w-5" strokeWidth={PUBLIC_ICON_STROKE_WIDTH} aria-hidden="true" />
    </button>
  );
}
