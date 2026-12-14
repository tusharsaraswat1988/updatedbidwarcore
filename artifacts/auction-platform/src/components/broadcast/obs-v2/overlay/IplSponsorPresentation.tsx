import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { SponsorLogo } from "../contracts";
import type { SponsorPresentationMode } from "@/lib/presentation-context";
import {
  groupSponsorsForShowcase,
  orderSponsorsForPresentation,
  resolveSponsorCategoryLabel,
  resolveSponsorTierRank,
} from "./sponsor-presentation";

const SHOWCASE_INTERVAL_MS = 6500;
const PARADE_INTERVAL_MS = 4800;

function SponsorCardVisual({ sponsor }: { sponsor: SponsorLogo }) {
  const initials = (sponsor.name || "SP").trim().slice(0, 2).toUpperCase();
  if (!sponsor.logoUrl) {
    return (
      <div className="bw-sp-logo bw-sp-logo-fallback" aria-hidden="true">
        <span>{initials}</span>
      </div>
    );
  }
  return (
    <div className="bw-sp-logo">
      <img
        src={sponsor.logoUrl}
        alt={sponsor.name || resolveSponsorCategoryLabel(sponsor)}
        onError={(e) => {
          e.currentTarget.style.display = "none";
        }}
      />
    </div>
  );
}

export interface IplSponsorShowcaseProps {
  sponsors: SponsorLogo[];
  pageSize?: number;
  intervalMs?: number;
  performanceMode?: boolean;
}

/**
 * IPL Style Sponsor Showcase Mode — displays 4–6 real sponsor cards at a time
 * across the lower-third zone, preserving tier hierarchy and smooth group transitions.
 */
