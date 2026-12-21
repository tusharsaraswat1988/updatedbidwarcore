/**
 * Presentation context concurrency.
 *
 * `obs_context_json.revision` is a presentation revision, separate from the
 * auction bid revision. A write is accepted only when the caller's
 * `expectedRevision` still matches the stored revision. The compare and the
 * update are one UPDATE ... WHERE, so Postgres rechecks the row after taking
 * its lock. Two requests that observed the same revision cannot both commit:
 * the first advances the revision, and the second matches zero rows.
 *
 * Clients must send the revision they rendered. A missing expectedRevision is
 * rejected. It is not treated as "use whatever is current", because that would
 * let a stale operator overwrite a newer selection.
 *
 * LED MAIN (overlay off) uses the same compare-and-set when the operator sends
 * expectedRevision. A legacy overlay-off call that omits it still applies, and
 * advances the revision, so a later OBS write based on the old revision fails.
 */
import { and, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { auctionSessionsTable } from "@workspace/db/schema";
import type * as schema from "@workspace/db/schema";
import {
  parsePersistedPresentationContext,
  presentationRecord,
  readGlobalBranding,
  type BannerVariant,
  type GlobalBrandingPayload,
  type LedOverlaySessionPatch,
  type PresentationContextState,
} from "./led-overlay-patch";
import { lockAuctionMutation } from "./auction-mutation-lock";

type PresentationDatabase = NodePgDatabase<typeof schema>;

export type PresentationWriteInput = {
  tournamentId: number;
  expectedRevision?: number;
  context?: PresentationContextState["context"];
  selectedTeamId?: number | null;
  /** When true, keep the stored team id and ignore selectedTeamId. Used by LED MAIN. */
  preserveSelectedTeamId?: boolean;
  /** When true, keep stored OBS context & selectedTeamId untouched. Used by non-off LED overlays. */
  preserveContextAndSelection?: boolean;
  /** Omit when the write must not touch the LED overlay. */
  overlayPatch?: LedOverlaySessionPatch;
  /**
   * Undefined keeps the plate already on air.
   * Null closes it. A plate replaces it.
   */
  prize?: PresentationContextState["prize"];
  /**
   * Undefined keeps the current sponsor presentation mode.
   * Null or "ticker" restores the normal ticker.
   */
  sponsorMode?: PresentationContextState["sponsorMode"];
  /** When true, increments the isolated transient Ribbon BIDWAR Branding trigger sequence without altering sponsorMode. */
  triggerRibbonBrand?: boolean;
  /** Selectable Main LED / OBS banner variant. Undefined preserves current value. */
  bannerVariant?: BannerVariant | null;
  /** Persistent 4-screen global branding takeover. Null clears it; undefined preserves current value. */
  globalBranding?: Omit<GlobalBrandingPayload, "seq"> | GlobalBrandingPayload | null;
};

export type PresentationWriteFailure = "stale_presentation" | "presentation_revision_required";

export type PresentationWriteResult =
  | { ok: true; presentation: PresentationContextState }
  | { ok: false; code: PresentationWriteFailure };

export function presentationWriteFailure(code: PresentationWriteFailure): {
  status: 400 | 409;
  error: string;
  code: PresentationWriteFailure;
} {
  if (code === "presentation_revision_required") {
    return { status: 400, error: "expectedRevision is required.", code };
  }
  return { status: 409, error: "The broadcast was changed by a newer action.", code };
}

export function presentationRevisionCondition(expectedRevision: number) {
  return sql`COALESCE(
    CASE
      WHEN ${auctionSessionsTable.obsContextJson} IS NULL
        OR btrim(${auctionSessionsTable.obsContextJson}) = '' THEN 0
      ELSE COALESCE(
        (substring(${auctionSessionsTable.obsContextJson} from '"revision"[[:space:]]*:[[:space:]]*([0-9]+)'))::integer,
        0
      )
    END,
    0
  ) = ${expectedRevision}`;
}

export async function commitPresentationContext(
  database: PresentationDatabase,
  input: PresentationWriteInput,
): Promise<PresentationWriteResult> {
  if (input.expectedRevision === undefined) {
    return { ok: false, code: "presentation_revision_required" };
  }
  const expectedRevision = input.expectedRevision;

  const execute = async (tx: PresentationDatabase): Promise<PresentationWriteResult> => {
    await lockAuctionMutation(tx, input.tournamentId);

    const [session] = await tx
      .select({ obsContextJson: auctionSessionsTable.obsContextJson })
      .from(auctionSessionsTable)
      .where(eq(auctionSessionsTable.tournamentId, input.tournamentId))
      .for("update")
      .limit(1);
    const current = parsePersistedPresentationContext(session?.obsContextJson);

    let nextGlobalBranding: GlobalBrandingPayload | null = current.globalBranding ?? null;
    let nextGlobalBrandingSeq = current.globalBrandingSeq;
    if (input.globalBranding === null) {
      nextGlobalBranding = null;
      nextGlobalBrandingSeq = (current.globalBrandingSeq ?? 0) + 1;
    } else if (input.globalBranding !== undefined) {
      const nextSeq = (current.globalBrandingSeq ?? 0) + 1;
      const parsed = readGlobalBranding({ ...input.globalBranding, seq: nextSeq });
      if (parsed) {
        nextGlobalBranding = parsed;
        nextGlobalBrandingSeq = nextSeq;
      }
    }

    const next: PresentationContextState = presentationRecord({
      context: input.preserveContextAndSelection ? current.context : (input.context ?? current.context),
      selectedTeamId:
        input.preserveContextAndSelection || input.preserveSelectedTeamId
          ? current.selectedTeamId
          : input.selectedTeamId !== undefined
            ? input.selectedTeamId
            : current.selectedTeamId,
      revision: expectedRevision + 1,
      prize: input.prize !== undefined ? input.prize : (current.prize ?? null),
      sponsorMode: input.sponsorMode !== undefined ? input.sponsorMode : (current.sponsorMode ?? null),
      ribbonBrandSeq: input.triggerRibbonBrand
        ? (current.ribbonBrandSeq ?? 0) + 1
        : current.ribbonBrandSeq,
      bannerVariant:
        input.bannerVariant !== undefined ? input.bannerVariant : (current.bannerVariant ?? null),
      globalBranding: nextGlobalBranding,
      globalBrandingSeq: nextGlobalBrandingSeq,
    });
    const updated = await tx
      .update(auctionSessionsTable)
      .set({
        obsContextJson: JSON.stringify(next),
        ...(input.overlayPatch ?? {}),
      })
      .where(
        and(
          eq(auctionSessionsTable.tournamentId, input.tournamentId),
          presentationRevisionCondition(expectedRevision),
        ),
      )
      .returning({ id: auctionSessionsTable.id });
    if (updated.length === 0) return { ok: false, code: "stale_presentation" };
    return { ok: true, presentation: next };
  };

  if (typeof (database as { transaction?: unknown }).transaction === "function") {
    return database.transaction(async (tx) => execute(tx as unknown as PresentationDatabase));
  }
  return execute(database);
}
