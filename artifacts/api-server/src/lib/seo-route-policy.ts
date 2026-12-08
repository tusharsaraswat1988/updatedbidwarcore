import { BLOG_POSTS_META, getAllBlogUrls, getPostSitemapLastmod } from "@workspace/blog-data";
import { ALL_PUBLIC_PATHS, getBaseUrl, type PageMeta } from "./page-meta.js";
import { buildCanonical, safeLastmod } from "./seo-canonical.js";
import { isCricketPublicPath } from "./cricket-page-meta.js";
import { isAcademyPublicPath } from "./academy-page-meta.js";
import { isRegistrationPublicPath } from "./registration-page-meta.js";
import { listPublishedAcademySitemapEntries } from "./academy-public-service.js";

export type RouteDisposition = "indexable" | "noindex-app" | "not-found";

const KNOWN_LEGAL_SLUGS = new Set([
  "terms",
  "privacy",
  "acceptable-use",
  "disclaimer",
  "refund",
]);

/** Paths blocked in robots.txt — kept in one place for policy-driven generation. */
export const ROBOTS_DISALLOW_PREFIXES = [
  "/tournament/",
  "/admin/",
  "/admin",
  "/organizer",
  "/organizer/",
  "/complete-profile",
  "/wa-consent/",
  "/api/",
  "/live/",
  "/dashboard",
  "/owner-app/",
  "/scoring-app/",
  "/mobile/",
] as const;

/** Explicit Allow entries for high-value commercial URLs (robots.txt hint). */
export const ROBOTS_ALLOW_PATHS = [
  "/pricing",
  "/bpl",
  "/bpl/",
  "/upcoming-auctions",
  "/contact",
  "/auction-tips",
  "/legal/",
  "/legal/disclaimer",
  "/blog",
  "/blog/",
  "/how-to-use",
  "/how-to-use/",
  "/academy",
  "/academy/",
  "/sports-auction-software",
  "/cricket-auction-software",
  "/badminton-scoring-software",
  "/franchise-auction-software",
  "/player-auction-software",
  "/sports-league-management-software",
  "/football-player-auction",
  "/kabaddi-auction-platform",
  "/tournament-auction-platform",
  "/basketball-auction-software",
  "/badminton-auction-platform",
  "/volleyball-player-auction",
  "/esports-auction-system",
  "/business-league-auction",
  "/live-player-bidding",
] as const;

const PUBLIC_INDEXABLE_EXACT = new Set(ALL_PUBLIC_PATHS);

/**
 * Known SPA routes that exist in the client router but must never be indexed.
 * Unmatched paths are treated as 404.
 */
const NOINDEX_SPA_ROUTE_RES: RegExp[] = [
  /^\/dashboard$/,
  /^\/live(?:\/\d+)?$/,
  /^\/register\/[A-Za-z0-9-]+$/,
  /^\/tournament\/new$/,
  /^\/tournament\/\d+\/(?:login|display|side-display|score-display|liveviewer|register|obs\/preview|obs)$/,
  /^\/tournament\/\d+\/owner\/\d+$/,
  /^\/badminton\/\d+\/(?:score|display|overlay)$/,
  /^\/wa-consent\/[^/]+$/,
  /^\/complete-profile$/,
  /^\/organizer(?:\/.*)?$/,
  /^\/admin(?:\/.*)?$/,
  /^\/tournament\/\d+(?:\/.*)?$/,
  /^\/tournament\/\d+\/(?:cricket|score|badminton)(?:\/.*)?$/,
  /^\/cricket\/leaderboards$/,
  /^\/player\/[^/]+$/,
];

function matchesAny(pathname: string, patterns: RegExp[]): boolean {
  return patterns.some((re) => re.test(pathname));
}

function isPublicContentPath(pathname: string): boolean {
  if (PUBLIC_INDEXABLE_EXACT.has(pathname)) return true;
  if (pathname === "/pricing") return true;
  if (pathname === "/bpl" || /^\/bpl\/[a-zA-Z0-9_-]+$/.test(pathname)) return true;
  if (pathname === "/legal") return true;
  if (/^\/legal\/[a-z-]+$/.test(pathname)) return true;
  if (/^\/blog(?:\/|$)/.test(pathname)) return true;
  if (pathname === "/how-to-use" || /^\/how-to-use\/[a-z0-9-]+$/.test(pathname)) return true;
  if (pathname === "/academy" || /^\/academy\/[a-z0-9-]+$/.test(pathname)) return true;
  return false;
}

