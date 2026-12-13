/**
 * Cloudinary delivery-URL transformation helpers.
 *
 * All images are stored on Cloudinary as raw uploads. Before rendering we
 * inject transformation parameters into the URL so Cloudinary:
 *   - Converts to WebP (or AVIF) for browsers that support it  (f_auto)
 *   - Applies optimal compression                               (q_auto)
 *   - Resizes to the exact dimensions required for that slot
 *   - Centers on the subject's face for player photos          (g_face)
 *
 * Non-Cloudinary URLs (local assets, external hosts) are returned unchanged,
 * so the function is always safe to call on any URL string.
 *
 * Usage:
 *   import { cldUrl } from "@/lib/cloudinary";
 *   <img src={cldUrl(player.photoUrl, "playerCard")} ... />
 */

const PRESETS = {
  /** 80×80 px — circular mini-avatars in player lists / player registry overlay */
  thumbnail: "w_80,h_80,c_fill,g_face,f_auto,q_auto",

  /** 160×160 px — medium avatars (operator panel, sold-to chips) */
  avatar: "w_160,h_160,c_fill,g_face,f_auto,q_auto",

  /** 320×480 px — crisp 2:3 portrait for IPL Player Pool LED grid cards (92×180 CSS px, sharp at 2x HiDPI) */
  poolPortrait: "w_320,h_480,c_fill,g_face,f_auto,q_auto:good",

  /** 1200×1500 px — large player portrait on LED / 4K venue displays (c_fill + g_face guarantees head/face protection) */
  playerCard: "w_1200,h_1500,c_fill,g_face,f_auto,q_auto:good",

  /** Full-height portrait source for side LED framing — preserves action pose headroom without double-cropping */
  sidePortrait: "w_1200,c_limit,f_auto,q_auto:best",

  /** 640×768 px — sold / outcome player photo (c_fill + g_face guarantees head/face protection) */
  soldCard: "w_640,h_768,c_fill,g_face,f_auto,q_auto:good",

  /**
   * 200×200 px — team logos and sponsor logos.
   * c_pad preserves the full logo without cropping; b_transparent fills
   * padding with transparency (retained in WebP/PNG delivery).
   */
  teamLogo: "w_200,h_200,c_pad,b_transparent,f_auto,q_auto",

  /**
   * Sponsor logos (Title & Co-Sponsors) — trim dead whitespace margins and preserve natural aspect ratio.
   */
  sponsorLogo: "w_480,c_limit,e_trim,f_auto,q_auto:good",

  /**
   * 112×112 px — compact square slots (sidebar icon, mini avatar contexts).
   * Do not use for horizontal main/reverse wordmarks — use brandWordmark instead.
   */
  headerLogo: "w_112,h_112,c_pad,b_transparent,f_auto,q_auto",

  /**
   * Full wordmark — retina-ready for OBS / LED headers (true midpoint mark).
   * dpr_2.0 keeps edges sharp when CSS height is ~32–48px on HiDPI canvases.
   */
  brandWordmark: "w_1120,c_limit,f_auto,q_auto:best,dpr_2.0",

  /**
   * Admin-uploaded OBS broadcast badge — trim transparent margins, preserve aspect ratio.
   */
  obsBroadcastLogo: "w_960,c_limit,e_trim,f_auto,q_auto",

  /**
   * 512×512 px — app icon / favicon source.
   * Uses PNG explicitly for broad favicon compatibility.
   */
  appIcon: "w_512,h_512,c_pad,b_transparent,f_png,q_auto",

  /**
   * Full-screen broadcast banner — scale to max width, never crop server-side.
   * Browser object-fit (cover/contain) matches the settings preview and LED display.
   */
  banner: "w_1920,c_limit,f_auto,q_auto:good",

  /**
   * Marketing / homepage photography — auto format (WebP/AVIF), auto quality,
   * width-capped. Pair with `cldSrcSet` for responsive delivery.
   */
  marketing: "c_limit,f_auto,q_auto:good",
} as const;

export type CldPreset = keyof typeof PRESETS;

const SRCSET_WIDTHS = [400, 640, 960, 1280, 1600] as const;

/**
 * Returns a Cloudinary URL with the given transformation preset injected.
 *
 * - If `url` is null / undefined / empty, returns "".
 * - If `url` is not a Cloudinary URL, returns `url` unchanged.
 * - If the preset params are already present in the URL, returns `url`
 *   unchanged (prevents double-injection on re-renders).
 */
export function cldUrl(
  url: string | null | undefined,
  preset: CldPreset,
): string {
  if (!url) return "";
  if (!url.includes("res.cloudinary.com")) return url;
  const params = PRESETS[preset];
  if (url.includes(params)) return url;
  return url.replace("/upload/", `/upload/${params}/`);
}

/**
 * Build a responsive `srcSet` for Cloudinary URLs (f_auto → WebP/AVIF when
 * available). Non-Cloudinary URLs return undefined so callers omit srcSet.
 */
export function cldSrcSet(
  url: string | null | undefined,
  widths: readonly number[] = SRCSET_WIDTHS,
): string | undefined {
  if (!url || !url.includes("res.cloudinary.com")) return undefined;
  return widths
    .map((w) => {
      const transformed = url.replace(
        "/upload/",
        `/upload/c_limit,f_auto,q_auto:good,w_${w}/`,
      );
      return `${transformed} ${w}w`;
    })
    .join(", ");
}
