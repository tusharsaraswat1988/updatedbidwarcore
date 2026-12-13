/**
 * Safe Duplicate Verified-Mobile Member Classification & Remediation Tool
 *
 * Defaults to --dry-run (strictly READ ONLY).
 * Never deletes historical member rows; never merges conflicting profiles, auth identities,
 * claimed Global Players, or distinct person-level entity links.
 * Never prints raw mobile numbers, names, emails, or credentials.
 *
 * Usage:
 *   tsx src/remediate-duplicate-members.ts                      # dry-run (default)
 *   tsx src/remediate-duplicate-members.ts --apply --reason="..." [--revoke-secondary-sessions]
 */
import pg from "pg";
import { loadAppEnv } from "@workspace/db/load-app-env";
import { resolveDirectDatabaseUrl } from "@workspace/db/database-url";

export type DuplicateClassification =
  | "SAFE_CONSOLIDATE_SAME_PERSON"
  | "ESCALATE_CONFLICTING_PROFILE"
  | "BLOCK_AUTH_OR_CLAIMED_CONFLICT"
  | "MANUAL_REVIEW_REQUIRED";

export type ClassifiedGroup = {
  maskedMobile: string;
  classification: DuplicateClassification;
  reason: string;
  canonicalMemberId: string | null;
  secondaryMemberIds: string[];
  memberCount: number;
  distinctNames: number;
  distinctEmails: number;
  authIdentitiesCount: number;
  activeSessionsCount: number;
  claimedGpCount: number;
  conflictDetails: string[];
};

const PERSON_LEVEL_SOURCE_TABLES = new Set([
  "global_players",
  "players",
  "badminton_players",
  "organizers",
  "scorer_accounts",
]);

const REMEDIATION_LOCK_KEY = 2026121301;

export function maskMobile(raw: string | null | undefined): string {
  if (!raw) return "(null)";
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 4) return "****";
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