function isKnownNoindexSpaRoute(pathname: string): boolean {
  if (ROBOTS_DISALLOW_PREFIXES.some((prefix) =>
    prefix.endsWith("/")
      ? pathname.startsWith(prefix)
      : pathname === prefix || pathname.startsWith(`${prefix}/`),
  )) {
    return true;
  }
  return matchesAny(pathname, NOINDEX_SPA_ROUTE_RES);
}

/**
 * Returns true when the path looks like public marketing/blog content
 * but must be validated via getPageMeta (or related resolvers).
 */
export function expectsPublicMeta(pathname: string): boolean {
  if (isRegistrationPublicPath(pathname)) return true;
  if (isCricketPublicPath(pathname)) return true;
  if (isAcademyPublicPath(pathname)) return true;
  return isPublicContentPath(pathname);
}

/**
 * Classify a pathname for the HTML catch-all handler.
 * Indexable public pages are handled earlier by the meta-injection middleware.
 */
export function classifyRoute(pathname: string, hasResolvedMeta: boolean): RouteDisposition {
  if (hasResolvedMeta) return "indexable";

  if (expectsPublicMeta(pathname)) {
    return "not-found";
  }

  if (isKnownNoindexSpaRoute(pathname)) {
    return "noindex-app";
  }

  return "not-found";
}

export function isPrivatePath(pathname: string): boolean {
  return isKnownNoindexSpaRoute(pathname);
}

export function getNotFoundPageMeta(): PageMeta {
  return {
    title: "Page Not Found | BidWar",
    description: "The page you requested could not be found on BidWar.",
    robots: "noindex, follow",
    omitCanonical: true,
    schemas: [],
  };
}

export function getPrivatePageMeta(pathname: string): PageMeta {
  if (pathname === "/admin/login" || pathname.startsWith("/admin/login/")) {
    return {
      title: "BidWar Admin Sign In",
      description: "Sign in to the BidWar admin console.",
      robots: "noindex, nofollow",
      omitCanonical: true,
      schemas: [],
    };
  }

  if (pathname.startsWith("/admin")) {
    return {
      title: "BidWar Admin Console",
      description: "BidWar platform administration.",
      robots: "noindex, nofollow",
      omitCanonical: true,
      schemas: [],
    };
  }

  if (pathname.startsWith("/organizer") || pathname === "/dashboard") {
    return {
      title: "BidWar Organizer Portal",
      description: "Manage your sports tournaments and auctions on BidWar.",
      robots: "noindex, nofollow",
      omitCanonical: true,
      schemas: [],
    };
  }

  if (pathname.startsWith("/live")) {
    return {
      title: "BidWar Live Viewer",
      description: "Watch a live sports auction on BidWar.",
      robots: "noindex, nofollow",
      omitCanonical: true,
      schemas: [],
    };
  }

  if (pathname.startsWith("/tournament/")) {
    return {
      title: "BidWar Tournament",
      description: "Tournament operations on BidWar.",
      robots: "noindex, nofollow",
      omitCanonical: true,
      schemas: [],
    };
  }

  if (pathname === "/complete-profile") {
    return {
      title: "Complete Your BidWar Profile",
      description: "Finish setting up your BidWar organizer profile.",
      robots: "noindex, nofollow",
      omitCanonical: true,
      schemas: [],
    };
  }

  if (pathname.startsWith("/wa-consent/")) {
    return {
      title: "WhatsApp Consent | BidWar",
      description: "Manage WhatsApp notification consent for BidWar.",
      robots: "noindex, nofollow",
      omitCanonical: true,
      schemas: [],
    };
  }

  return {
    title: "BidWar App",
    description: "BidWar sports auction and tournament platform.",
    robots: "noindex, nofollow",
    omitCanonical: true,
    schemas: [],
  };
}

export function isKnownLegalSlug(pathname: string): boolean {
  const match = pathname.match(/^\/legal\/([a-z-]+)$/);
  if (!match) return false;
  return KNOWN_LEGAL_SLUGS.has(match[1]!);
}

