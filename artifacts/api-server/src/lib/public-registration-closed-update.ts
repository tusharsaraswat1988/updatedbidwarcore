/**
 * After registration closes, existing players may still update photo + role/specs
 * while the tournament is in setup. Other profile fields stay organizer-only.
 */

export function profileUpdatesAllowedForTournamentStatus(
  tournamentStatus: string | null | undefined,
): boolean {
  return (tournamentStatus ?? "setup") === "setup";
}

export type ClosedRegistrationUpdateInput = {
  role?: string | null;
  canBat?: boolean | null;
  canBowl?: boolean | null;
  canKeep?: boolean | null;
  battingHand?: string | null;
  battingSpecialization?: string | null;
  bowlingArm?: string | null;
  bowlingSpecialization?: string | null;
  photoUrl?: string | null;
  photoPublicId?: string | null;
};

export type LegacySpecFields = {
  battingStyle: string | null;
  bowlingStyle: string | null;
  specialization: string | null;
};

/** Whitelist for public self-update when registration is closed. */
export function buildClosedPublicRegistrationProfileUpdates(
  input: ClosedRegistrationUpdateInput,
  legacySpecFields: LegacySpecFields,
): {
  role: string | null;
  canBat?: boolean | null;
  canBowl?: boolean | null;
  canKeep?: boolean | null;
  battingHand?: string | null;
  battingSpecialization?: string | null;
  bowlingArm?: string | null;
  bowlingSpecialization?: string | null;
  photoUrl: string | null;
  photoPublicId: string | null;
  battingStyle: string | null;
  bowlingStyle: string | null;
  specialization: string | null;
} {
  return {
    role: input.role ?? null,
    ...(input.canBat !== undefined ? { canBat: input.canBat } : {}),
    ...(input.canBowl !== undefined ? { canBowl: input.canBowl } : {}),
    ...(input.canKeep !== undefined ? { canKeep: input.canKeep } : {}),
    ...(input.battingHand !== undefined ? { battingHand: input.battingHand } : {}),
    ...(input.battingSpecialization !== undefined ? { battingSpecialization: input.battingSpecialization } : {}),
    ...(input.bowlingArm !== undefined ? { bowlingArm: input.bowlingArm } : {}),
    ...(input.bowlingSpecialization !== undefined ? { bowlingSpecialization: input.bowlingSpecialization } : {}),
    photoUrl: input.photoUrl ?? null,
    photoPublicId: input.photoPublicId ?? null,
    battingStyle: (input.battingHand !== undefined ? input.battingHand : null) ?? legacySpecFields.battingStyle,
    bowlingStyle: legacySpecFields.bowlingStyle,
    specialization:
      (input.battingSpecialization !== undefined ? input.battingSpecialization : null) ??
      (input.bowlingSpecialization !== undefined ? input.bowlingSpecialization : null) ??
      legacySpecFields.specialization,
  };
}
