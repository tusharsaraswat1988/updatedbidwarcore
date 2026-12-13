import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  db,
  globalPlayersTable,
  memberAuthIdentitiesTable,
  memberIdentityLinksTable,
  memberRolesTable,
  membersTable,
  playersTable,
  playerSportProfilesTable,
  tournamentsTable,
  generateMemberId,
} from "@workspace/db";
import type { GlobalPlayer, Member, MemberSession, Player } from "@workspace/db";
import { createMemberSession } from "@workspace/db/member-auth";
import { parseIndianMobile } from "@workspace/api-base/mobile";
import { setMemberPin, hasMemberPin } from "./player-pin-service";
import { serializeGlobalPlayerWithProfiles } from "./master-sports/global-player-response";
import { serializePlayerWithSpecifications } from "./player-spec-response";

export type IdentityLookupState =
  | "verified_pin_required"
  | "verified_pin_setup_required"
  | "legacy_claimable"
  | "ambiguous_conflict"
  | "under_admin_review"
  | "new_player";

export type IdentityLookupResult = {
  state: IdentityLookupState;
  registeredInTournament: boolean;
  hasPin: boolean;
};

function mobileVariants(normalized: string): string[] {
  const digits = normalized.replace(/\D/g, "");
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  return Array.from(new Set([ten, `91${ten}`, `+91${ten}`, `0${ten}`]));
}

async function findMatchingTournamentPlayers(normalizedMobile: string): Promise<Player[]> {
  const variants = mobileVariants(normalizedMobile);
  const rows = await db
    .select()
    .from(playersTable)
    .where(inArray(playersTable.mobileNumber, variants))
    .orderBy(desc(playersTable.createdAt));

  return rows.filter((p) => {
    const parsed = parseIndianMobile(p.mobileNumber);
    return parsed.ok && parsed.normalized === normalizedMobile;
  });
}

function isHistoricalMatchAmbiguous(
  gp: GlobalPlayer | null,
  playerRows: Player[],
): boolean {
  const gpIds = new Set(
    playerRows
      .map((p) => p.globalPlayerId)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  );

  if (gpIds.size > 1) return true;
  if (gp && gpIds.size === 1 && !gpIds.has(gp.id)) return true;

  // If unlinked or multiple historical rows exist with distinct names, do not auto-claim/merge
  // (e.g., parent/child or squadmates sharing a mobile number).
  const distinctNames = new Set(
    playerRows
      .map((p) => p.name.trim().toLowerCase().replace(/\s+/g, " "))
      .filter(Boolean),
  );
  if (gpIds.size === 0 && distinctNames.size > 1) {
    return true;
  }

  return false;
}

/**
 * Public-safe identity state lookup by normalized mobile.
 * Never returns PII (name, email, photo, etc.) prior to authentication.
 */
export async function lookupPlayerIdentityStatus(
  normalizedMobile: string,
  tournamentId?: number,
): Promise<IdentityLookupResult> {
  const variants = mobileVariants(normalizedMobile);
  const [verifiedMember] = await db
    .select()
    .from(membersTable)
    .where(
      and(
        inArray(membersTable.primaryMobile, variants),
        eq(membersTable.isMobileVerified, true),
      ),
    )
    .limit(1);

  const [gp] = await db
    .select()
    .from(globalPlayersTable)
    .where(inArray(globalPlayersTable.mobileNumber, variants))
    .limit(1);

  const playerRows = await findMatchingTournamentPlayers(normalizedMobile);
  const registeredInTournament =
    tournamentId !== undefined
      ? playerRows.some((p) => p.tournamentId === tournamentId)
      : false;

  if (gp?.ownershipStatus === "under_admin_review") {
    return {
      state: "under_admin_review",
      registeredInTournament,
      hasPin: false,
    };
  }

  if (verifiedMember) {
    const pinExists = await hasMemberPin(verifiedMember.id);
    return {
      state: pinExists ? "verified_pin_required" : "verified_pin_setup_required",
      registeredInTournament,
      hasPin: pinExists,
    };
  }

  if (gp && (gp.ownershipStatus === "claimed" || gp.ownershipStatus === "verified") && gp.ownerMemberId) {
    const pinExists = await hasMemberPin(gp.ownerMemberId);
    return {
      state: pinExists ? "verified_pin_required" : "verified_pin_setup_required",
      registeredInTournament,
      hasPin: pinExists,
    };
  }

  if (isHistoricalMatchAmbiguous(gp ?? null, playerRows)) {
    return {
      state: "ambiguous_conflict",
      registeredInTournament,
      hasPin: false,
    };
  }

  if (gp || playerRows.length > 0) {
    return {
      state: "legacy_claimable",
      registeredInTournament,
      hasPin: false,
    };
  }

  return {
    state: "new_player",
    registeredInTournament,
    hasPin: false,
  };
}

