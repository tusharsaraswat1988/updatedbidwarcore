import type { globalPlayersTable } from "@workspace/db";

type GlobalPlayerRow = typeof globalPlayersTable.$inferSelect;

/** Public-safe global player fields — no mobile or email. */
export function publicGlobalPlayerSerializer(gp: GlobalPlayerRow) {
  return {
    id: gp.id,
    canonicalName: gp.canonicalName,
    sport: gp.sport,
    defaultRole: gp.defaultRole,
    city: gp.city,
    age: gp.age,
    gender: gp.gender,
    photoUrl: gp.photoUrl,
    createdAt: gp.createdAt.toISOString(),
  };
}

/** Organizer/admin global player — includes contact fields. */
export function privateGlobalPlayerSerializer(gp: GlobalPlayerRow) {
  return {
    ...publicGlobalPlayerSerializer(gp),
    mobileNumber: gp.mobileNumber,
    notes: gp.notes,
    updatedAt: gp.updatedAt.toISOString(),
  };
}

type GlobalPlayerSpecificationDto = {
  specGroupId: number;
  groupName: string;
  value: string;
};

/** Public search result — identity fields with sport attributes. */
export function publicGlobalPlayerIdentitySearchSerializer(row: {
  id: number;
  name: string;
  city: string | null;
  age: number | null;
  gender: string | null;
  role: string | null;
  photoUrl: string | null;
  globalPlayerId: string | null;
  basePrice: number | null;
  appearanceCount: number;
  sport?: string | null;
  canBat?: boolean | null;
  canBowl?: boolean | null;
  canKeep?: boolean | null;
  battingHand?: string | null;
  battingSpecialization?: string | null;
  bowlingArm?: string | null;
  bowlingSpecialization?: string | null;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  specialization?: string | null;
  jerseyNumber?: string | null;
  jerseySize?: string | null;
  achievements?: string | null;
  cricheroUrl?: string | null;
  availabilityDates?: string | null;
  specifications?: GlobalPlayerSpecificationDto[];
}) {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    age: row.age,
    gender: row.gender,
    role: row.role,
    photoUrl: row.photoUrl,
    globalPlayerId: row.globalPlayerId,
    basePrice: row.basePrice,
    appearanceCount: row.appearanceCount,
    sport: row.sport ?? null,
    canBat: row.canBat ?? null,
    canBowl: row.canBowl ?? null,
    canKeep: row.canKeep ?? null,
    battingHand: row.battingHand ?? null,
    battingSpecialization: row.battingSpecialization ?? null,
    bowlingArm: row.bowlingArm ?? null,
    bowlingSpecialization: row.bowlingSpecialization ?? null,
    battingStyle: row.battingStyle ?? null,
    bowlingStyle: row.bowlingStyle ?? null,
    specialization: row.specialization ?? null,
    jerseyNumber: row.jerseyNumber ?? null,
    jerseySize: row.jerseySize ?? null,
    achievements: row.achievements ?? null,
    cricheroUrl: row.cricheroUrl ?? null,
    availabilityDates: row.availabilityDates ?? null,
    ...(row.specifications?.length ? { specifications: row.specifications } : {}),
  };
}

/** Private identity search — includes mobile and email. */
export function privateGlobalPlayerIdentitySearchSerializer(row: {
  mobileNumber?: string | null;
  email?: string | null;
} & Parameters<typeof publicGlobalPlayerIdentitySearchSerializer>[0]) {
  return {
    ...publicGlobalPlayerIdentitySearchSerializer(row),
    mobileNumber: row.mobileNumber ?? null,
    email: row.email ?? null,
  };
}

/** Public search result from tournament player dedup query. */
export function publicGlobalPlayerSearchSerializer(row: {
  id: number;
  name: string;
  city: string | null;
  age: number | null;
  gender: string | null;
  role: string | null;
  photoUrl: string | null;
  canBat?: boolean | null;
  canBowl?: boolean | null;
  canKeep?: boolean | null;
  battingHand?: string | null;
  battingSpecialization?: string | null;
  bowlingArm?: string | null;
  bowlingSpecialization?: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  specialization: string | null;
  jerseyNumber: string | null;
  jerseySize?: string | null;
  achievements: string | null;
  cricheroUrl: string | null;
  availabilityDates: string | null;
  globalPlayerId: string | null;
  basePrice: number | null;
  appearanceCount: number;
  specifications?: GlobalPlayerSpecificationDto[];
}) {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    age: row.age,
    gender: row.gender,
    role: row.role,
    photoUrl: row.photoUrl,
    canBat: row.canBat ?? null,
    canBowl: row.canBowl ?? null,
    canKeep: row.canKeep ?? null,
    battingHand: row.battingHand ?? null,
    battingSpecialization: row.battingSpecialization ?? null,
    bowlingArm: row.bowlingArm ?? null,
    bowlingSpecialization: row.bowlingSpecialization ?? null,
    battingStyle: row.battingStyle,
    bowlingStyle: row.bowlingStyle,
    specialization: row.specialization,
    jerseyNumber: row.jerseyNumber,
    jerseySize: row.jerseySize ?? null,
    achievements: row.achievements,
    cricheroUrl: row.cricheroUrl,
    availabilityDates: row.availabilityDates,
    globalPlayerId: row.globalPlayerId,
    basePrice: row.basePrice,
    appearanceCount: row.appearanceCount,
    ...(row.specifications?.length ? { specifications: row.specifications } : {}),
  };
}

/** Private search result — includes mobile and email for organizer prefill. */
export function privateGlobalPlayerSearchSerializer(row: {
  mobileNumber?: string | null;
  email?: string | null;
} & Parameters<typeof publicGlobalPlayerSearchSerializer>[0]) {
  return {
    ...publicGlobalPlayerSearchSerializer(row),
    mobileNumber: row.mobileNumber ?? null,
    email: row.email ?? null,
  };
}
