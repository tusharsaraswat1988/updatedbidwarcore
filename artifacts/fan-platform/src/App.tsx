import React, { useState, useCallback, useEffect } from 'react';
import { Route, Switch, Router as WouterRouter, useParams } from 'wouter';
import { HomePage } from './pages/HomePage';
import UnifiedFanPage from './pages/unified-fan-page';
import { FanBroadcastBackdrop } from './components/fan/fan-broadcast-backdrop';
import { useBranding } from './hooks/use-branding';
import { applyPwaHeadBranding } from './lib/branding-pwa';
import {
  applyFanDocumentTheme,
  persistFanThemePreference,
  resolveFanThemePreference,
} from './lib/fan-theme';
import './styles/global.css';

/**
 * Resolve router base path:
 * - In local dev with VITE_BASE_PATH="/fan/", `import.meta.env.BASE_URL` is "/fan/".
 * - In production/staging built with base="/", if served under "/fan" or "/fan/"
 *   (e.g. staging or single-origin static deploys), detect "/fan" at runtime so
 *   "/" stays the Fan Home route and "/:publicSlug" matches "/fan/:publicSlug".
 */
function resolveFanRouterBase(): string {
  const envBase = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  if (envBase) return envBase;
  if (
    typeof window !== 'undefined' &&
    (window.location.pathname === '/fan' || window.location.pathname.startsWith('/fan/'))
  ) {
    return '/fan';
  }
  return '';
}

const BASE = resolveFanRouterBase();

function BrandingEffects() {
  const { logos, brandName, iconVersion } = useBranding();

  useEffect(() => {
    applyPwaHeadBranding(logos, "/manifest.webmanifest", iconVersion);

    if (brandName && brandName !== "BidWar") {
      document.title = document.title.replace(/BidWar/g, brandName);
    }
  }, [logos, brandName, iconVersion]);

  return null;
}

/** Thin adapter: extracts :publicSlug from the route and passes it to UnifiedFanPage. */
function FanPageRoute({
  toggleTheme,
  theme,
}: {
  toggleTheme: () => void;
  theme: "dark" | "light";
}) {
  const params = useParams<{ publicSlug: string }>();
  return (
    <UnifiedFanPage
      routeIdentifier={params.publicSlug ?? ""}
      toggleTheme={toggleTheme}
      theme={theme}
    />
  );
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => resolveFanThemePreference());

  useEffect(() => {
    applyFanDocumentTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      persistFanThemePreference(next);
      applyFanDocumentTheme(next);
      return next;
    });
  }, []);

  return (
    <WouterRouter base={BASE}>
      <BrandingEffects />
      <FanBroadcastBackdrop />
      <div className="relative z-10 min-h-screen bg-transparent text-slate-900 transition-colors duration-300 dark:text-slate-100">
        <Switch>
          <Route path="/">
            <HomePage toggleTheme={toggleTheme} theme={theme} />
          </Route>
          {/* Tournament fan pages: /VN830108, /RC732504, etc. */}
          <Route path="/:publicSlug">
            <FanPageRoute toggleTheme={toggleTheme} theme={theme} />
          </Route>
          <Route>404: Page Not Found</Route>
        </Switch>
      </div>
    </WouterRouter>
  );
}
