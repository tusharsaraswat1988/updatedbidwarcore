import { AnimatePresence, motion } from "framer-motion";
import type { IplAuctionEventPayload } from "../ipl-event-queue";
import { formatAmount } from "../format";
import { Avatar, Crest } from "../primitives";

export interface IplEventGraphicProps {
  event: IplAuctionEventPayload | null;
  performanceMode?: boolean;
}

/**
 * IPL Style OBS V2 animated event reveal graphic for SOLD, UNSOLD, and DEFERRED.
 * Anchored cleanly inside the lower-third zone (880–1040px) so the transparent
 * camera-safe zone (96–880px) remains unobstructed.
 */
export function IplEventGraphic({ event, performanceMode = false }: IplEventGraphicProps) {
  return (
    <AnimatePresence mode="wait">
      {event ? (
        <motion.div
          key={event.eventKey}
          className="bw-ipl-event"
          data-event-kind={event.kind}
          role="status"
          aria-live="polite"
          initial={performanceMode ? { opacity: 1 } : { opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={performanceMode ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.99 }}
          transition={
            performanceMode
              ? { duration: 0.12 }
              : { duration: 0.34, ease: [0.16, 1, 0.3, 1] }
          }
        >
          <div className="bw-ipl-event-frame">
            <div className="bw-ipl-event-player">
              <Avatar name={event.playerName} photoUrl={event.playerPhotoUrl} />
              <div className="bw-ipl-event-player-copy">
                {event.playerRole ? (
                  <span className="bw-ipl-event-role">{event.playerRole}</span>
                ) : null}
                <strong className="bw-ipl-event-name" title={event.playerName}>
                  {event.playerName}
                </strong>
              </div>
            </div>

            <div className="bw-ipl-event-center">
              <span className="bw-ipl-event-badge" data-kind={event.kind}>
                {event.kind}
              </span>
              {event.kind === "SOLD" && event.amount != null ? (
                <strong className="bw-ipl-event-amount">{formatAmount(event.amount)}</strong>
              ) : event.kind === "UNSOLD" && event.amount != null && event.amount > 0 ? (
                <span className="bw-ipl-event-meta">BASE {formatAmount(event.amount)}</span>
              ) : event.kind === "DEFERRED" ? (
                <span className="bw-ipl-event-meta">
                  {event.amount != null && event.amount > 0
                    ? `RETURNED TO QUEUE · BASE ${formatAmount(event.amount)}`
                    : "RETURNED TO QUEUE"}
                </span>
              ) : null}
            </div>

            <div className="bw-ipl-event-right">
              {event.kind === "SOLD" && event.teamName ? (
                <div className="bw-ipl-event-team">
                  <Crest
                    text={event.teamShort || event.teamName.slice(0, 3).toUpperCase()}
                    logoUrl={event.teamLogoUrl}
                    size={58}
                  />
                  <div className="bw-ipl-event-team-copy">
                    <span className="bw-ipl-event-team-kicker">WINNING TEAM</span>
                    <strong title={event.teamName}>{event.teamName}</strong>
                  </div>
                </div>
              ) : (
                <div className="bw-ipl-event-status-note">
                  <span>{event.kind === "DEFERRED" ? "BROUGHT LATER" : "NO BID"}</span>
                  <strong>{event.kind === "DEFERRED" ? "NEXT ROUND" : "PASS"}</strong>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