export type ClaimCandidateResult =
  | {
      status: "claimable";
      globalPlayer: {
        id: string;
        canonicalName: string;
        city: string | null;
        sport: string;
        defaultRole: string | null;
        photoUrl: string | null;
        age: number | null;
        gender: string | null;
        appearancesCount: number;
      };
    }
  | {
      status: "ambiguous_conflict" | "already_claimed" | "under_admin_review" | "not_found";
    };

/**
 * Resolve claimable legacy profile ONLY after OTP verification succeeds.
 */
export async function getClaimCandidateAfterOtp(
  normalizedMobile: string,
): Promise<ClaimCandidateResult> {
  const variants = mobileVariants(normalizedMobile);
  const [gp] = await db
    .select()
    .from(globalPlayersTable)
    .where(inArray(globalPlayersTable.mobileNumber, variants))
    .limit(1);

  if (gp?.ownershipStatus === "under_admin_review") {
    return { status: "under_admin_review" };
  }
  if (gp && (gp.ownershipStatus === "claimed" || gp.ownershipStatus === "verified") && gp.ownerMemberId) {
    return { status: "already_claimed" };
  }

  const playerRows = await findMatchingTournamentPlayers(normalizedMobile);
  if (isHistoricalMatchAmbiguous(gp ?? null, playerRows)) {
    return { status: "ambiguous_conflict" };
  }

  if (!gp && playerRows.length === 0) {
    return { status: "not_found" };
  }

  const latest = playerRows[0];
  return {
    status: "claimable",
    globalPlayer: {
      id: gp?.id ?? latest?.globalPlayerId ?? `pending_${latest!.id}`,
      canonicalName: gp?.canonicalName ?? latest!.name,
      city: gp?.city ?? latest?.city ?? null,
      sport: gp?.sport ?? "cricket",
      defaultRole: gp?.defaultRole ?? latest?.role ?? null,
      photoUrl: gp?.photoUrl ?? latest?.photoUrl ?? null,
      age: gp?.age ?? latest?.age ?? null,
      gender: gp?.gender ?? latest?.gender ?? null,
      appearancesCount: playerRows.length,
    },
  };
}

export type ClaimOutcome =
  | {
      ok: true;
      member: Member;
      globalPlayer: GlobalPlayer;
      session: MemberSession;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
    };

/**
 * Explicitly claim an unambiguous legacy profile after OTP verification and set 4-digit PIN.
 * Never overwrites an already-claimed identity or merges ambiguous records.
 */
