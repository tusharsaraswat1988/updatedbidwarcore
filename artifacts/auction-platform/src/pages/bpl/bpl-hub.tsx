import { useEffect, useState } from "react";
import { Link } from "wouter";
import {
  ChevronRight,
  Crown,
  RefreshCw,
  Trophy,
} from "lucide-react";
import { PublicWebsiteLayout } from "@/components/public-website-layout";
import { useBranding } from "@/hooks/use-branding";
import { useLiveFanPagesUrl } from "@/lib/initial-data/use-live-fan-pages-url";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BplEditionView } from "@/components/bpl/bpl-edition-view";
import {
  fetchActiveBplEdition,
  fetchPublicBplEditions,
  type BplEdition,
} from "@/lib/bpl-api";

export default function BplHubPage() {
  const { brandName } = useBranding();
  const liveFanPagesUrl = useLiveFanPagesUrl();

  const [activeEdition, setActiveEdition] = useState<BplEdition | null>(null);
  const [allEditions, setAllEditions] = useState<BplEdition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (initial: boolean) => {
    if (initial) {
      setLoading(true);
      setError(null);
    }
    try {
      const [activeRes, editionsRes] = await Promise.all([
        fetchActiveBplEdition(),
        fetchPublicBplEditions().catch(() => []),
      ]);
      setActiveEdition(activeRes.edition);
      setAllEditions(editionsRes);
      setError(null);
    } catch (err: unknown) {
      if (initial) setError(err instanceof Error ? err.message : "Failed to load BPL data");
    } finally {
      if (initial) setLoading(false);
    }
  };

  useEffect(() => {
    void loadData(true);
    const timer = window.setInterval(() => void loadData(false), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <PublicWebsiteLayout>
      <title>
        {activeEdition
          ? `${activeEdition.name} | ${brandName}`
          : `BidWar Premier League | ${brandName}`}
      </title>

      {/* Main Container */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {loading ? (
          <div className="space-y-8">
            <div className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-14 space-y-6 shadow-xs">
              <Skeleton className="h-6 w-48 mx-auto" />
              <Skeleton className="h-12 w-3/4 mx-auto" />
              <Skeleton className="h-8 w-64 mx-auto" />
              <div className="flex justify-center gap-4 pt-4">
                <Skeleton className="h-11 w-40" />
                <Skeleton className="h-11 w-40" />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Skeleton className="h-28 rounded-xl" />
              <Skeleton className="h-28 rounded-xl" />
              <Skeleton className="h-28 rounded-xl" />
              <Skeleton className="h-28 rounded-xl" />
            </div>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center space-y-4">
            <p className="text-red-700 text-sm font-medium">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadData(true)}
              className="gap-2 border-slate-300 bg-white text-slate-900"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </Button>
          </div>
        ) : !activeEdition ? (
          /* Empty / Archive Announcement State */
          <div className="rounded-3xl border border-slate-200 bg-white p-12 sm:p-16 text-center space-y-6 shadow-xs">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-700">
              <Crown className="w-8 h-8" />
            </div>
            <div className="space-y-2 max-w-lg mx-auto">
              <h1 className="text-2xl font-black uppercase text-slate-900 tracking-tight">
                BidWar Premier League
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                The next edition of BidWar Premier League is currently being prepared. Check back shortly for confirmed tournament dates and franchise announcements.
              </p>
            </div>
            <div className="pt-2">
              <a href={liveFanPagesUrl}>
                <Button variant="outline" className="gap-2 border-slate-300 bg-white text-slate-900 hover:bg-slate-50">
                  Explore Live Fan Pages <ChevronRight className="w-4 h-4" />
                </Button>
              </a>
            </div>
          </div>
        ) : (
          /* Production-Grade BPL Edition Presentation View */
          <BplEditionView
            edition={activeEdition}
            allEditions={allEditions}
            isSpecificEditionRoute={false}
          />
        )}
      </div>
    </PublicWebsiteLayout>
  );
}
