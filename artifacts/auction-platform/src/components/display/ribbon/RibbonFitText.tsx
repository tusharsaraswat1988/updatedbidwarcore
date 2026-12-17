import { useCallback, useLayoutEffect, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

interface RibbonFitTextProps {
  text: string;
  /** Initial / maximum font size in `cqh` (e.g. from `fitSingleLineCqH`). */
  initialFontSize: string;
  /** Minimum font size in `px` when scaling down to fit narrow slots. */
  minPx?: number;
  className?: string;
  containerClassName?: string;
  style?: CSSProperties;
}

/**
 * Single-line broadcast text fitter.
 * Starts at `initialFontSize` (cqh) for zero-flash first paint, then measures
 * actual `scrollWidth` vs container `clientWidth` (and re-measures on resize or
 * webfont load) so text NEVER truncates or clips against adjacent elements.
 */
export function RibbonFitText({
  text,
  initialFontSize,
  minPx = 8,
  className,
  containerClassName,
  style,
}: RibbonFitTextProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  const refit = useCallback(() => {
    const box = boxRef.current;
    const span = textRef.current;
    if (!box || !span) return;

    span.style.fontSize = initialFontSize;

    const available = box.clientWidth;
    const needed = Math.max(span.scrollWidth, Math.ceil(span.getBoundingClientRect().width));
    if (available > 0 && needed > available) {
      const computedPx = Number.parseFloat(getComputedStyle(span).fontSize);
      if (Number.isFinite(computedPx) && computedPx > 0) {
        const fitted = Math.max(minPx, Math.floor((computedPx * available) / needed) - 2);
        span.style.fontSize = `${fitted}px`;
      }
    }
  }, [initialFontSize, minPx]);

  useLayoutEffect(() => {
    refit();

    const box = boxRef.current;
    const ro =
      typeof ResizeObserver !== "undefined" && box
        ? new ResizeObserver(() => refit())
        : null;
    if (ro && box) ro.observe(box);

    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) refit();
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [refit, text]);

  return (
    <div
      ref={boxRef}
      className={cn("flex min-w-0 items-center overflow-hidden", containerClassName)}
    >
      <span
        ref={textRef}
        className={cn("inline-block whitespace-nowrap leading-none", className)}
        style={{ ...style, fontSize: initialFontSize }}
      >
        {text}
      </span>
    </div>
  );
}
