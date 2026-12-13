import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { RefreshCw } from "lucide-react";
import { useAdminAuth } from "@/hooks/use-auth";
import { listAdminTournaments, type AdminTournamentRow } from "@/lib/auth";
import { AdminShell } from "@/components/admin-shell";
import { ReportCenter } from "@/components/reports/report-center";
import type { ShowcaseReportData } from "@/components/reports/showcase-posters";

type AdminReportPreview = ShowcaseReportData;
void (undefined as unknown as AdminReportPreview);

export default function AdminReports() {
  const { isLoading, isLoggedIn: isAdmin } = useAdminAuth();
  const [, navigate] = useLocation();
  const [tournaments, setTournaments] = useState<AdminTournamentRow[]>([]);
  const [tournamentId, setTournamentId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !isAdmin) navigate("/admin/login");
  }, [isLoading, isAdmin, navigate]);

  useEffect(() => {
    let cancel = false;
    async function load() {
      try {
        const list = await listAdminTournaments();
        if (cancel) return;
        setTournaments(list);
        setError(null);
      } catch (e) {
        if (!cancel) setError(e instanceof Error ? e.message : "Failed to load tournaments");
      }
    }
    if (isAdmin) void load();
    return () => {
      cancel = true;
    };
  }, [isAdmin]);

  if (isLoading) {
    return (
      <AdminShell title="Report Center" eyebrow="Platform Settings">
        <div className="flex h-48 items-center justify-center">
          <RefreshCw className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      </AdminShell>
    );
  }

  if (!isAdmin) return null;

  return (
    <AdminShell title="Report Center" eyebrow="Platform Settings">
      <div className="space-y-4">
        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}
        <ReportCenter
          tournamentId={tournamentId}
          tournaments={tournaments}
          onSelectTournament={(id) => setTournamentId(id)}
          hideTournamentSelector={false}
        />
      </div>
    </AdminShell>
  );
}
