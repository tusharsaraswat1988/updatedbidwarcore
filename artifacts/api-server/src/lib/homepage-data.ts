import { brandingService } from "./branding-service.js";
import { showcaseService } from "./showcase-service.js";
import { clientsService } from "./clients-service.js";
import {
  getHomepagePageData,
  invalidateHomepageCache,
  type HomepagePageData,
  type HomepagePageDataResult,
} from "./homepage-page-cache.js";

async function loadFreshHomepageData(): Promise<Omit<HomepagePageData, "generatedAt">> {
  const [showcaseEvents, clients, branding] = await Promise.all([
    showcaseService.listActive(),
    clientsService.listActive(),
    brandingService.getPublicBrandingPayload(),
  ]);
  return { showcaseEvents, clients, branding };
}

export function invalidateHomepagePageCache(): void {
  invalidateHomepageCache();
}

export async function fetchHomepagePageData(): Promise<HomepagePageDataResult> {
  return getHomepagePageData(loadFreshHomepageData);
}

export type { HomepagePageData, HomepagePageDataResult };