export function IplSponsorShowcase({
  sponsors,
  pageSize = 5,
  intervalMs = SHOWCASE_INTERVAL_MS,
  performanceMode = false,
}: IplSponsorShowcaseProps) {
  const groups = useMemo(() => groupSponsorsForShowcase(sponsors, pageSize), [sponsors, pageSize]);
  const [groupIndex, setGroupIndex] = useState(0);

  useEffect(() => {
    setGroupIndex(0);
  }, [groups.length]);

  useEffect(() => {
    if (groups.length < 2) return;
    const timer = window.setInterval(() => {
      setGroupIndex((prev) => (prev + 1) % groups.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [groups.length, intervalMs]);

  if (groups.length === 0) return null;
  const activeGroup = groups[groupIndex % groups.length] ?? [];

  return (
    <div
      className="bw-ipl-sponsor-showcase"
      data-sponsor-mode="showcase"
      data-count={activeGroup.length}
      data-page={groupIndex + 1}
      data-pages={groups.length}
    >
      <div className="bw-sp-header">
        <div className="bw-sp-header-left">
          <span className="bw-sp-kicker">
            <i className="bw-sp-star" aria-hidden="true">✦</i>
            OUR SPONSORS
          </span>
          <span className="bw-sp-rule" aria-hidden="true" />
        </div>
        {groups.length > 1 ? (
          <div className="bw-sp-pager">
            <div className="bw-sp-dots" aria-hidden="true">
              {groups.map((_, idx) => (
                <span
                  key={idx}
                  className="bw-sp-dot"
                  data-active={idx === groupIndex ? "true" : "false"}
                />
              ))}
            </div>
            <span className="bw-sp-counter">
              {groupIndex + 1}/{groups.length}
            </span>
          </div>
        ) : null}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={`showcase-${groupIndex}-${activeGroup.map((s) => s.id || s.name).join("|")}`}
          className="bw-sp-grid"
          data-cols={activeGroup.length}
          initial="hidden"
          animate="visible"
          exit="exit"
          variants={{
            hidden: {},
            visible: {
              transition: performanceMode ? {} : { staggerChildren: 0.065, delayChildren: 0.03 },
            },
            exit: {
              transition: performanceMode ? {} : { staggerChildren: 0.035, staggerDirection: -1 },
            },
          }}
        >
          {activeGroup.map((sponsor) => {
            const tierRank = resolveSponsorTierRank(sponsor);
            const category = resolveSponsorCategoryLabel(sponsor);
            return (
              <motion.article
                key={sponsor.id || sponsor.name}
                className="bw-sp-card"
                data-tier-rank={tierRank}
                variants={
                  performanceMode
                    ? {
                        hidden: { opacity: 1 },
                        visible: { opacity: 1 },
                        exit: { opacity: 0, transition: { duration: 0.1 } },
                      }
                    : {
                        hidden: { opacity: 0, x: 42, scale: 0.92, rotateY: -8 },
                        visible: {
                          opacity: 1,
                          x: 0,
                          scale: 1,
                          rotateY: 0,
                          transition: { duration: 0.44, ease: [0.16, 1, 0.3, 1] },
                        },
                        exit: {
                          opacity: 0,
                          x: -36,
                          scale: 0.94,
                          rotateY: 6,
                          transition: { duration: 0.26, ease: [0.4, 0, 1, 1] },
                        },
                      }
                }
              >
                <span className="bw-sp-card-sheen" aria-hidden="true" />
                <SponsorCardVisual sponsor={sponsor} />
                <div className="bw-sp-copy">
                  <span className="bw-sp-category">{category}</span>
                  <strong className="bw-sp-name" title={sponsor.name}>
                    {sponsor.name || category}
                  </strong>
                </div>
              </motion.article>
            );
          })}
        </motion.div>
      </AnimatePresence>

      {groups.length > 1 && !performanceMode ? (
        <div className="bw-sp-progress" aria-hidden="true">
          <span
            key={`progress-${groupIndex}`}
            style={{ animationDuration: `${intervalMs}ms` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export interface IplSponsorParadeProps {
  sponsors: SponsorLogo[];
  intervalMs?: number;
  performanceMode?: boolean;
}

/**
 * IPL Style Sponsor Parade Mode — sequential sponsor spotlight.
 * Enters from the left, holds in the center-left presentation zone, exits smoothly.
 */
export function IplSponsorParade({
  sponsors,
  intervalMs = PARADE_INTERVAL_MS,
  performanceMode = false,
}: IplSponsorParadeProps) {
  const ordered = useMemo(() => orderSponsorsForPresentation(sponsors), [sponsors]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [ordered.length]);

  useEffect(() => {
    if (ordered.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % ordered.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [ordered.length, intervalMs]);

  if (ordered.length === 0) return null;
  const sponsor = ordered[index % ordered.length];
  if (!sponsor) return null;
  const tierRank = resolveSponsorTierRank(sponsor);
  const category = resolveSponsorCategoryLabel(sponsor);

  return (
    <div
      className="bw-ipl-sponsor-parade"
      data-sponsor-mode="parade"
      data-index={index + 1}
      data-total={ordered.length}
    >
      <AnimatePresence mode="wait">
        <motion.article
          key={`parade-${index}-${sponsor.id || sponsor.name}`}
          className="bw-parade-card"
          data-tier-rank={tierRank}
          initial={performanceMode ? { opacity: 1 } : { opacity: 0, x: -64 }}
          animate={{ opacity: 1, x: 0 }}
          exit={performanceMode ? { opacity: 0 } : { opacity: 0, x: 56 }}
          transition={
            performanceMode
              ? { duration: 0.1 }
              : { duration: 0.42, ease: [0.16, 1, 0.3, 1] }
          }
        >
          <SponsorCardVisual sponsor={sponsor} />
          <div className="bw-parade-copy">
            <span className="bw-parade-category">{category}</span>
            <strong className="bw-parade-name" title={sponsor.name}>
              {sponsor.name || category}
            </strong>
          </div>
          {ordered.length > 1 ? (
            <span className="bw-parade-step">
              {index + 1} / {ordered.length}
            </span>
          ) : null}
        </motion.article>
      </AnimatePresence>
    </div>
  );
}

export function IplSponsorPresentationOverlay({
  mode,
  sponsors,
  performanceMode = false,
}: {
  mode: SponsorPresentationMode;
  sponsors: SponsorLogo[];
  performanceMode?: boolean;
}) {
  if (mode === "showcase") {
    return <IplSponsorShowcase sponsors={sponsors} performanceMode={performanceMode} />;
  }
  if (mode === "parade") {
    return <IplSponsorParade sponsors={sponsors} performanceMode={performanceMode} />;
  }
  return null;
}
