import { Router } from "express";
import { db } from "@workspace/db";
import { globalPlayersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { parseIndianMobile } from "@workspace/api-base/mobile";
import { isPlayerSportProfilesEnabled } from "@workspace/api-base/player-sport-profiles";
import { heavyLimiter } from "../lib/rate-limiters";
import { isAccountOrAdmin } from "../middleware/require-organizer";
import {
  privateGlobalPlayerIdentitySearchSerializer,
  privateGlobalPlayerSearchSerializer,
  publicGlobalPlayerIdentitySearchSerializer,
  publicGlobalPlayerSearchSerializer,
} from "../lib/serializers/global-player";
import { serializeGlobalPlayerWithProfiles } from "../lib/master-sports/global-player-response";
import { playerSportProfileService } from "../lib/master-sports/player-sport-profile-service";
import { isPlayerSpecsV2Enabled } from "@workspace/api-base/player-specs-v2";
import { playerSpecificationService } from "../lib/player-specification-service";
import { commitCloudinaryImageWrite } from "../lib/cloudinary-media-service";
import { parseCloudinaryPublicIdFromUrl } from "@workspace/api-base/cloudinary-media";

async function attachSpecificationsToSearchRows(
  rows: Array<Record<string, unknown> & { id: number }>,
): Promise<Array<Record<string, unknown>>> {
  if (!isPlayerSpecsV2Enabled() || rows.length === 0) return rows;

  const specsMap = await playerSpecificationService.getSpecificationsForPlayers(
    rows.map((row) => row.id),
  );

  return rows.map((row) => {
    const specifications = specsMap.get(row.id) ?? [];
    return {
      ...row,
      specifications: specifications.map((spec) => ({
        specGroupId: spec.specGroupId,
        groupName: spec.groupName,
        value: spec.value,
      })),
    };
  });
}

const cloudinaryImageUrl = z
  .string()
  .optional()
  .refine(
    (v) => !v || v.startsWith("https://res.cloudinary.com/"),
    "Image URL must be a Cloudinary HTTPS URL (https://res.cloudinary.com/...)",
  );

const router = Router();

router.get("/global-players/search", heavyLimiter, async (req, res) => {
  if (!isAccountOrAdmin(req) && !req.jwtUser?.isAdmin) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const q = String(req.query.q || "").trim();
  const limit = Math.min(parseInt(String(req.query.limit || "10")), 50);
  const sportFilter = String(req.query.sport || "").trim().toLowerCase() || null;
  const profilesEnabled = isPlayerSportProfilesEnabled();

  if (q.length < 2) {
    res.json([]);
    return;
  }

  const pattern = `%${q}%`;
  const mobilePrefix = `${q}%`;

  try {
    const result = profilesEnabled
      ? await db.execute(sql`
          WITH player_candidates AS (
            SELECT
              p.id,
              p.name,
              p.mobile_number,
              p.email,
              p.city,
              p.age,
              p.gender,
              p.role,
              p.photo_url,
              p.can_bat,
              p.can_bowl,
              p.can_keep,
              p.batting_hand,
              p.batting_specialization,
              p.bowling_arm,
              p.bowling_specialization,
              p.batting_style,
              p.bowling_style,
              p.specialization,
              p.jersey_number,
              p.jersey_size,
              p.achievements,
              p.crichero_url,
              p.availability_dates,
              p.global_player_id,
              p.base_price,
              t.sport AS tournament_sport,
              ROW_NUMBER() OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY
                  CASE WHEN ${sportFilter}::text IS NOT NULL AND lower(t.sport) = ${sportFilter} THEN 0 ELSE 1 END,
                  p.created_at DESC
              ) AS rn,
              FIRST_VALUE(p.email) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.email IS NOT NULL AND p.email != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_email,
              FIRST_VALUE(p.city) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.city IS NOT NULL AND p.city != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_city,
              FIRST_VALUE(p.age) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.age IS NOT NULL THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_age,
              FIRST_VALUE(p.gender) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.gender IS NOT NULL AND p.gender != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_gender,
              FIRST_VALUE(p.photo_url) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.photo_url IS NOT NULL AND p.photo_url != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_photo_url,
              FIRST_VALUE(p.jersey_number) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.jersey_number IS NOT NULL AND p.jersey_number != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_jersey_number,
              FIRST_VALUE(p.jersey_size) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.jersey_size IS NOT NULL AND p.jersey_size != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_jersey_size,
              FIRST_VALUE(p.achievements) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.achievements IS NOT NULL AND p.achievements != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_achievements,
              FIRST_VALUE(p.crichero_url) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.crichero_url IS NOT NULL AND p.crichero_url != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_crichero_url,
              FIRST_VALUE(p.availability_dates) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.availability_dates IS NOT NULL AND p.availability_dates != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_availability_dates,
              COUNT(*) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
              ) AS appearance_count
            FROM players p
            INNER JOIN tournaments t ON t.id = p.tournament_id
            WHERE
              (${sportFilter}::text IS NULL OR lower(t.sport) = ${sportFilter})
              AND (
                p.name ILIKE ${pattern}
                OR p.mobile_number LIKE ${mobilePrefix}
                OR p.global_player_id = ${q}
              )
          )
          SELECT
            id,
            name,
            mobile_number AS "mobileNumber",
            effective_email AS email,
            effective_city AS city,
            effective_age AS age,
            effective_gender AS gender,
            role,
            effective_photo_url AS "photoUrl",
            can_bat AS "canBat",
            can_bowl AS "canBowl",
            can_keep AS "canKeep",
            batting_hand AS "battingHand",
            batting_specialization AS "battingSpecialization",
            bowling_arm AS "bowlingArm",
            bowling_specialization AS "bowlingSpecialization",
            batting_style AS "battingStyle",
            bowling_style AS "bowlingStyle",
            specialization,
            effective_jersey_number AS "jerseyNumber",
            effective_jersey_size AS "jerseySize",
            effective_achievements AS achievements,
            effective_crichero_url AS "cricheroUrl",
            effective_availability_dates AS "availabilityDates",
            global_player_id AS "globalPlayerId",
            base_price AS "basePrice",
            tournament_sport AS sport,
            appearance_count::int AS "appearanceCount"
          FROM player_candidates
          WHERE rn = 1
          ORDER BY appearance_count DESC, name ASC
          LIMIT ${limit}
        `)
      : await db.execute(sql`
          WITH player_candidates AS (
            SELECT
              p.id,
              p.name,
              p.mobile_number,
              p.email,
              p.city,
              p.age,
              p.gender,
              p.role,
              p.photo_url,
              p.can_bat,
              p.can_bowl,
              p.can_keep,
              p.batting_hand,
              p.batting_specialization,
              p.bowling_arm,
              p.bowling_specialization,
              p.batting_style,
              p.bowling_style,
              p.specialization,
              p.jersey_number,
              p.jersey_size,
              p.achievements,
              p.crichero_url,
              p.availability_dates,
              p.global_player_id,
              p.base_price,
              ROW_NUMBER() OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY
                  CASE WHEN ${sportFilter}::text IS NOT NULL AND lower(t.sport) = ${sportFilter} THEN 0 ELSE 1 END,
                  p.created_at DESC
              ) AS rn,
              FIRST_VALUE(p.email) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.email IS NOT NULL AND p.email != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_email,
              FIRST_VALUE(p.city) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.city IS NOT NULL AND p.city != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_city,
              FIRST_VALUE(p.age) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.age IS NOT NULL THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_age,
              FIRST_VALUE(p.gender) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.gender IS NOT NULL AND p.gender != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_gender,
              FIRST_VALUE(p.photo_url) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.photo_url IS NOT NULL AND p.photo_url != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_photo_url,
              FIRST_VALUE(p.jersey_number) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.jersey_number IS NOT NULL AND p.jersey_number != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_jersey_number,
              FIRST_VALUE(p.jersey_size) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.jersey_size IS NOT NULL AND p.jersey_size != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_jersey_size,
              FIRST_VALUE(p.achievements) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.achievements IS NOT NULL AND p.achievements != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_achievements,
              FIRST_VALUE(p.crichero_url) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.crichero_url IS NOT NULL AND p.crichero_url != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_crichero_url,
              FIRST_VALUE(p.availability_dates) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
                ORDER BY CASE WHEN p.availability_dates IS NOT NULL AND p.availability_dates != '' THEN 0 ELSE 1 END, p.created_at DESC
              ) AS effective_availability_dates,
              COUNT(*) OVER (
                PARTITION BY COALESCE(p.mobile_number, p.id::text)
              ) AS appearance_count
            FROM players p
            INNER JOIN tournaments t ON t.id = p.tournament_id
            WHERE
              (${sportFilter}::text IS NULL OR lower(t.sport) = ${sportFilter})
              AND (
                p.name ILIKE ${pattern}
                OR p.mobile_number LIKE ${mobilePrefix}
                OR p.global_player_id = ${q}
              )
          )
          SELECT
            id,
            name,
            mobile_number AS "mobileNumber",
            effective_email AS email,
            effective_city AS city,
            effective_age AS age,
            effective_gender AS gender,
            role,
            effective_photo_url AS "photoUrl",
            can_bat AS "canBat",
            can_bowl AS "canBowl",
            can_keep AS "canKeep",
            batting_hand AS "battingHand",
            batting_specialization AS "battingSpecialization",
            bowling_arm AS "bowlingArm",
            bowling_specialization AS "bowlingSpecialization",
            batting_style AS "battingStyle",
            bowling_style AS "bowlingStyle",
            specialization,
            effective_jersey_number AS "jerseyNumber",
            effective_jersey_size AS "jerseySize",
            effective_achievements AS achievements,
            effective_crichero_url AS "cricheroUrl",
            effective_availability_dates AS "availabilityDates",
            global_player_id AS "globalPlayerId",
            base_price AS "basePrice",
            appearance_count::int AS "appearanceCount"
          FROM player_candidates
          WHERE rn = 1
          ORDER BY appearance_count DESC, name ASC
          LIMIT ${limit}
        `);

    const isPrivate = isAccountOrAdmin(req) || !!req.jwtUser?.isAdmin;
    const isMobileLookup = q.replace(/\D/g, "").length >= 10;
    const rawRows = result.rows as Array<Record<string, unknown> & { id: number }>;
    const specRows = await attachSpecificationsToSearchRows(rawRows);

    // Enrich with canonical player_sport_profiles when globalPlayerId exists (never infer missing values)
    const gpIds = [...new Set(specRows.map((r) => r.globalPlayerId).filter((id): id is string => typeof id === "string" && id.length > 0))];
    const profilesByGpId = gpIds.length > 0
      ? await playerSportProfileService.getSportProfilesForPlayers(gpIds)
      : new Map();
    const targetSport = sportFilter || "cricket";
    const rows = specRows.map((row) => {
      const gpId = typeof row.globalPlayerId === "string" ? row.globalPlayerId : null;
      const profiles = gpId ? profilesByGpId.get(gpId) : undefined;
      const matchedProfile = profiles?.find((p: any) => p.sport === targetSport) ?? profiles?.[0];
      if (!matchedProfile) return row;
      const pj = (matchedProfile.profileJson ?? {}) as Record<string, unknown>;
      return {
        ...row,
        role: matchedProfile.defaultRole ?? row.role,
        canBat: typeof pj.canBat === "boolean" ? pj.canBat : (row.canBat ?? null),
        canBowl: typeof pj.canBowl === "boolean" ? pj.canBowl : (row.canBowl ?? null),
        canKeep: typeof pj.canKeep === "boolean" ? pj.canKeep : (row.canKeep ?? null),
        battingHand: typeof pj.battingHand === "string" ? pj.battingHand : (row.battingHand ?? null),
        battingSpecialization: typeof pj.battingSpecialization === "string" ? pj.battingSpecialization : (row.battingSpecialization ?? null),
        bowlingArm: typeof pj.bowlingArm === "string" ? pj.bowlingArm : (row.bowlingArm ?? null),
        bowlingStyle: typeof pj.bowlingStyle === "string" ? pj.bowlingStyle : (row.bowlingStyle ?? null),
        bowlingSpecialization: typeof pj.bowlingSpecialization === "string" ? pj.bowlingSpecialization : (row.bowlingSpecialization ?? null),
      };
    });

    if (profilesEnabled) {
      res.json(
        rows.map((row) => {
          if (isPrivate) {
            return privateGlobalPlayerIdentitySearchSerializer(
              row as Parameters<typeof privateGlobalPlayerIdentitySearchSerializer>[0],
            );
          }
          const pub = publicGlobalPlayerIdentitySearchSerializer(
            row as Parameters<typeof publicGlobalPlayerIdentitySearchSerializer>[0],
          );
          return isMobileLookup && (row as any).email
            ? { ...pub, email: (row as any).email }
            : pub;
        }),
      );
      return;
    }

    res.json(
      rows.map((row) => {
        if (isPrivate) {
          return privateGlobalPlayerSearchSerializer(
            row as Parameters<typeof privateGlobalPlayerSearchSerializer>[0],
          );
        }
        const pub = publicGlobalPlayerSearchSerializer(
          row as Parameters<typeof publicGlobalPlayerSearchSerializer>[0],
        );
        return isMobileLookup && (row as any).email
          ? { ...pub, email: (row as any).email }
          : pub;
      }),
    );
  } catch (err) {
    req.log?.error({ err }, "global-players search error");
    res.status(500).json({ error: "Search failed" });
  }
});

router.get("/global-players/:gpid", async (req, res) => {
  const gpid = req.params.gpid;
  const [gp] = await db
    .select()
    .from(globalPlayersTable)
    .where(eq(globalPlayersTable.id, gpid));
  if (!gp) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const isPrivate = isAccountOrAdmin(req) || !!req.jwtUser?.isAdmin;
  res.json(
    await serializeGlobalPlayerWithProfiles(gp, isPrivate ? "private" : "public"),
  );
});

router.post("/global-players", async (req, res) => {
  if (!isAccountOrAdmin(req) && !req.jwtUser?.isAdmin) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const schema = z.object({
    canonicalName: z.string().min(1),
    mobileNumber: z.string().optional(),
    sport: z.string().optional(),
    defaultRole: z.string().optional(),
    city: z.string().optional(),
    age: z.number().int().optional(),
    gender: z.enum(["M", "F"]).nullable().optional(),
    photoUrl: cloudinaryImageUrl,
    photoPublicId: z.string().optional().nullable(),
    notes: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  const d = parsed.data;
  const profilesEnabled = isPlayerSportProfilesEnabled();

  let mobileNumber: string | null = null;
  if (d.mobileNumber) {
    const mobileParsed = parseIndianMobile(d.mobileNumber);
    if (!mobileParsed.ok) {
      res.status(400).json({ error: mobileParsed.error });
      return;
    }
    mobileNumber = mobileParsed.normalized;
  }

  if (mobileNumber) {
    const [existing] = await db
      .select()
      .from(globalPlayersTable)
      .where(eq(globalPlayersTable.mobileNumber, mobileNumber));
    if (existing) {
      // Only super-admin may overwrite an existing Global Player identity via POST /global-players.
      // Organizers must not arbitrarily mutate another person's canonical identity.
      if (!req.jwtUser?.isAdmin) {
        res.status(403).json({
          error: "A Global Player with this mobile number already exists. Only an admin may update canonical global identity.",
          code: "GLOBAL_PLAYER_OWNERSHIP_PROTECTED",
        });
        return;
      }
      const nextPhotoUrl = d.photoUrl !== undefined ? (d.photoUrl || null) : existing.photoUrl;
      const nextPhotoPublicId = d.photoPublicId !== undefined
        ? (d.photoPublicId || null)
        : d.photoUrl !== undefined
          ? parseCloudinaryPublicIdFromUrl(d.photoUrl)
          : existing.photoPublicId;

      let updated!: typeof existing;
      await commitCloudinaryImageWrite({
        previous: { url: existing.photoUrl, publicId: existing.photoPublicId },
        next: { url: nextPhotoUrl, publicId: nextPhotoPublicId },
        persist: async () => {
          const identityUpdate = {
            canonicalName: d.canonicalName,
            city: d.city ?? existing.city,
            age: d.age ?? existing.age,
            gender: d.gender ?? existing.gender,
            photoUrl: nextPhotoUrl,
            photoPublicId: nextPhotoPublicId,
            notes: d.notes ?? existing.notes,
            updatedAt: new Date(),
          };

          [updated] = await db
            .update(globalPlayersTable)
            .set(
              profilesEnabled
                ? identityUpdate
                : {
                    ...identityUpdate,
                    sport: d.sport ?? existing.sport,
                    defaultRole: d.defaultRole ?? existing.defaultRole,
                  },
            )
            .where(eq(globalPlayersTable.id, existing.id))
            .returning();
        },
        logger: req.log,
        context: { route: "global-players.post.merge", globalPlayerId: existing.id },
      });

      if (profilesEnabled && d.sport) {
        await playerSportProfileService.upsertSportProfile(updated.id, {
          sportSlug: d.sport,
          defaultRole: d.defaultRole ?? null,
        });
      }

      res.json(
        await serializeGlobalPlayerWithProfiles(updated, "private"),
      );
      return;
    }
  }

  const gpId = `gp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const sportSlug = (d.sport ?? "cricket").trim().toLowerCase();

  const [created] = await db
    .insert(globalPlayersTable)
    .values({
      id: gpId,
      canonicalName: d.canonicalName,
      mobileNumber,
      sport: sportSlug,
      defaultRole: d.defaultRole ?? null,
      city: d.city ?? null,
      age: d.age ?? null,
      gender: d.gender ?? null,
      photoUrl: d.photoUrl ?? null,
      photoPublicId: d.photoPublicId ?? null,
      notes: d.notes ?? null,
    })
    .returning();

  if (profilesEnabled && d.sport) {
    await playerSportProfileService.upsertSportProfile(created.id, {
      sportSlug,
      defaultRole: d.defaultRole ?? null,
    });
  }

  res.status(201).json(await serializeGlobalPlayerWithProfiles(created, "private"));
});

export default router;