function normText(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function distinctNonEmpty(values: Array<string | null | undefined>): number {
  return new Set(values.map(normText).filter(Boolean)).size;
}

type MemberRow = {
  id: string;
  primary_mobile: string;
  display_name: string;
  primary_email: string | null;
  dob: string | null;
  gender: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  account_status: string;
  created_at: Date;
};

type RoleRow = {
  id: number;
  member_id: string;
  role: string;
  scope: string;
  tournament_id: number | null;
  team_id: number | null;
  match_id: number | null;
};

type LinkRow = {
  id: number;
  member_id: string;
  source_table: string;
  source_record_id: string;
  link_type: string;
  status: string;
};

type SportProfileRow = {
  id: number;
  member_id: string;
  sport_slug: string;
  primary_role: string | null;
  secondary_role: string | null;
  handedness: string | null;
  federation_code: string | null;
};

type ParticipationRow = {
  id: number;
  member_id: string;
  tournament_id: number;
  role: string;
  status: string;
  team_id: number | null;
};

async function runInGroupTx<T>(
  client: pg.Client | pg.PoolClient,
  groupIndex: number,
  fn: () => Promise<T>,
): Promise<T> {
  const txRes = await client.query<{ in_tx: boolean }>(
    "SELECT txid_current_if_assigned() IS NOT NULL AS in_tx",
  );
  const alreadyInTx = Boolean(txRes.rows[0]?.in_tx);
  const spName = `sp_remediate_grp_${groupIndex}`;

  if (alreadyInTx) {
    await client.query(`SAVEPOINT ${spName}`);
    try {
      const out = await fn();
      await client.query(`RELEASE SAVEPOINT ${spName}`);
      return out;
    } catch (err) {
      await client.query(`ROLLBACK TO SAVEPOINT ${spName}`).catch(() => {});
      throw err;
    }
  } else {
    await client.query("BEGIN");
    try {
      const out = await fn();
      await client.query("COMMIT");
      return out;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    }
  }
}

export async function analyzeAndRemediateDuplicateMembers(
  client: pg.Client | pg.PoolClient,
  options: {
    apply: boolean;
    reason?: string;
    revokeSecondarySessions?: boolean;
    log?: (msg: string) => void;
  },
): Promise<{
  groups: ClassifiedGroup[];
  consolidatedGroups: number;
  escalatedGroups: number;
  skippedAlreadyRemediated: number;
}> {
  const log = options.log ?? console.log;
  const reason = options.reason ?? "duplicate_verified_mobile_remediation";

  let lockAcquired = false;
  if (options.apply) {
    const lockRes = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1) AS locked",
      [REMEDIATION_LOCK_KEY],
    );
    lockAcquired = Boolean(lockRes.rows[0]?.locked);
    if (!lockAcquired) {
      throw new Error("Could not acquire remediation advisory lock; another remediation run is active.");
    }
  }

  try {
    const dupRes = await client.query<MemberRow>(`
      WITH dup_mobiles AS (
        SELECT primary_mobile
        FROM members
        WHERE is_mobile_verified = true AND primary_mobile IS NOT NULL
        GROUP BY primary_mobile
        HAVING COUNT(*) > 1
      )
      SELECT
        m.id,
        m.primary_mobile,
        m.display_name,
        m.primary_email,
        m.dob,
        m.gender,
        m.country,
        m.state,
        m.city,
        m.account_status,
        m.created_at
      FROM members m
      JOIN dup_mobiles d ON d.primary_mobile = m.primary_mobile
      WHERE m.is_mobile_verified = true
      ORDER BY m.primary_mobile, m.created_at ASC, m.id ASC
    `);

    const allMemberIds = dupRes.rows.map((r) => r.id);
    if (allMemberIds.length === 0) {
      log("[remediate] Analyzed 0 duplicate group(s).");
      return { groups: [], consolidatedGroups: 0, escalatedGroups: 0, skippedAlreadyRemediated: 0 };
    }

    const [authRes, sessRes, gpRes, rolesRes, linksRes, sportRes, partRes] = await Promise.all([
      client.query<{ member_id: string }>(`SELECT member_id FROM member_auth_identities WHERE member_id = ANY($1)`, [allMemberIds]),
      client.query<{ member_id: string }>(`SELECT member_id FROM member_sessions WHERE member_id = ANY($1) AND revoked_at IS NULL`, [allMemberIds]),
      client.query<{ owner_member_id: string; id: string }>(`SELECT owner_member_id, id FROM global_players WHERE owner_member_id = ANY($1)`, [allMemberIds]),
      client.query<RoleRow>(`SELECT id, member_id, role, scope, tournament_id, team_id, match_id FROM member_roles WHERE member_id = ANY($1) ORDER BY id ASC`, [allMemberIds]),
      client.query<LinkRow>(`SELECT id, member_id, source_table, source_record_id, link_type, status FROM member_identity_links WHERE member_id = ANY($1) ORDER BY id ASC`, [allMemberIds]),
      client.query<SportProfileRow>(`SELECT id, member_id, sport_slug, primary_role, secondary_role, handedness, federation_code FROM member_sport_profiles WHERE member_id = ANY($1) ORDER BY id ASC`, [allMemberIds]),
      client.query<ParticipationRow>(`SELECT id, member_id, tournament_id, role, status, team_id FROM tournament_participations WHERE member_id = ANY($1) ORDER BY id ASC`, [allMemberIds]),
    ]);

    const byMobile = new Map<string, MemberRow[]>();
    for (const row of dupRes.rows) {
      const list = byMobile.get(row.primary_mobile) ?? [];
      list.push(row);
      byMobile.set(row.primary_mobile, list);
    }

    const groups: ClassifiedGroup[] = [];
    let consolidatedGroups = 0;
    let escalatedGroups = 0;
    let skippedAlreadyRemediated = 0;
    let groupIdx = 0;

    for (const [mobile, rows] of byMobile.entries()) {
      groupIdx++;
      const groupIds = new Set(rows.map((r) => r.id));

      const authMembers = new Set(authRes.rows.filter((a) => groupIds.has(a.member_id)).map((a) => a.member_id));
      const totalAuth = authRes.rows.filter((a) => groupIds.has(a.member_id)).length;
      const activeSessions = sessRes.rows.filter((s) => groupIds.has(s.member_id));
      const sessionMembers = new Set(activeSessions.map((s) => s.member_id));
      const claimedGps = gpRes.rows.filter((g) => groupIds.has(g.owner_member_id));
      const gpMembers = new Set(claimedGps.map((g) => g.owner_member_id));

      const groupLinks = linksRes.rows.filter((l) => groupIds.has(l.member_id));
      const groupRoles = rolesRes.rows.filter((r) => groupIds.has(r.member_id));
      const groupSports = sportRes.rows.filter((s) => groupIds.has(s.member_id));
      const groupParts = partRes.rows.filter((p) => groupIds.has(p.member_id));

      const distinctNames = distinctNonEmpty(rows.map((r) => r.display_name));
      const distinctEmails = distinctNonEmpty(rows.map((r) => r.primary_email));

      const conflictDetails: string[] = [];

      // Demographic conflicts
      if (distinctNonEmpty(rows.map((r) => r.dob)) > 1) conflictDetails.push("conflicting_dob");
      if (distinctNonEmpty(rows.map((r) => r.gender)) > 1) conflictDetails.push("conflicting_gender");
      if (distinctNonEmpty(rows.map((r) => r.city)) > 1) conflictDetails.push("conflicting_city");
      if (distinctNonEmpty(rows.map((r) => r.state)) > 1) conflictDetails.push("conflicting_state");
      if (distinctNonEmpty(rows.map((r) => r.country)) > 1) conflictDetails.push("conflicting_country");

      // Distinct person-level entity links for the same source_table
      for (const table of PERSON_LEVEL_SOURCE_TABLES) {
        const distinctRecords = new Set(
          groupLinks.filter((l) => l.source_table === table && l.status === "active").map((l) => l.source_record_id),
        );
        if (distinctRecords.size > 1) {
          conflictDetails.push(`distinct_${table}_links:${distinctRecords.size}`);
        }
      }

      // Conflicting sport profiles for the same sport_slug
      const sportBySlug = new Map<string, SportProfileRow[]>();
      for (const sp of groupSports) {
        const list = sportBySlug.get(sp.sport_slug) ?? [];
        list.push(sp);
        sportBySlug.set(sp.sport_slug, list);
      }
      for (const [slug, sps] of sportBySlug.entries()) {
        if (sps.length > 1) {
          const roles = distinctNonEmpty(sps.map((s) => s.primary_role));
          const secRoles = distinctNonEmpty(sps.map((s) => s.secondary_role));
          const hands = distinctNonEmpty(sps.map((s) => s.handedness));
          const feds = distinctNonEmpty(sps.map((s) => s.federation_code));
          if (roles > 1 || secRoles > 1 || hands > 1 || feds > 1) {
            conflictDetails.push(`conflicting_sport_profile:${slug}`);
          }
        }
      }

      // Conflicting tournament participations for the same (tournament_id, role)
      const partByKey = new Map<string, ParticipationRow[]>();
      for (const p of groupParts) {
        const key = `${p.tournament_id}:${p.role}`;
        const list = partByKey.get(key) ?? [];
        list.push(p);
        partByKey.set(key, list);
      }
      for (const [key, ps] of partByKey.entries()) {
        if (ps.length > 1) {
          const teams = new Set(ps.map((p) => p.team_id ?? -1));
          const statuses = new Set(ps.map((p) => p.status));
          if (teams.size > 1 || statuses.size > 1) {
            conflictDetails.push(`conflicting_participation:${key}`);
          }
        }
      }

      // Rank canonical candidate deterministically
      const sorted = [...rows].sort((a, b) => {
        const gpA = gpMembers.has(a.id) ? 1 : 0;
        const gpB = gpMembers.has(b.id) ? 1 : 0;
        if (gpB !== gpA) return gpB - gpA;

        const authA = authMembers.has(a.id) ? 1 : 0;
        const authB = authMembers.has(b.id) ? 1 : 0;
        if (authB !== authA) return authB - authA;

        const activeA = a.account_status === "active" ? 1 : 0;
        const activeB = b.account_status === "active" ? 1 : 0;
        if (activeB !== activeA) return activeB - activeA;

        const directA = groupLinks.filter((l) => l.member_id === a.id && l.status === "active" && l.link_type === "direct_fk").length;
        const directB = groupLinks.filter((l) => l.member_id === b.id && l.status === "active" && l.link_type === "direct_fk").length;
        if (directB !== directA) return directB - directA;

        const scoreA =
          groupLinks.filter((l) => l.member_id === a.id && l.status === "active").length +
          groupRoles.filter((r) => r.member_id === a.id).length;
        const scoreB =
          groupLinks.filter((l) => l.member_id === b.id && l.status === "active").length +
          groupRoles.filter((r) => r.member_id === b.id).length;
        if (scoreB !== scoreA) return scoreB - scoreA;

        const timeDiff = a.created_at.getTime() - b.created_at.getTime();
        if (timeDiff !== 0) return timeDiff;
        return a.id.localeCompare(b.id);
      });

      const canonical = sorted[0]!;
      const secondaries = sorted.slice(1);
      const secondaryIds = secondaries.map((s) => s.id);
      const secondaryIdSet = new Set(secondaryIds);

      const authOwnerConflict =
        authMembers.size > 1 ||
        gpMembers.size > 1 ||
        (authMembers.size === 1 && gpMembers.size === 1 && [...authMembers][0] !== [...gpMembers][0]) ||
        [...authMembers].some((id) => secondaryIdSet.has(id)) ||
        [...gpMembers].some((id) => secondaryIdSet.has(id));

      const secondaryHasActiveSession = [...sessionMembers].some((id) => secondaryIdSet.has(id));

      let classification: DuplicateClassification = "SAFE_CONSOLIDATE_SAME_PERSON";
      let classReason = "Consistent profile, zero demographic/sport/participation/entity conflicts, zero competing auth/claimed GP";

      if (authOwnerConflict) {
        classification = "BLOCK_AUTH_OR_CLAIMED_CONFLICT";
        classReason = "Multiple or split auth identities / claimed Global Players detected";
      } else if (distinctNames > 1 || distinctEmails > 1 || conflictDetails.length > 0) {
        classification = "ESCALATE_CONFLICTING_PROFILE";
        classReason = `Conflicting profile or entity metadata (distinctNames=${distinctNames}, distinctEmails=${distinctEmails}, details=${conflictDetails.join(",") || "none"})`;
      } else if (secondaryHasActiveSession && !options.revokeSecondarySessions) {
        classification = "MANUAL_REVIEW_REQUIRED";
        classReason = "Secondary member holds active member_sessions (pass --revoke-secondary-sessions to resolve explicitly)";
      }

      groups.push({
        maskedMobile: maskMobile(mobile),
        classification,
        reason: classReason,
        canonicalMemberId: classification === "SAFE_CONSOLIDATE_SAME_PERSON" ? canonical.id : null,
        secondaryMemberIds: secondaryIds,
        memberCount: rows.length,
        distinctNames,
        distinctEmails,
        authIdentitiesCount: totalAuth,
        activeSessionsCount: activeSessions.length,
        claimedGpCount: claimedGps.length,
        conflictDetails,
      });

      if (classification !== "SAFE_CONSOLIDATE_SAME_PERSON") {
        escalatedGroups++;
        continue;
      }

      if (options.apply) {
        const applied = await runInGroupTx(client, groupIdx, async () => {
          // Lock all member rows in this group and verify still un-remediated
          const lockedMembers = await client.query<{
            id: string;
            is_mobile_verified: boolean;
            account_status: string;
            metadata_json: Record<string, unknown> | null;
          }>(
            `SELECT id, is_mobile_verified, account_status, metadata_json
             FROM members
             WHERE id = ANY($1)
             ORDER BY id ASC
             FOR UPDATE`,
            [[canonical.id, ...secondaryIds]],
          );

          const stillVerified = lockedMembers.rows.filter((m) => m.is_mobile_verified);
          if (stillVerified.length < 2) {
            return false;
          }

          // Snapshot exact rows before mutation for deterministic rollback
          const [beforeRoles, beforeLinks, beforeSports, beforeParts, beforeOrgSess, beforeMemSess, beforeReports] =
            await Promise.all([
              client.query<RoleRow>(`SELECT id, member_id, role, scope, tournament_id, team_id, match_id FROM member_roles WHERE member_id = ANY($1) ORDER BY id ASC`, [secondaryIds]),
              client.query<LinkRow>(`SELECT id, member_id, source_table, source_record_id, link_type, status FROM member_identity_links WHERE member_id = ANY($1) ORDER BY id ASC`, [secondaryIds]),
              client.query<{ id: number; member_id: string; sport_slug: string }>(`SELECT id, member_id, sport_slug FROM member_sport_profiles WHERE member_id = ANY($1) ORDER BY id ASC`, [secondaryIds]),
              client.query<{ id: number; member_id: string; tournament_id: number; role: string }>(`SELECT id, member_id, tournament_id, role FROM tournament_participations WHERE member_id = ANY($1) ORDER BY id ASC`, [secondaryIds]),
              client.query<{ id: string; member_id: string | null }>(`SELECT id, member_id FROM organizer_sessions WHERE member_id = ANY($1) ORDER BY id ASC`, [secondaryIds]),
              client.query<{ id: string; member_id: string; revoked_at: Date | null }>(`SELECT id, member_id, revoked_at FROM member_sessions WHERE member_id = ANY($1) AND revoked_at IS NULL ORDER BY id ASC`, [secondaryIds]),
              client.query<{ id: number; reporter_member_id: string | null; target_member_id: string | null }>(`SELECT id, reporter_member_id, target_member_id FROM player_identity_reports WHERE reporter_member_id = ANY($1) OR target_member_id = ANY($1) ORDER BY id ASC`, [secondaryIds]),
            ]);

          const movedRoleIds: number[] = [];
          const deletedDuplicateRoleIds: number[] = [];
          const movedLinkIds: number[] = [];
          const deletedDuplicateLinkIds: number[] = [];
          const movedSportProfileIds: number[] = [];
          const deletedDuplicateSportProfileIds: number[] = [];
          const movedParticipationIds: number[] = [];
          const deletedDuplicateParticipationIds: number[] = [];

          for (const secId of secondaryIds) {
            // 1. member_roles: insert missing into canonical, delete secondary's rows (full snapshot in before_json)
            const insRoles = await client.query<{ id: number }>(
              `INSERT INTO member_roles (member_id, role, scope, tournament_id, team_id, match_id)
               SELECT $1, role, scope, tournament_id, team_id, match_id
               FROM member_roles sec_r
               WHERE sec_r.member_id = $2
                 AND NOT EXISTS (
                   SELECT 1 FROM member_roles cur
                   WHERE cur.member_id = $1
                     AND cur.role = sec_r.role
                     AND cur.scope = sec_r.scope
                     AND cur.tournament_id IS NOT DISTINCT FROM sec_r.tournament_id
                     AND cur.team_id IS NOT DISTINCT FROM sec_r.team_id
                     AND cur.match_id IS NOT DISTINCT FROM sec_r.match_id
                 )
               RETURNING id`,
              [canonical.id, secId],
            );
            movedRoleIds.push(...insRoles.rows.map((r) => r.id));

            const delRoles = await client.query<{ id: number }>(
              `DELETE FROM member_roles WHERE member_id = $1 RETURNING id`,
              [secId],
            );
            deletedDuplicateRoleIds.push(...delRoles.rows.map((r) => r.id));

            // 2. member_identity_links: move non-conflicting, delete exact duplicate on secondary
            const updLinks = await client.query<{ id: number }>(
              `UPDATE member_identity_links
               SET member_id = $1, updated_at = NOW()
               WHERE member_id = $2
                 AND NOT EXISTS (
                   SELECT 1 FROM member_identity_links cur
                   WHERE cur.member_id = $1
                     AND cur.source_table = member_identity_links.source_table
                     AND cur.source_record_id = member_identity_links.source_record_id
                 )
               RETURNING id`,
              [canonical.id, secId],
            );
            movedLinkIds.push(...updLinks.rows.map((r) => r.id));

            const delLinks = await client.query<{ id: number }>(
              `DELETE FROM member_identity_links WHERE member_id = $1 RETURNING id`,
              [secId],
            );
            deletedDuplicateLinkIds.push(...delLinks.rows.map((r) => r.id));

            // 3. member_sport_profiles: move non-conflicting, delete identical duplicate (conflicts already escalated)
            const updSports = await client.query<{ id: number }>(
              `UPDATE member_sport_profiles
               SET member_id = $1, updated_at = NOW()
               WHERE member_id = $2
                 AND NOT EXISTS (
                   SELECT 1 FROM member_sport_profiles cur
                   WHERE cur.member_id = $1 AND cur.sport_slug = member_sport_profiles.sport_slug
                 )
               RETURNING id`,
              [canonical.id, secId],
            );
            movedSportProfileIds.push(...updSports.rows.map((r) => r.id));

            const delSports = await client.query<{ id: number }>(
              `DELETE FROM member_sport_profiles WHERE member_id = $1 RETURNING id`,
              [secId],
            );
            deletedDuplicateSportProfileIds.push(...delSports.rows.map((r) => r.id));

            // 4. tournament_participations: move non-conflicting, delete identical duplicate (conflicts already escalated)
            const updParts = await client.query<{ id: number }>(
              `UPDATE tournament_participations
               SET member_id = $1, updated_at = NOW()
               WHERE member_id = $2
                 AND NOT EXISTS (
                   SELECT 1 FROM tournament_participations cur
                   WHERE cur.member_id = $1
                     AND cur.tournament_id = tournament_participations.tournament_id
                     AND cur.role = tournament_participations.role
                 )
               RETURNING id`,
              [canonical.id, secId],
            );
            movedParticipationIds.push(...updParts.rows.map((r) => r.id));

            const delParts = await client.query<{ id: number }>(
              `DELETE FROM tournament_participations WHERE member_id = $1 RETURNING id`,
              [secId],
            );
            deletedDuplicateParticipationIds.push(...delParts.rows.map((r) => r.id));

            // 5. organizer_sessions
            await client.query(`UPDATE organizer_sessions SET member_id = $1 WHERE member_id = $2`, [canonical.id, secId]);

            // 6. member_sessions: revoke active secondary sessions
            if (options.revokeSecondarySessions) {
              await client.query(
                `UPDATE member_sessions SET revoked_at = NOW() WHERE member_id = $1 AND revoked_at IS NULL`,
                [secId],
              );
            }

            // 7. player_identity_reports (logical references)
            await client.query(
              `UPDATE player_identity_reports SET reporter_member_id = $1, updated_at = NOW() WHERE reporter_member_id = $2`,
              [canonical.id, secId],
            );
            await client.query(
              `UPDATE player_identity_reports SET target_member_id = $1, updated_at = NOW() WHERE target_member_id = $2`,
              [canonical.id, secId],
            );

            // 8. Preserve secondary member row; mark unverified historical duplicate
            await client.query(
              `UPDATE members
               SET is_mobile_verified = false,
                   account_status = 'deactivated',
                   metadata_json = COALESCE(metadata_json, '{}'::jsonb) || jsonb_build_object(
                     'mergedIntoMemberId', $1::text,
                     'remediatedAt', NOW()::text,
                     'remediationReason', $3::text
                   ),
                   updated_at = NOW()
               WHERE id = $2`,
              [canonical.id, secId, reason],
            );
          }

          const beforeJson = {
            members: lockedMembers.rows.map((m) => ({
              id: m.id,
              is_mobile_verified: m.is_mobile_verified,
              account_status: m.account_status,
              metadata_json: m.metadata_json,
            })),
            secondaryRoles: beforeRoles.rows,
            secondaryIdentityLinks: beforeLinks.rows,
            secondarySportProfiles: beforeSports.rows,
            secondaryParticipations: beforeParts.rows,
            secondaryOrganizerSessions: beforeOrgSess.rows,
            secondaryActiveMemberSessions: beforeMemSess.rows.map((s) => ({ id: s.id, member_id: s.member_id })),
            identityReports: beforeReports.rows,
          };

          const afterJson = {
            canonicalMemberId: canonical.id,
            deactivatedSecondaryMemberIds: secondaryIds,
            createdRoleIdsOnCanonical: movedRoleIds,
            removedDuplicateRoleIds: deletedDuplicateRoleIds,
            movedIdentityLinkIds: movedLinkIds,
            removedDuplicateLinkIds: deletedDuplicateLinkIds,
            movedSportProfileIds,
            removedDuplicateSportProfileIds: deletedDuplicateSportProfileIds,
            movedParticipationIds,
            removedDuplicateParticipationIds: deletedDuplicateParticipationIds,
            repointedOrganizerSessionIds: beforeOrgSess.rows.map((s) => s.id),
            revokedMemberSessionIds: options.revokeSecondarySessions ? beforeMemSess.rows.map((s) => s.id) : [],
            repointedIdentityReportIds: beforeReports.rows.map((r) => r.id),
          };

          const changesJson = {
            canonicalMemberId: canonical.id,
            secondaryCount: secondaryIds.length,
            rolesInserted: movedRoleIds.length,
            linksMoved: movedLinkIds.length,
            reportsRepointed: beforeReports.rows.length,
          };

          await client.query(
            `INSERT INTO platform_audit_events (
               event_category, event_action, event_severity, outcome,
               actor_type, resource_type, resource_id, summary, reason,
               before_json, after_json, changes_json, metadata_json, source
             )
             VALUES (
               'security', 'member_identity.duplicate_consolidated', 'warning', 'success',
               'system', 'member', $1, $2, $3,
               $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, 'api'
             )`,
            [
              canonical.id,
              `Consolidated ${secondaryIds.length} duplicate historical member row(s) into ${canonical.id}`,
              reason,
              JSON.stringify(beforeJson),
              JSON.stringify(afterJson),
              JSON.stringify(changesJson),
              JSON.stringify({
                canonicalMemberId: canonical.id,
                secondaryMemberIds: secondaryIds,
                maskedMobile: maskMobile(mobile),
              }),
            ],
          );

          return true;
        });

        if (applied) {
          consolidatedGroups++;
        } else {
          skippedAlreadyRemediated++;
        }
      }
    }

    log(
      `[remediate] Analyzed ${groups.length} duplicate group(s): safe=${groups.length - escalatedGroups}, escalated=${escalatedGroups}, applied=${consolidatedGroups}, skipped=${skippedAlreadyRemediated}`,
    );
    return { groups, consolidatedGroups, escalatedGroups, skippedAlreadyRemediated };
  } finally {
    if (lockAcquired) {
      await client.query("SELECT pg_advisory_unlock($1)", [REMEDIATION_LOCK_KEY]).catch(() => {});
    }
  }
}

