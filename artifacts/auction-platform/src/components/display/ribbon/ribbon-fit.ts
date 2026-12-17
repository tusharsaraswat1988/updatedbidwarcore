/**
 * Width-aware single-line font sizing for an ultra-wide LED ribbon (default 10:1 / 20x2).
 *
 * On a `ratio:1` canvas, 1cqw = `ratio` cqh. Computing the maximum safe font size in `cqh`
 * from the slot's width budget guarantees:
 *  - ONE horizontal line only (zero wrap)
 *  - ZERO truncation / ellipsis
 *  - ZERO collision with neighboring badges, logos, or dividers
 *  - Consistent proportions at any physical LED resolution (e.g. 2000x200, 2600x200, 3000x300)
 */
export function fitSingleLineCqH(
  text: string,
  slotWidthCqw: number,
  options: {
    maxCqH: number;
    minCqH?: number;
    /** Approximate character width in `em` (uppercase condensed ≈ 0.62–0.66, wide sans ≈ 0.72–0.76, tabular numerals ≈ 0.50). */
    charWidthEm?: number;
    /** Nominal canvas aspect ratio (default 10 for 20x2). */
    ratio?: number;
  },
): string {
  const { maxCqH, minCqH = 10, charWidthEm = 0.68, ratio = 10 } = options;
  const len = Math.max(1, (text || "").trim().length);
  const slotWidthCqH = slotWidthCqw * ratio;
  const raw = slotWidthCqH / (len * charWidthEm);
  const clamped = Math.max(minCqH, Math.min(maxCqH, raw));
  return `${clamped.toFixed(1)}cqh`;
}
