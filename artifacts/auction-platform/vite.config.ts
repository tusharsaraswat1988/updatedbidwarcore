import { config as loadEnv } from "dotenv";
import { defineConfig } from "vite";
import httpProxy from "http-proxy";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { compression } from "vite-plugin-compression2";
import { visualizer } from "rollup-plugin-visualizer";
import {
  createViteDevProxies,
  getDevFanPlatformProxyTarget,
  fanPlatformDevProxyPlugin,
  ownerAppDevProxyPlugin,
  scoringAppDevProxyPlugin,
  mobileAppDevProxyPlugin,
} from "../../lib/api-base/src/vite-proxy.ts";
import { brandingIconsDevPlugin } from "../../lib/api-base/src/vite-branding-icons-plugin.ts";
import { bootSplashHtmlPlugin } from "../../lib/api-base/src/vite-boot-splash-html-plugin.ts";
import { stripUseClientDirective } from "../../lib/api-base/src/vite-strip-use-client.ts";

function apiBaseAliases(dirname: string): Record<string, string> {
  const src = path.resolve(dirname, "..", "..", "lib", "api-base", "src");
  return {
    "@workspace/api-base/auction-bid": path.join(src, "auction-bid.ts"),
    "@workspace/api-base/auction-bid-sync": path.join(src, "auction-bid-sync.ts"),
    "@workspace/api-base/auction-unit": path.join(src, "auction-unit.ts"),
    "@workspace/api-base/auction-connection-state": path.join(src, "auction-connection-state.ts"),
    "@workspace/api-base/auction-readiness": path.join(src, "auction-readiness.ts"),
    "@workspace/api-base/auction-timer": path.join(src, "auction-timer.ts"),
    "@workspace/api-base/dev-cors": path.join(src, "dev-cors.ts"),
    "@workspace/api-base/owner-auth": path.join(src, "owner-auth.ts"),
    "@workspace/api-base/owner-urls": path.join(src, "owner-urls.ts"),
    "@workspace/api-base/mobile": path.join(src, "mobile.ts"),
    "@workspace/api-base/email": path.join(src, "email.ts"),
    "@workspace/api-base/player-gender": path.join(src, "player-gender.ts"),
    "@workspace/api-base/jersey-size": path.join(src, "jersey-size.ts"),
    "@workspace/api-base/lower-size": path.join(src, "lower-size.ts"),
    "@workspace/api-base/organizer-account": path.join(src, "organizer-account.ts"),
    "@workspace/api-base/auction-date": path.join(src, "auction-date.ts"),
    "@workspace/api-base/registration-payment": path.join(src, "registration-payment.ts"),
    "@workspace/api-base/registration-declaration": path.join(src, "registration-declaration.ts"),
    "@workspace/api-base/registration-url": path.join(src, "registration-url.ts"),
    "@workspace/api-base/registration-fields": path.join(src, "registration-fields.ts"),
    "@workspace/api-base/bid-value": path.join(src, "bid-value.ts"),
    "@workspace/api-base/retained-price": path.join(src, "retained-price.ts"),
    "@workspace/api-base/re-auction-strategy": path.join(src, "re-auction-strategy.ts"),
    "@workspace/api-base/team-report-rules": path.join(src, "team-report-rules.ts"),
    "@workspace/api-base/export-players-rows": path.join(src, "export-players-rows.ts"),
    "@workspace/api-base/player-spec-export": path.join(src, "player-spec-export.ts"),
    "@workspace/api-base/platform-audio": path.join(src, "platform-audio.ts"),
    "@workspace/api-base/tournament-features": path.join(src, "tournament-features.ts"),
    "@workspace/api-base/sponsor-priority": path.join(src, "sponsor-priority.ts"),
    "@workspace/api-base/branding-assets": path.join(src, "branding-assets.ts"),
    "@workspace/api-base/api-fetch": path.join(src, "api-fetch.ts"),
    "@workspace/api-base/branding-icon-head": path.join(src, "branding-icon-head.ts"),
    "@workspace/api-base/scoring-urls": path.join(src, "scoring-urls.ts"),
    "@workspace/api-base/player-registration-mode": path.join(src, "player-registration-mode.ts"),
    "@workspace/api-base/vite-proxy": path.join(src, "vite-proxy.ts"),
    "@workspace/api-base": path.join(src, "index.ts"),
  };
}

