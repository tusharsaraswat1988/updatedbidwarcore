import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LIVE_STREAMING_PARTNER_LABEL } from "@/lib/sponsor-logo";
import type { SponsorLogo } from "../contracts";

export const LIVE_SPONSOR_HOLD_MS = 5_500;
export const LIVE_SPONSOR_INTERVAL_MS = 28_000;

export interface IplLiveStreamingSponsorCardProps {
  /** Only `tier === "live_streaming"` sponsors are eligible for Zone D. */
  sponsors: SponsorLogo[];
  /** Authoritative activation flag derived from SponsorZoneVisibility.leftLiveSponsorCard. */
  active: boolean;
  /** Visible hold duration per rotation (ms). */
  holdMs?: number;
  /** Interval between appearances (ms). */
  intervalMs?: number;
  /** Reduced animation mode when [data-perf="on"]. */
  performanceMode?: boolean;
}

/**
 * Zone D — Left-side periodic Live Streaming Sponsor card for IPL Style OBS V2.
 * - Filters strictly to `tier === "live_streaming"` (never mixes arbitrary categories).
 * - Enters smoothly from the left, holds for `holdMs`, exits smoothly.
 * - Immediately cancels all timers when `active` becomes false (e.g. Showcase/Parade).
 */
export function IplLiveStreamingSponsorCard({
  sponsors,
  active,
  holdMs = LIVE_SPONSOR_HOLD_MS,
  intervalMs = LIVE_SPONSOR_INTERVAL_MS,
  performanceMode = false,
}: IplLiveStreamingSponsorCardProps) {
  const eligible = useMemo(
    () =>
      sponsors.filter(
        (s) =>
          s.tier === "live_streaming" &&
          Boolean(s.name?.trim() || s.logoUrl?.trim()),
      ),
    [sponsors],
  );

  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!active || eligible.length === 0) {
      setVisible(false);
      return;
    }

    let cancelled = false;
    let holdTimer: number | null = null;
    let waitTimer: number | null = null;

    const clearTimers = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (waitTimer !== null) {
        window.clearTimeout(waitTimer);
        waitTimer = null;
      }
    };

    const scheduleCycle = (delayMs: number) => {
      waitTimer = window.setTimeout(() => {
        if (cancelled) return;
        setVisible(true);
        holdTimer = window.setTimeout(() => {
          if (cancelled) return;
          setVisible(false);
          setIndex((prev) => (prev + 1) % eligible.length);
          scheduleCycle(intervalMs);
        }, holdMs);
      }, delayMs);
    };

    // First appearance comes promptly after normal mode resumes (600ms settle).
    scheduleCycle(600);

    return () => {
      cancelled = true;
      clearTimers();
      setVisible(false);
    };
  }, [active, eligible.length, holdMs, intervalMs]);

  if (!active || eligible.length === 0) return null;
  const sponsor = eligible[index % eligible.length];
  if (!sponsor) return null;

  const displayName = sponsor.name?.trim() || LIVE_STREAMING_PARTNER_LABEL;
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <div
      className="bw-ipl-live-sponsor-zone"
      data-sponsor-zone="live-streaming-left"
      data-visible={visible ? "true" : "false"}
      aria-hidden={visible ? undefined : true}
    >
      <AnimatePresence mode="wait">
        {visible ? (
          <motion.article
            key={`live-zone-${sponsor.id || displayName}-${index}`}
            className="bw-ipl-live-sponsor-card"
            initial={performanceMode ? { opacity: 1 } : { opacity: 0, x: -48 }}
            animate={{ opacity: 1, x: 0 }}
            exit={performanceMode ? { opacity: 0 } : { opacity: 0, x: -36 }}
            transition={
              performanceMode
                ? { duration: 0.1 }
                : { duration: 0.38, ease: [0.16, 1, 0.3, 1] }
            }
          >
            {sponsor.logoUrl ? (
              <div className="bw-ipl-live-sponsor-logo">
                <img
                  src={sponsor.logoUrl}
                  alt={displayName}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              </div>
            ) : (
              <div className="bw-ipl-live-sponsor-logo bw-ipl-live-sponsor-fallback">
                <span>{initials}</span>
              </div>
            )}
            <div className="bw-ipl-live-sponsor-copy">
              <span className="bw-ipl-live-sponsor-label">
                {LIVE_STREAMING_PARTNER_LABEL}
              </span>
              <strong className="bw-ipl-live-sponsor-name" title={displayName}>
                {displayName}
              </strong>
            </div>
          </motion.article>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
