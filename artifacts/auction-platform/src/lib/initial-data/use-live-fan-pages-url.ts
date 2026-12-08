import { useHomeInitialData } from "./initial-data-provider";
import { getLiveFanPagesUrl } from "@/lib/public-site-links";

/**
 * Resolves the Live Fan Pages URL consistently across SSR and client hydration.
 * Uses the server-resolved URL from `HomeInitialData` when present (matching SSR HTML),
 * and falls back to runtime host / `VITE_FAN_PLATFORM_URL` resolution on CSR routes.
 */
export function useLiveFanPagesUrl(): string {
  const homeInitialData = useHomeInitialData();
  if (homeInitialData?.fanPlatformUrl) {
    return homeInitialData.fanPlatformUrl;
  }
  return getLiveFanPagesUrl();
}
