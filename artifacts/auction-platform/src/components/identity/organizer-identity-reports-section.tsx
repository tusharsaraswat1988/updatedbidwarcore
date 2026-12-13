import { useState, useEffect, useCallback } from "react";
import { Flag, RefreshCw, Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ReportIdentityDialog } from "./report-identity-dialog";

type OrganizerIdentityReport = {
  id: number;
  reportCode: string;
  reporterActorType: string;
  playerId: number | null;
  globalPlayerId: string | null;
  submittedMobile: string | null;
  issueCategory: string;
  description: string;
  status: string;
  resolutionSummary: string | null;
  createdAt: string;
};

export function OrganizerIdentityReportsSection({ tournamentId }: { tournamentId: number }) {
  const [reports, setReports] = useState<OrganizerIdentityReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/identity-reports`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        setReports(Array.isArray(data) ? data : []);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [tournamentId]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <Card className="mt-6">
      <CardHeader className="flex flex-row items-center justify-between gap-4 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <Flag className="h-4 w-4 text-amber-600" />
            Player Identity Reports
          </CardTitle>
          <CardDescription>
            Submit or track mobile-number and Global Player identity mismatch reports for this tournament.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void loadReports()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button type="button" size="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Report to Admin
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No identity reports submitted for this tournament.
          </p>
        ) : (
          <div className="space-y-2">
            {reports.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold">{r.reportCode}</span>
                    <Badge variant="outline" className="text-xs capitalize">
                      {r.issueCategory.replace(/_/g, " ")}
                    </Badge>
                    <Badge
                      variant={r.status === "resolved" ? "default" : "secondary"}
                      className="text-xs capitalize"
                    >
                      {r.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{r.description}</p>
                  {r.resolutionSummary && (
                    <p className="text-xs font-medium text-emerald-700">
                      Resolution: {r.resolutionSummary}
                    </p>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">
                  {new Date(r.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ReportIdentityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        tournamentId={tournamentId}
        onSubmitted={() => void loadReports()}
      />
    </Card>
  );
}
