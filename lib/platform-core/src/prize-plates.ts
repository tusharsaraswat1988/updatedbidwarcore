/**
 * Pre-defined Prize & Award Plate presets for Auction OBS lower-third display.
 * Stored on tournaments (`prize_plates_json`) and pushed immediately from
 * the operator panel without forcing manual typing mid-auction.
 */

export const PRIZE_PLATE_PRESETS_MAX = 20;
export const PRIZE_PLATE_LABEL_MAX = 40;
export const PRIZE_PLATE_LINE1_MAX = 100;
export const PRIZE_PLATE_LINE2_MAX = 180;

export type PrizePlatePreset = {
  id: string;
  label?: string;
  line1: string;
  line2: string;
};

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

/**
 * Parse persisted `prize_plates_json` safely into normalized presets.
 * Invalid or incomplete entries are ignored rather than throwing.
 */
export function parsePrizePlatePresets(raw: unknown): PrizePlatePreset[] {
  let source = raw;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(source)) return [];

  const result: PrizePlatePreset[] = [];
  const seenIds = new Set<string>();

  for (let idx = 0; idx < source.length && result.length < PRIZE_PLATE_PRESETS_MAX; idx += 1) {
    const entry = source[idx];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const line1 = cleanText(obj.line1, PRIZE_PLATE_LINE1_MAX);
    const line2 = cleanText(obj.line2, PRIZE_PLATE_LINE2_MAX);
    if (!line1 || !line2) continue;

    const rawId = cleanText(obj.id, 64);
    let id = rawId || `plate-${idx + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${result.length + 1}`;
    }
    seenIds.add(id);

    const label = cleanText(obj.label, PRIZE_PLATE_LABEL_MAX);
    result.push(label ? { id, label, line1, line2 } : { id, line1, line2 });
  }

  return result;
}

/**
 * Strict validation for organizer/API writes of prize plate presets.
 */
export function validatePrizePlatePresetsInput(
  raw: unknown,
): { ok: true; value: PrizePlatePreset[] } | { ok: false; error: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Prize presets must be a list." };
  }
  if (raw.length > PRIZE_PLATE_PRESETS_MAX) {
    return { ok: false, error: `Maximum ${PRIZE_PLATE_PRESETS_MAX} prize presets allowed.` };
  }

  const normalized: PrizePlatePreset[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object") {
      return { ok: false, error: `Prize preset #${i + 1} is invalid.` };
    }
    const obj = entry as Record<string, unknown>;
    const line1 = typeof obj.line1 === "string" ? obj.line1.trim() : "";
    const line2 = typeof obj.line2 === "string" ? obj.line2.trim() : "";
    const label = typeof obj.label === "string" ? obj.label.trim() : "";

    if (!line1 || line1.length > PRIZE_PLATE_LINE1_MAX) {
      return {
        ok: false,
        error: `Preset #${i + 1} Line 1 must be 1–${PRIZE_PLATE_LINE1_MAX} characters.`,
      };
    }
    if (!line2 || line2.length > PRIZE_PLATE_LINE2_MAX) {
      return {
        ok: false,
        error: `Preset #${i + 1} Line 2 must be 1–${PRIZE_PLATE_LINE2_MAX} characters.`,
      };
    }
    if (label.length > PRIZE_PLATE_LABEL_MAX) {
      return {
        ok: false,
        error: `Preset #${i + 1} tag must be at most ${PRIZE_PLATE_LABEL_MAX} characters.`,
      };
    }

    const rawId = typeof obj.id === "string" ? obj.id.trim().slice(0, 64) : "";
    let id = rawId || `plate-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    normalized.push(label ? { id, label, line1, line2 } : { id, line1, line2 });
  }

  return { ok: true, value: normalized };
}
