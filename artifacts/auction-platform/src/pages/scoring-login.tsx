import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { FullscreenLayout } from "@/components/layout";
import { AuthForm } from "@/pages/organizer-portal";
import { useOrganizerAccountAuth } from "@/hooks/use-auth";
import {
  clearOrganizerClientState,
  setOrganizerAccountAuthData,
} from "@/lib/organizer-account-auth-cache";
import { logoutOrganizerAccount } from "@/lib/auth";
import { navigateAfterOrganizerAuth } from "@/lib/navigate-after-organizer-auth";
import type { OrganizerInfo } from "@/lib/auth";
import { Button } from "@/components/ui/button";

type Tournament = {
  id: number;
  name: string;
  sport: string;
  status: string;
  licenseStatus: string;
  city: string | null;
  venue: string | null;
  auctionDate: string | null;
  createdAt: string;
};

function readNextParam(search: string): string {
  try {
    const next = new URLSearchParams(search).get("next") || "";
    return next.startsWith("/") ? next : "";
  } catch {
    return "";
  }
}

function readAuthTab(search: string): "login" | "signup" {
  try {
    return new URLSearchParams(search).get("tab") === "signup" ? "signup" : "login";
  } catch {
    return "login";
  }
}

/**
 * Scoring-only sign-in shell.
 * Uses the shared organizer-account APIs / AuthForm, but never shows the Auction portal.
 */
export default function ScoringLoginPage() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { organizer, isLoggedIn, isLoading, tournaments } = useOrganizerAccountAuth();
  const [authCheckTimedOut, setAuthCheckTimedOut] = useState(false);

  const isLoggedOut = useMemo(() => {
    try {
      return new URLSearchParams(search).get("logged_out") === "1";
    } catch {
      return false;
    }
  }, [search]);

  const next = useMemo(() => readNextParam(search), [search]);
  const initialView = useMemo(() => readAuthTab(search), [search]);

  useEffect(() => {
    if (!isLoading || isLoggedOut) {
      setAuthCheckTimedOut(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setAuthCheckTimedOut(true), 4000);
    return () => window.clearTimeout(timer);
  }, [isLoading, isLoggedOut]);

  useEffect(() => {
    if (isLoggedOut && isLoggedIn) {
      void logoutOrganizerAccount().then(() => {
        clearOrganizerClientState(queryClient);
      });
    }
  }, [isLoggedOut, isLoggedIn, queryClient]);

  useEffect(() => {
    if (isLoggedOut || isLoading || !isLoggedIn) return;
    if (next) {
      navigateAfterOrganizerAuth(next, navigate);
      return;
    }
    // No return path — send to first owned tournament scoring hub when possible.
    const first = tournaments[0];
    if (first) {
      const path =
        first.sport === "badminton"
          ? `/scoring-app/tournament/${first.id}/badminton`
          : `/scoring-app/tournament/${first.id}/score`;
      navigateAfterOrganizerAuth(path, navigate);
    }
  }, [isLoggedOut, isLoading, isLoggedIn, next, navigate, tournaments]);

  function handleAuthSuccess(org: OrganizerInfo, tours: Tournament[]) {
    setOrganizerAccountAuthData(queryClient, { organizer: org, tournaments: tours });
  }

  async function handleSignOut() {
    await logoutOrganizerAccount();
    clearOrganizerClientState(queryClient);
  }

  if (!isLoggedOut && isLoading && !authCheckTimedOut) {
    return (
      <FullscreenLayout>
        <div className="min-h-screen flex items-center justify-center">
          <div
            className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin"
            aria-label="Checking scoring session"
          />
        </div>
      </FullscreenLayout>
    );
  }

  if (!isLoggedOut && isLoggedIn && !next && tournaments.length === 0) {
    return (
      <FullscreenLayout>
        <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
          <div className="w-full max-w-md rounded-2xl border border-border/60 bg-card p-6 text-center space-y-4 shadow-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              BidWar Scoring
            </p>
            <h1 className="text-xl font-semibold text-foreground">No scoring tournaments yet</h1>
            <p className="text-sm text-muted-foreground">
              Signed in as{" "}
              <span className="font-medium text-foreground">
                {organizer?.name || organizer?.email || "Organizer"}
              </span>
              . Create or enable scoring on a tournament in the Organizer Portal first.
            </p>
            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
              <Button
                type="button"
                onClick={() => {
                  window.location.assign("/organizer");
                }}
              >
                Open Organizer Portal
              </Button>
              <Button type="button" variant="outline" onClick={() => void handleSignOut()}>
                Sign out
              </Button>
            </div>
          </div>
        </div>
      </FullscreenLayout>
    );
  }

  if (!isLoggedOut && isLoggedIn && (next || tournaments.length > 0)) {
    return (
      <FullscreenLayout>
        <div className="min-h-screen flex items-center justify-center">
          <div
            className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin"
            aria-label="Redirecting to scoring"
          />
        </div>
      </FullscreenLayout>
    );
  }

  return (
    <FullscreenLayout>
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-[380px] mb-5 text-center space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            BidWar Scoring
          </p>
          <h1 className="text-2xl font-semibold text-foreground">Sign in to continue</h1>
          <p className="text-sm text-muted-foreground">
            Use your organizer account. You will return to the same scoring page after sign-in.
          </p>
        </div>
        <AuthForm
          embedded
          onSuccess={handleAuthSuccess}
          next={next || undefined}
          initialView={initialView}
        />
      </div>
    </FullscreenLayout>
  );
}