/**
 * Deterministically roll back a single consolidated group using the before_json snapshot
 * stored in platform_audit_events, without deleting any historical member rows.
 */
export async function rollbackConsolidatedMemberGroup(
  client: pg.Client | pg.PoolClient,
  auditEventId: number,
  reason: string,
): Promise<{ canonicalMemberId: string; restoredSecondaryIds: string[] }> {
  const evRes = await client.query<{
    id: number;
    event_action: string;
    before_json: {
      members: Array<{ id: string; is_mobile_verified: boolean; account_status: string; metadata_json: Record<string, unknown> | null }>;
      secondaryRoles: RoleRow[];
      secondaryIdentityLinks: LinkRow[];
      secondarySportProfiles: Array<{ id: number; member_id: string; sport_slug: string }>;
      secondaryParticipations: Array<{ id: number; member_id: string; tournament_id: number; role: string }>;
      secondaryOrganizerSessions: Array<{ id: string; member_id: string | null }>;
      identityReports: Array<{ id: number; reporter_member_id: string | null; target_member_id: string | null }>;
    };
    after_json: {
      canonicalMemberId: string;
      deactivatedSecondaryMemberIds: string[];
      createdRoleIdsOnCanonical: number[];
      movedIdentityLinkIds: number[];
      movedSportProfileIds: number[];
      movedParticipationIds: number[];
    };
  }>(
    `SELECT id, event_action, before_json, after_json
     FROM platform_audit_events
     WHERE id = $1`,
    [auditEventId],
  );

  const ev = evRes.rows[0];
  if (!ev || ev.event_action !== "member_identity.duplicate_consolidated") {
    throw new Error(`Audit event ${auditEventId} is not a duplicate consolidation event.`);
  }

  return runInGroupTx(client, auditEventId, async () => {
    const { before_json: before, after_json: after } = ev;

    // 1. Restore member rows
    for (const m of before.members) {
      await client.query(
        `UPDATE members
         SET is_mobile_verified = $1, account_status = $2, metadata_json = $3::jsonb, updated_at = NOW()
         WHERE id = $4`,
        [m.is_mobile_verified, m.account_status, m.metadata_json ? JSON.stringify(m.metadata_json) : null, m.id],
      );
    }

    // 2. Remove roles newly inserted onto canonical and restore secondary roles
    if (after.createdRoleIdsOnCanonical.length > 0) {
      await client.query(`DELETE FROM member_roles WHERE id = ANY($1)`, [after.createdRoleIdsOnCanonical]);
    }
    for (const r of before.secondaryRoles) {
      await client.query(
        `INSERT INTO member_roles (id, member_id, role, scope, tournament_id, team_id, match_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET member_id = EXCLUDED.member_id`,
        [r.id, r.member_id, r.role, r.scope, r.tournament_id, r.team_id, r.match_id],
      );
    }

    // 3. Restore identity links
    for (const l of before.secondaryIdentityLinks) {
      await client.query(
        `INSERT INTO member_identity_links (id, member_id, source_table, source_record_id, link_type, status)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET member_id = EXCLUDED.member_id, updated_at = NOW()`,
        [l.id, l.member_id, l.source_table, l.source_record_id, l.link_type, l.status],
      );
    }

    // 4. Restore moved sport profiles & tournament participations
    for (const sp of before.secondarySportProfiles) {
      if (after.movedSportProfileIds.includes(sp.id)) {
        await client.query(`UPDATE member_sport_profiles SET member_id = $1, updated_at = NOW() WHERE id = $2`, [sp.member_id, sp.id]);
      }
    }
    for (const p of before.secondaryParticipations) {
      if (after.movedParticipationIds.includes(p.id)) {
        await client.query(`UPDATE tournament_participations SET member_id = $1, updated_at = NOW() WHERE id = $2`, [p.member_id, p.id]);
      }
    }

    // 5. Restore organizer_sessions & player_identity_reports
    for (const s of before.secondaryOrganizerSessions) {
      await client.query(`UPDATE organizer_sessions SET member_id = $1 WHERE id = $2`, [s.member_id, s.id]);
    }
    for (const rep of before.identityReports) {
      await client.query(
        `UPDATE player_identity_reports
         SET reporter_member_id = $1, target_member_id = $2, updated_at = NOW()
         WHERE id = $3`,
        [rep.reporter_member_id, rep.target_member_id, rep.id],
      );
    }

    await client.query(
      `INSERT INTO platform_audit_events (
         event_category, event_action, event_severity, outcome,
         actor_type, resource_type, resource_id, summary, reason, metadata_json, source
       )
       VALUES (
         'security', 'member_identity.duplicate_consolidation_rolled_back', 'warning', 'success',
         'system', 'member', $1, $2, $3, $4::jsonb, 'api'
       )`,
      [
        after.canonicalMemberId,
        `Rolled back duplicate member consolidation audit event #${auditEventId}`,
        reason,
        JSON.stringify({ rolledBackAuditEventId: auditEventId, restoredSecondaryIds: after.deactivatedSecondaryMemberIds }),
      ],
    );

    return {
      canonicalMemberId: after.canonicalMemberId,
      restoredSecondaryIds: after.deactivatedSecondaryMemberIds,
    };
  });
}

async function cli() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const revokeSecondarySessions = args.includes("--revoke-secondary-sessions");
  const reasonArg = args.find((a) => a.startsWith("--reason="))?.slice("--reason=".length);
  if (apply && (!reasonArg || reasonArg.trim().length < 5)) {
    console.error("[remediate] --apply requires --reason=\"...\" (min 5 chars).");
    process.exit(1);
  }

  loadAppEnv();
  const client = new pg.Client({
    connectionString: resolveDirectDatabaseUrl(),
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    if (!apply) {
      await client.query("BEGIN TRANSACTION READ ONLY");
      const res = await analyzeAndRemediateDuplicateMembers(client, { apply: false });
      await client.query("COMMIT");
      console.log(JSON.stringify({ mode: "dry-run", ...res }, null, 2));
    } else {
      const res = await analyzeAndRemediateDuplicateMembers(client, {
        apply: true,
        reason: reasonArg,
        revokeSecondarySessions,
      });
      console.log(JSON.stringify({ mode: "apply", ...res }, null, 2));
    }
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[remediate] Failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("remediate-duplicate-members.ts")) {
  void cli();
}