export async function claimLegacyPlayerIdentity(input: {
  normalizedMobile: string;
  pin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<ClaimOutcome> {
  const candidate = await getClaimCandidateAfterOtp(input.normalizedMobile);
  if (candidate.status === "already_claimed") {
    return {
      ok: false,
      status: 409,
      code: "ALREADY_CLAIMED",
      error: "This profile is already claimed and verified. Please sign in with your 4-digit PIN or use Forgot PIN.",
    };
  }
  if (candidate.status === "ambiguous_conflict" || candidate.status === "under_admin_review") {
    return {
      ok: false,
      status: 409,
      code: "IDENTITY_CONFLICT",
      error: "Multiple or conflicted profiles are associated with this mobile number. Please submit a Report to Admin for safe review.",
    };
  }
  if (candidate.status !== "claimable") {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      error: "No legacy player profile found for this mobile number.",
    };
  }
  const claimedProfile = candidate.globalPlayer;

  const playerRows = await findMatchingTournamentPlayers(input.normalizedMobile);

  return await db.transaction(async (tx) => {
    const now = new Date();

    // 1. Resolve or create canonical Member (one verified mobile = one member)
    const [existingMember] = await tx
      .select()
      .from(membersTable)
      .where(
        and(
          eq(membersTable.primaryMobile, input.normalizedMobile),
          eq(membersTable.isMobileVerified, true),
        ),
      )
      .limit(1);

    let member = existingMember;
    if (!member) {
      const [createdMember] = await tx
        .insert(membersTable)
        .values({
          id: generateMemberId(),
          displayName: claimedProfile.canonicalName,
          primaryMobile: input.normalizedMobile,
          isMobileVerified: true,
          city: claimedProfile.city,
          gender: claimedProfile.gender,
          avatarUrl: claimedProfile.photoUrl,
          accountStatus: "active",
        })
        .returning();
      member = createdMember!;
    }

    // 2. Ensure player role on member
    const [existingRole] = await tx
      .select()
      .from(memberRolesTable)
      .where(and(eq(memberRolesTable.memberId, member.id), eq(memberRolesTable.role, "player")))
      .limit(1);
    if (!existingRole) {
      await tx.insert(memberRolesTable).values({
        memberId: member.id,
        role: "player",
        scope: "global",
      });
    }

    // 3. Ensure phone_otp auth identity
    const [existingPhoneAuth] = await tx
      .select()
      .from(memberAuthIdentitiesTable)
      .where(
        and(
          eq(memberAuthIdentitiesTable.provider, "phone_otp"),
          eq(memberAuthIdentitiesTable.normalizedIdentifier, input.normalizedMobile),
        ),
      )
      .limit(1);
    if (!existingPhoneAuth) {
      await tx.insert(memberAuthIdentitiesTable).values({
        memberId: member.id,
        provider: "phone_otp",
        providerSubject: input.normalizedMobile,
        normalizedIdentifier: input.normalizedMobile,
        isVerified: true,
        isEnabled: true,
      });
    }

    // 4. Set 4-digit PIN
    const pinIdentity = await setMemberPin(member.id, input.normalizedMobile, input.pin, tx);

    // 5. Resolve or create Global Player and bind ownership
    let [gp] = await tx
      .select()
      .from(globalPlayersTable)
      .where(eq(globalPlayersTable.mobileNumber, input.normalizedMobile))
      .limit(1);

    if (gp) {
      if ((gp.ownershipStatus === "claimed" || gp.ownershipStatus === "verified") && gp.ownerMemberId && gp.ownerMemberId !== member.id) {
        throw new Error("GLOBAL_PLAYER_ALREADY_OWNED");
      }
      const [updatedGp] = await tx
        .update(globalPlayersTable)
        .set({
          ownershipStatus: "verified",
          ownerMemberId: member.id,
          claimedAt: gp.claimedAt ?? now,
          verifiedAt: now,
          updatedAt: now,
        })
        .where(eq(globalPlayersTable.id, gp.id))
        .returning();
      gp = updatedGp!;
    } else {
      const latest = playerRows[0];
      const gpId = `gp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      const [createdGp] = await tx
        .insert(globalPlayersTable)
        .values({
          id: gpId,
          canonicalName: claimedProfile.canonicalName,
          mobileNumber: input.normalizedMobile,
          sport: claimedProfile.sport || "cricket",
          defaultRole: claimedProfile.defaultRole,
          city: claimedProfile.city,
          age: claimedProfile.age,
          gender: claimedProfile.gender,
          photoUrl: claimedProfile.photoUrl,
          auctionPlayerId: latest?.id ?? null,
          ownershipStatus: "verified",
          ownerMemberId: member.id,
          claimedAt: now,
          verifiedAt: now,
        })
        .returning();
      gp = createdGp!;
    }

    // 6. Link member_identity_links
    await tx
      .insert(memberIdentityLinksTable)
      .values({
        memberId: member.id,
        sourceTable: "global_players",
        sourceRecordId: gp.id,
        linkType: "verified_phone",
        confidenceScore: 100,
        status: "active",
        provenanceJson: { verifiedVia: "phone_otp_claim", claimedAt: now.toISOString() },
      })
      .onConflictDoNothing();

    // 7. Backfill globalPlayerId only on unlinked tournament rows for this mobile
    const unlinkedIds = playerRows.filter((p) => !p.globalPlayerId).map((p) => p.id);
    if (unlinkedIds.length > 0) {
      await tx
        .update(playersTable)
        .set({ globalPlayerId: gp.id })
        .where(and(inArray(playersTable.id, unlinkedIds), isNull(playersTable.globalPlayerId)));
    }

    // 8. Create member session
    const session = await createMemberSession(tx, {
      memberId: member.id,
      authIdentityId: pinIdentity.id,
      ipAddress: input.ipAddress ?? undefined,
      userAgent: input.userAgent ?? undefined,
    });

    return { ok: true as const, member, globalPlayer: gp, session };
  });
}

/**
 * Create canonical Member + Global Player + 4-digit PIN for a genuinely new player
 * after OTP verification. Never overwrites an existing Global Player.
 */
export async function createVerifiedNewPlayerIdentity(input: {
  normalizedMobile: string;
  name: string;
  city?: string | null;
  age?: number | null;
  gender?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  photoPublicId?: string | null;
  sport?: string | null;
  role?: string | null;
  pin: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<ClaimOutcome> {
  return await db.transaction(async (tx) => {
    const now = new Date();

    const [existingMember] = await tx
      .select()
      .from(membersTable)
      .where(
        and(
          eq(membersTable.primaryMobile, input.normalizedMobile),
          eq(membersTable.isMobileVerified, true),
        ),
      )
      .limit(1);

    const [existingGp] = await tx
      .select()
      .from(globalPlayersTable)
      .where(eq(globalPlayersTable.mobileNumber, input.normalizedMobile))
      .limit(1);

    if (existingMember || existingGp) {
      return {
        ok: false as const,
        status: 409,
        code: "IDENTITY_EXISTS",
        error: "An identity with this mobile number already exists. Please sign in with your PIN or claim your profile.",
      };
    }

    const [member] = await tx
      .insert(membersTable)
      .values({
        id: generateMemberId(),
        displayName: input.name.trim(),
        primaryMobile: input.normalizedMobile,
        primaryEmail: input.email ?? null,
        isMobileVerified: true,
        city: input.city ?? null,
        gender: input.gender ?? null,
        avatarUrl: input.photoUrl ?? null,
        avatarPublicId: input.photoPublicId ?? null,
        accountStatus: "active",
      })
      .returning();

    await tx.insert(memberRolesTable).values({
      memberId: member!.id,
      role: "player",
      scope: "global",
    });

    await tx.insert(memberAuthIdentitiesTable).values({
      memberId: member!.id,
      provider: "phone_otp",
      providerSubject: input.normalizedMobile,
      normalizedIdentifier: input.normalizedMobile,
      isVerified: true,
      isEnabled: true,
    });

    const pinIdentity = await setMemberPin(member!.id, input.normalizedMobile, input.pin, tx);

    const gpId = `gp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const [gp] = await tx
      .insert(globalPlayersTable)
      .values({
        id: gpId,
        canonicalName: input.name.trim(),
        displayName: input.name.trim(),
        mobileNumber: input.normalizedMobile,
        email: input.email ?? null,
        sport: (input.sport ?? "cricket").trim().toLowerCase(),
        defaultRole: input.role ?? null,
        city: input.city ?? null,
        age: input.age ?? null,
        gender: input.gender ?? null,
        photoUrl: input.photoUrl ?? null,
        photoPublicId: input.photoPublicId ?? null,
        ownershipStatus: "verified",
        ownerMemberId: member!.id,
        claimedAt: now,
        verifiedAt: now,
      })
      .returning();

    await tx.insert(memberIdentityLinksTable).values({
      memberId: member!.id,
      sourceTable: "global_players",
      sourceRecordId: gp!.id,
      linkType: "verified_phone",
      confidenceScore: 100,
      status: "active",
      provenanceJson: { verifiedVia: "phone_otp_signup", createdAt: now.toISOString() },
    });

    const session = await createMemberSession(tx, {
      memberId: member!.id,
      authIdentityId: pinIdentity.id,
      ipAddress: input.ipAddress ?? undefined,
      userAgent: input.userAgent ?? undefined,
    });

    return { ok: true as const, member: member!, globalPlayer: gp!, session };
  });
}

/**
 * Load authenticated Member's canonical Global Player profile + optional tournament registration.
 */
export async function loadAuthenticatedMemberPlayerProfile(
  memberId: string,
  tournamentId?: number,
) {
  const [member] = await db
    .select()
    .from(membersTable)
    .where(eq(membersTable.id, memberId))
    .limit(1);
  if (!member) return null;

  const [gp] = await db
    .select()
    .from(globalPlayersTable)
    .where(eq(globalPlayersTable.ownerMemberId, member.id))
    .limit(1);

  const sportProfiles = gp
    ? await db
        .select()
        .from(playerSportProfilesTable)
        .where(eq(playerSportProfilesTable.globalPlayerId, gp.id))
    : [];

  let tournamentPlayer: Record<string, unknown> | null = null;
  if (tournamentId !== undefined) {
    const conditions = [eq(playersTable.tournamentId, tournamentId)];
    if (gp) {
      conditions.push(
        or(
          eq(playersTable.globalPlayerId, gp.id),
          ...(member.primaryMobile
            ? [inArray(playersTable.mobileNumber, mobileVariants(member.primaryMobile))]
            : []),
        )!,
      );
    } else if (member.primaryMobile) {
      conditions.push(inArray(playersTable.mobileNumber, mobileVariants(member.primaryMobile)));
    }

    const [pRow] = await db
      .select()
      .from(playersTable)
      .where(and(...conditions))
      .limit(1);

    if (pRow) {
      tournamentPlayer = await serializePlayerWithSpecifications(pRow, "private");
    }
  }

  return {
    member: {
      id: member.id,
      displayName: member.displayName,
      primaryMobile: member.primaryMobile,
      primaryEmail: member.primaryEmail,
      isMobileVerified: member.isMobileVerified,
    },
    globalPlayer: gp ? await serializeGlobalPlayerWithProfiles(gp, "private") : null,
    sportProfiles,
    tournamentPlayer,
  };
}
