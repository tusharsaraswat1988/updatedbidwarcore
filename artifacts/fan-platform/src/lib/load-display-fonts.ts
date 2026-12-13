import { fanPublicAsset } from "@/components/fan/broadcast-primitives";

let displayFontsRequested = false;

/** Lazy-load self-hosted display fonts (Bebas Neue, Barlow Condensed, Space Grotesk) on demand. */
export function loadFanDisplayFonts(): void {
  if (displayFontsRequested || typeof document === "undefined") return;
  displayFontsRequested = true;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = fanPublicAsset("fonts/fonts-display.css");
  document.head.appendChild(link);
}