loadEnv({ path: "../../.env" });

const rawPort =
  process.env.FRONTEND_PORT ?? process.env.WEB_PORT ?? process.env.PORT ?? "3000";
const port = Number(rawPort);
const basePath = process.env.BASE_PATH ?? "/";
const analyzeBundle = process.env.ANALYZE === "true";
const proxy = httpProxy.createProxyServer({});

export default defineConfig({
  base: basePath,
  plugins: [
    {
      name: 'subdomain-proxy',
      configureServer(server) {
        const fanTarget = getDevFanPlatformProxyTarget();
        server.middlewares.use((req, res, next) => {
          const host = req.headers.host ?? '';
          if (host.startsWith('fan.localhost')) {
            return proxy.web(req, res, { target: fanTarget, changeOrigin: true });
          }
          next();
        });
      }
    },
    stripUseClientDirective(),
    bootSplashHtmlPlugin(),
    brandingIconsDevPlugin(),
    react(),
    tailwindcss(),
    fanPlatformDevProxyPlugin(),
    scoringAppDevProxyPlugin(),
    ownerAppDevProxyPlugin(),
    mobileAppDevProxyPlugin(),
    // Pre-compress JS/CSS/HTML/SVG/JSON with both Brotli and Gzip at build
    // time. The production server serves the .br / .gz sidecar files and sets
    // Content-Encoding accordingly, with no runtime CPU cost.
    compression({
      algorithm: "brotliCompress",
      include: /\.(js|css|html|svg|json|woff2?)$/,
      threshold: 1024,
    }),
    compression({
      algorithm: "gzip",
      include: /\.(js|css|html|svg|json|woff2?)$/,
      threshold: 1024,
    }),
    ...(analyzeBundle
      ? [
          visualizer({
            filename: "dist/bundle-stats.html",
            gzipSize: true,
            brotliSize: true,
            open: false,
          }),
        ]
      : []),
  ],
  optimizeDeps: {
    include: ["html2canvas-pro", "jspdf", "xlsx"],
  },
  resolve: {
    alias: {
      html2canvas: "html2canvas-pro",
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
      ...apiBaseAliases(import.meta.dirname),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    sourcemap: false,
    minify: "esbuild",
    // Keep heavy optional vendors out of the critical modulepreload list so the
    // marketing homepage does not download charts/motion/academy until needed.
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter((dep) => !dep.includes("vendor-motion"));
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes("/node_modules/react/") || id.includes("/node_modules/react-dom/") || id.includes("/node_modules/scheduler/")) {
            return "vendor-react";
          }
          if (id.includes("/node_modules/framer-motion/") || id.includes("/node_modules/motion-dom/")) {
            return "vendor-motion";
          }
          if (id.includes("/node_modules/@tanstack/")) {
            return "vendor-query";
          }
          if (id.includes("/node_modules/@radix-ui/")) {
            return "vendor-radix";
          }
          if (id.includes("/node_modules/lucide-react/")) {
            return "vendor-lucide";
          }
          if (id.includes("/node_modules/wouter/")) {
            return "vendor-router";
          }
          // Do NOT force /components/academy/* into a shared manual chunk.
          // That caused the homepage landing chunk to statically import
          // academy-shared (shared utils got pulled into that bucket).
        },
      },
    },
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    proxy: createViteDevProxies(),
    // Windows: polling avoids chokidar/esbuild native watcher crashes (exit 0xC0000409).
    watch:
      process.platform === "win32"
        ? { usePolling: true, interval: 1000, ignored: ["**/node_modules/**", "**/.git/**"] }
        : undefined,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    proxy: createViteDevProxies(),
  },
});
