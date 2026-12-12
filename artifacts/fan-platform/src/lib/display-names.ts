/**
 * Render-only display name formatters for the Fan Platform.
 * Never mutate database records, registration inputs, or API payloads.
 */

export function formatTeamDisplayName(value?: string | null): string {
  if (!value || typeof value !== "string") return "";
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) return "";
  return normalized.toLocaleUpperCase();
}

function capitalizeSegment(segment: string): string {
  if (!segment) return "";
  // Handle leading punctuation like "(" in "(sim)" by capitalizing the first letter
  return segment.toLocaleLowerCase().replace(/\p{L}/u, (ch) => ch.toLocaleUpperCase());
}

export function formatPlayerDisplayName(value?: string | null): string {
  if (!value || typeof value !== "string") return "";
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) return "";

  return normalized
    .split(" ")
    .map((word) =>
      word
        .split("-")
        .map((hyphenPart) =>
          hyphenPart
            .split("'")
            .map((aposPart) =>
              aposPart
                .split(".")
                .map((dotPart) => capitalizeSegment(dotPart))
                .join("."),
            )
            .join("'"),
        )
        .join("-"),
    )
    .join(" ");
}

export type PlayerHighlightKind = "star" | "icon" | "captain" | null;

/**
 * Derive explicit Star / Icon / Captain designation strictly from persisted
 * playerTag data — never inferred from price, role, or popularity.
 */
export function resolvePlayerHighlightKind(
  playerTag?: string | null,
): PlayerHighlightKind {
  if (!playerTag || typeof playerTag !== "string") return null;
  const tag = playerTag.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!tag) return null;
  if (tag === "icon" || tag === "icon_player" || tag.includes("icon")) return "icon";
  if (tag === "star" || tag === "star_player" || tag.includes("star")) return "star";
  if (tag === "captain" || tag === "marquee") return "captain";
  return null;
}

export function formatPlayerTagLabel(playerTag?: string | null): string {
  const kind = resolvePlayerHighlightKind(playerTag);
  if (kind === "icon") return "Icon Player";
  if (kind === "star") return "Star Player";
  if (kind === "captain") {
    return (playerTag || "").trim().toLowerCase().includes("marquee")
      ? "Marquee"
      : "Captain";
  }
  if (!playerTag) return "";
  return formatPlayerDisplayName(playerTag.replace(/_/g, " "));
}