export function buildRobotsTxt(): string {
  const origin = getBaseUrl();
  const lines = [
    "User-agent: *",
    "Allow: /",
    "",
    "# Block authenticated/private app pages",
    ...ROBOTS_DISALLOW_PREFIXES.map((prefix) => `Disallow: ${prefix}`),
    "",
    "# Core marketing pages",
    ...ROBOTS_ALLOW_PATHS.map((path) => `Allow: ${path}`),
    "",
    `# Submit only this URL in Google Search Console`,
    `Sitemap: ${origin}/sitemap-index.xml`,
  ];
  return lines.join("\n");
}

export type SitemapEntry = {
  loc: string;
  changefreq: string;
  priority: string;
  lastmod?: string;
};

function entry(
  loc: string,
  changefreq: string,
  priority: string,
  lastmod?: string | Date | null,
): SitemapEntry {
  return {
    loc,
    changefreq,
    priority,
    lastmod: safeLastmod(lastmod ?? undefined),
  };
}

function renderUrlset(urls: SitemapEntry[]): string {
  const urlXml = urls
    .map((u) =>
      `  <url>\n    <loc>${u.loc}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ""}\n  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n\n${urlXml}\n\n</urlset>`;
}

function renderSitemapIndex(sitemaps: Array<{ loc: string; lastmod: string }>): string {
  const body = sitemaps
    .map(
      (s) =>
        `  <sitemap>\n    <loc>${s.loc}</loc>\n    <lastmod>${s.lastmod}</lastmod>\n  </sitemap>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>`;
}

function renderImageUrlset(
  images: Array<{ pageLoc: string; imageLoc: string; title?: string }>,
): string {
  if (images.length === 0) {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n</urlset>`;
  }

  const byPage = new Map<string, Array<{ imageLoc: string; title?: string }>>();
  for (const img of images) {
    const list = byPage.get(img.pageLoc) ?? [];
    list.push({ imageLoc: img.imageLoc, title: img.title });
    byPage.set(img.pageLoc, list);
  }

  const urlXml = [...byPage.entries()]
    .map(([pageLoc, imgs]) => {
      const imageTags = imgs
        .map((img) => {
          const titleTag = img.title
            ? `\n      <image:title>${escapeXml(img.title)}</image:title>`
            : "";
          return `    <image:image>\n      <image:loc>${escapeXml(img.imageLoc)}</image:loc>${titleTag}\n    </image:image>`;
        })
        .join("\n");
      return `  <url>\n    <loc>${escapeXml(pageLoc)}</loc>\n${imageTags}\n  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urlXml}\n</urlset>`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function resolveImageUrl(image: string): string {
  if (image.startsWith("http://") || image.startsWith("https://")) return image;
  return `${getBaseUrl()}${image.startsWith("/") ? image : `/${image}`}`;
}

export function buildSitemapPages(): string {
  const today = safeLastmod(new Date())!;

  const urls: SitemapEntry[] = [
    entry(`${getBaseUrl()}/`, "weekly", "1.0", today),
    entry(`${getBaseUrl()}/pricing`, "weekly", "0.95", today),
    entry(`${getBaseUrl()}/bpl`, "weekly", "0.9", today),
    entry(`${getBaseUrl()}/upcoming-auctions`, "daily", "0.8", today),
    entry(`${getBaseUrl()}/contact`, "monthly", "0.7", today),
    entry(`${getBaseUrl()}/auction-tips`, "monthly", "0.7", today),
    entry(`${getBaseUrl()}/legal/terms`, "yearly", "0.3"),
    entry(`${getBaseUrl()}/legal/licensing`, "yearly", "0.3"),
    entry(`${getBaseUrl()}/legal/privacy`, "yearly", "0.3"),
    entry(`${getBaseUrl()}/legal/acceptable-use`, "yearly", "0.3"),
    entry(`${getBaseUrl()}/legal/disclaimer`, "yearly", "0.3"),
    entry(`${getBaseUrl()}/legal/refund`, "yearly", "0.3"),
    entry(`${getBaseUrl()}/sports-auction-software`, "monthly", "0.9", today),
    entry(`${getBaseUrl()}/cricket-auction-software`, "monthly", "0.9", today),
    entry(`${getBaseUrl()}/badminton-scoring-software`, "monthly", "0.9", today),
    entry(`${getBaseUrl()}/franchise-auction-software`, "monthly", "0.9", today),
    entry(`${getBaseUrl()}/player-auction-software`, "monthly", "0.9", today),
    entry(`${getBaseUrl()}/sports-league-management-software`, "monthly", "0.9", today),
    entry(`${getBaseUrl()}/football-player-auction`, "monthly", "0.8", today),
    entry(`${getBaseUrl()}/kabaddi-auction-platform`, "monthly", "0.8", today),
    entry(`${getBaseUrl()}/tournament-auction-platform`, "monthly", "0.8", today),
    entry(`${getBaseUrl()}/basketball-auction-software`, "monthly", "0.8", today),
    entry(`${getBaseUrl()}/badminton-auction-platform`, "monthly", "0.8", today),
    entry(`${getBaseUrl()}/volleyball-player-auction`, "monthly", "0.8", today),
    entry(`${getBaseUrl()}/esports-auction-system`, "monthly", "0.7", today),
    entry(`${getBaseUrl()}/business-league-auction`, "monthly", "0.7", today),
    entry(`${getBaseUrl()}/live-player-bidding`, "monthly", "0.7", today),
  ];

  return renderUrlset(urls);
}

export async function buildSitemapAcademy(): Promise<string> {
  const today = safeLastmod(new Date())!;
  let lessonEntries: Awaited<ReturnType<typeof listPublishedAcademySitemapEntries>> = [];
  try {
    lessonEntries = await listPublishedAcademySitemapEntries();
  } catch {
    // DB unavailable or academy tables not migrated — still emit /academy index URL.
  }
  const urls: SitemapEntry[] = [
    entry(`${getBaseUrl()}/how-to-use`, "weekly", "0.85", today),
    ...lessonEntries.map((e) => entry(e.loc, "monthly", "0.75", e.lastmod)),
  ];
  return renderUrlset(urls);
}

export function buildSitemapBlog(): string {
  const today = safeLastmod(new Date())!;

  const urls: SitemapEntry[] = [
    entry(`${getBaseUrl()}/blog`, "weekly", "0.8", today),
    ...BLOG_POSTS_META.map((p) =>
      entry(p.canonical, "monthly", "0.7", getPostSitemapLastmod(p)),
    ),
  ];

  return renderUrlset(urls);
}

export function buildSitemapTaxonomy(): string {
  const today = safeLastmod(new Date())!;

  const taxonomyUrls = getAllBlogUrls().filter(
    (u) => u.includes("/blog/category/") || u.includes("/blog/author/"),
  );

  const urls: SitemapEntry[] = taxonomyUrls.map((u) =>
    entry(u, "weekly", "0.6", today),
  );

  return renderUrlset(urls);
}

export function buildSitemapImages(): string {
  const images = BLOG_POSTS_META.flatMap((post) => {
    if (!post.heroImage) return [];
    return [{
      pageLoc: post.canonical,
      imageLoc: resolveImageUrl(post.heroImage),
      title: post.title,
    }];
  });

  return renderImageUrlset(images);
}

export function buildSitemapIndex(): string {
  const today = safeLastmod(new Date())!;

  return renderSitemapIndex([
    { loc: `${getBaseUrl()}/sitemap-pages.xml`, lastmod: today },
    { loc: `${getBaseUrl()}/sitemap-academy.xml`, lastmod: today },
    { loc: `${getBaseUrl()}/sitemap-blog.xml`, lastmod: today },
    { loc: `${getBaseUrl()}/sitemap-taxonomy.xml`, lastmod: today },
    { loc: `${getBaseUrl()}/sitemap-images.xml`, lastmod: today },
  ]);
}

/** Child sitemap filenames referenced by the index. */
export const SITEMAP_CHILD_FILES = [
  "sitemap-pages.xml",
  "sitemap-academy.xml",
  "sitemap-blog.xml",
  "sitemap-taxonomy.xml",
  "sitemap-images.xml",
] as const;

/** All page URLs discoverable via sitemap-index.xml (pages + academy + blog + taxonomy). */
export async function getDiscoverablePageLocs(): Promise<string[]> {
  const academyLocs = extractSitemapLocs(await buildSitemapAcademy());
  return [
    ...extractSitemapLocs(buildSitemapPages()),
    ...academyLocs,
    ...extractSitemapLocs(buildSitemapBlog()),
    ...extractSitemapLocs(buildSitemapTaxonomy()),
  ];
}

/** Extract all <loc> values from a sitemap urlset XML string. */
export function extractSitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
}

function findDuplicateLocs(locs: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const loc of locs) {
    if (seen.has(loc)) duplicates.add(loc);
    seen.add(loc);
  }
  return [...duplicates];
}

export interface SitemapDiscoveryAudit {
  combinedUrlCount: number;
  blogUrlCount: number;
  taxonomyUrlCount: number;
  pagesUrlCount: number;
  indexChildCount: number;
  orphanChildSitemaps: string[];
  duplicateLocs: string[];
  missingBlogArticles: string[];
  canonicalMismatches: string[];
  includesHomepage: boolean;
  includesBlogIndex: boolean;
  includesAllArticles: boolean;
  includesCategoryPages: boolean;
  includesAuthorPages: boolean;
  includesLandingPages: boolean;
  exampleArticlePresent: boolean;
  validXml: boolean;
}

/**
 * Audit sitemap discovery readiness — index references every child sitemap,
 * all public URLs are reachable through the index chain, no duplicates.
 */
export async function auditSitemapDiscovery(
  exampleArticleSlug = "franchise-league-software-features-matter-most",
): Promise<SitemapDiscoveryAudit> {
  const blogXml = buildSitemapBlog();
  const taxonomyXml = buildSitemapTaxonomy();
  const pagesXml = buildSitemapPages();
  const academyXml = await buildSitemapAcademy();
  const imagesXml = buildSitemapImages();
  const indexXml = buildSitemapIndex();

  const combinedLocs = await getDiscoverablePageLocs();
  const blogLocs = extractSitemapLocs(blogXml);
  const taxonomyLocs = extractSitemapLocs(taxonomyXml);
  const pagesLocs = extractSitemapLocs(pagesXml);
  const academyLocs = extractSitemapLocs(academyXml);
  const indexChildLocs = extractSitemapLocs(indexXml);

  const expectedChildLocs = SITEMAP_CHILD_FILES.map((file) => `${getBaseUrl()}/${file}`);
  const orphanChildSitemaps = expectedChildLocs.filter((loc) => !indexChildLocs.includes(loc));

  const duplicateLocs = [
    ...findDuplicateLocs(combinedLocs),
    ...findDuplicateLocs(blogLocs),
    ...findDuplicateLocs(taxonomyLocs),
    ...findDuplicateLocs(pagesLocs),
    ...findDuplicateLocs(academyLocs),
  ];

  const articleCanonicals = BLOG_POSTS_META.map((p) => p.canonical);
  const missingBlogArticles = articleCanonicals.filter((url) => !combinedLocs.includes(url));

  const canonicalMismatches = BLOG_POSTS_META
    .filter((p) => p.canonical !== `${getBaseUrl()}/blog/${p.slug}`)
    .map((p) => `${p.slug}: ${p.canonical}`);

  const exampleUrl = `${getBaseUrl()}/blog/${exampleArticleSlug}`;

  const validXml =
    pagesXml.startsWith("<?xml") &&
    blogXml.includes("urlset") &&
    academyXml.includes("urlset") &&
    taxonomyXml.includes("urlset") &&
    imagesXml.includes("urlset") &&
    indexXml.includes("sitemapindex") &&
    !pagesXml.includes("&amp;amp;");

  return {
    combinedUrlCount: combinedLocs.length,
    blogUrlCount: blogLocs.length,
    taxonomyUrlCount: taxonomyLocs.length,
    pagesUrlCount: pagesLocs.length,
    indexChildCount: indexChildLocs.length,
    orphanChildSitemaps,
    duplicateLocs: [...new Set(duplicateLocs)],
    missingBlogArticles,
    canonicalMismatches,
    includesHomepage: combinedLocs.includes(`${getBaseUrl()}/`),
    includesBlogIndex: blogLocs.includes(`${getBaseUrl()}/blog`),
    includesAllArticles: missingBlogArticles.length === 0,
    includesCategoryPages: taxonomyLocs.some((u) => u.includes("/blog/category/")),
    includesAuthorPages: taxonomyLocs.some((u) => u.includes("/blog/author/")),
    includesLandingPages: pagesLocs.includes(`${getBaseUrl()}/sports-auction-software`),
    exampleArticlePresent: combinedLocs.includes(exampleUrl) && blogLocs.includes(exampleUrl),
    validXml,
  };
}

export { buildCanonical };
