import { useCallback, useEffect, useState } from "react";
import {
  ShieldCheck,
  Flag,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  History,
  UserCheck,
  Phone,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { useAdminPageGuard } from "@/components/admin/use-admin-page-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";

type IdentityReportRow = {
  id: number;
  reportCode: string;
  reporterActorType: string;
  tournamentId: number | null;
  playerId: number | null;
  globalPlayerId: string | null;
  submittedMobile: string | null;
  issueCategory: string;
  description: string;
  supportingInfo: string | null;
  status: string;
  adminNotes: string | null;
  resolutionSummary: string | null;
  createdAt: string;
};

type PlayerIdentityRow = {
  id: string;
  canonicalName: string;
  mobileNumber: string | null;
  email: string | null;
  city: string | null;
  sport: string;
  defaultRole: string | null;
  ownershipStatus: string;
  ownerMemberId: string | null;
  claimedAt: string | null;
  verifiedAt: string | null;
};

type IdentityAuditRow = {
  id: number;
  eventAction: string;
  eventSeverity: string;
  outcome: string;
  actorType: string;
  actorLabel: string | null;
  summary: string;
  reason: string | null;
  tournamentId: number | null;
  occurredAt: string;
};

export default function AdminIdentityReportsPage() {
  const { isLoggedIn } = useAdminPageGuard();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState("reports");
  const [reports, setReports] = useState<IdentityReportRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [tournamentFilter, setTournamentFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingReports, setLoadingReports] = useState(false);

  const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
  const [reportDetail, setReportDetail] = useState<any | null>(null);
  const [editStatus, setEditStatus] = useState("under_review");
  const [editNotes, setEditNotes] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [savingReport, setSavingReport] = useState(false);

  const [correctGpId, setCorrectGpId] = useState("");
  const [correctNewMobile, setCorrectNewMobile] = useState("");
  const [correctReason, setCorrectReason] = useState("");
  const [correctingMobile, setCorrectingMobile] = useState(false);

  const [identities, setIdentities] = useState<PlayerIdentityRow[]>([]);
  const [ownershipFilter, setOwnershipFilter] = useState("all");
  const [identityQuery, setIdentityQuery] = useState("");
  const [loadingIdentities, setLoadingIdentities] = useState(false);

  const [auditRows, setAuditRows] = useState<IdentityAuditRow[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (tournamentFilter.trim()) params.set("tournamentId", tournamentFilter.trim());
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      const res = await fetch(`/api/auth/admin/identity-reports?${params.toString()}`, {
        credentials: "include",
      });
      if (res.ok) setReports(await res.json());
    } finally {
      setLoadingReports(false);
    }
  }, [statusFilter, tournamentFilter, searchQuery]);

  const loadIdentities = useCallback(async () => {
    setLoadingIdentities(true);
    try {
      const params = new URLSearchParams();
      if (ownershipFilter !== "all") params.set("ownershipStatus", ownershipFilter);
      if (identityQuery.trim()) params.set("q", identityQuery.trim());
      const res = await fetch(`/api/auth/admin/player-identities?${params.toString()}`, {
        credentials: "include",
      });
      if (res.ok) setIdentities(await res.json());
    } finally {
      setLoadingIdentities(false);
    }
  }, [ownershipFilter, identityQuery]);

  const loadAudit = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const res = await fetch("/api/auth/admin/identity-audit-history", {
        credentials: "include",
      });
      if (res.ok) setAuditRows(await res.json());
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;
    if (activeTab === "reports") void loadReports();
    if (activeTab === "identities") void loadIdentities();
    if (activeTab === "audit") void loadAudit();
  }, [isLoggedIn, activeTab, loadReports, loadIdentities, loadAudit]);

  async function openReportDetail(id: number) {
    setSelectedReportId(id);
    setReportDetail(null);
    const res = await fetch(`/api/auth/admin/identity-reports/${id}`, {
      credentials: "include",
    });
    if (res.ok) {
      const data = await res.json();
      setReportDetail(data);
      setEditStatus(data.report.status);
      setEditNotes(data.report.adminNotes ?? "");
      setEditSummary(data.report.resolutionSummary ?? "");
      setCorrectGpId(
        data.report.globalPlayerId ?? data.matchingGlobalPlayers?.[0]?.id ?? "",
      );
      setCorrectNewMobile("");
      setCorrectReason("");
    }
  }

  async function handleSaveReport() {
    if (!selectedReportId) return;
    setSavingReport(true);
    try {
      const res = await fetch(`/api/auth/admin/identity-reports/${selectedReportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          status: editStatus,
          adminNotes: editNotes || null,
          resolutionSummary: editSummary || null,
        }),
      });
      if (!res.ok) {
        toast({ title: "Update failed", variant: "destructive" });
        return;
      }
      toast({ title: "Report updated" });
      await openReportDetail(selectedReportId);
      void loadReports();
    } finally {
      setSavingReport(false);
    }
  }

  async function handleCorrectMobile(e: React.FormEvent) {
    e.preventDefault();
    if (!correctGpId.trim() || !correctNewMobile.trim() || correctReason.trim().length < 5) {
      toast({
        title: "Global Player ID, new mobile, and reason (min 5 chars) are required.",
        variant: "destructive",
      });
      return;
    }
    setCorrectingMobile(true);
    try {
      const res = await fetch("/api/auth/admin/identity/correct-mobile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          globalPlayerId: correctGpId.trim(),
          newMobileNumber: correctNewMobile.trim(),
          reason: correctReason.trim(),
          reportId: selectedReportId ?? undefined,
          updateTournamentPlayers: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: "Mobile correction blocked",
          description: data?.error || "Conflict or permission error",
          variant: "destructive",
        });
        return;
      }
      toast({
        title: "Canonical mobile corrected",
        description: `${data.globalPlayerId}: ${data.previousMobile ?? "none"} → ${data.newMobile}`,
      });
      if (selectedReportId) await openReportDetail(selectedReportId);
      void loadReports();
    } finally {
      setCorrectingMobile(false);
    }
  }

  return (
    <AdminShell title="Player Identity & Reports">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Player Identity & Verification</h1>
            <p className="text-sm text-muted-foreground">
              Investigate identity reports, track claimed vs. unclaimed Global Player profiles, and audit mobile corrections.
            </p>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex flex-wrap h-auto w-full sm:w-fit justify-start gap-1">
            <TabsTrigger value="reports" className="gap-1.5">
              <Flag className="h-4 w-4" />
              Identity Reports
            </TabsTrigger>
            <TabsTrigger value="identities" className="gap-1.5">
              <UserCheck className="h-4 w-4" />
              Verification Status
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5">
              <History className="h-4 w-4" />
              Correction Audit
            </TabsTrigger>
          </TabsList>

          <TabsContent value="reports" className="space-y-4">
            <Card>
              <CardContent className="flex flex-wrap items-center gap-3 pt-4">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    placeholder="Search report code, mobile, GP ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="under_review">Under Review</SelectItem>
                    <SelectItem value="more_info_required">More Info Required</SelectItem>
                    <SelectItem value="resolved">Resolved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  className="w-[150px]"
                  placeholder="Tournament ID"
                  value={tournamentFilter}
                  onChange={(e) => setTournamentFilter(e.target.value)}
                />
                <Button variant="outline" size="sm" onClick={() => void loadReports()} disabled={loadingReports}>
                  <RefreshCw className={`mr-1.5 h-4 w-4 ${loadingReports ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </CardContent>
            </Card>

            <div className="space-y-2">
              {reports.length === 0 ? (
                <Card>
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">
                    No identity reports match the current filters.
                  </CardContent>
                </Card>
              ) : (
                reports.map((r) => (
                  <Card
                    key={r.id}
                    className="cursor-pointer transition hover:border-primary/40"
                    onClick={() => void openReportDetail(r.id)}
                  >
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold">{r.reportCode}</span>
                          <Badge variant="outline" className="capitalize">
                            {r.issueCategory.replace(/_/g, " ")}
                          </Badge>
                          <Badge variant={r.status === "resolved" ? "default" : "secondary"} className="capitalize">
                            {r.status.replace(/_/g, " ")}
                          </Badge>
                          {r.submittedMobile && (
                            <span className="text-xs font-mono text-muted-foreground">{r.submittedMobile}</span>
                          )}
                        </div>
                        <p className="text-sm">{r.description}</p>
                      </div>
                      <div className="text-right text-xs text-muted-foreground">
                        <div>By {r.reporterActorType}</div>
                        <div>{new Date(r.createdAt).toLocaleString()}</div>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

          <TabsContent value="identities" className="space-y-4">
            <Card>
              <CardContent className="flex flex-wrap items-center gap-3 pt-4">
                <Input
                  className="flex-1 min-w-[220px]"
                  placeholder="Search name, mobile, or gp_* ID..."
                  value={identityQuery}
                  onChange={(e) => setIdentityQuery(e.target.value)}
                />
                <Select value={ownershipFilter} onValueChange={setOwnershipFilter}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Ownership States</SelectItem>
                    <SelectItem value="unclaimed">Unclaimed</SelectItem>
                    <SelectItem value="pending_verification">Pending Verification</SelectItem>
                    <SelectItem value="claimed">Claimed</SelectItem>
                    <SelectItem value="verified">Verified</SelectItem>
                    <SelectItem value="under_admin_review">Under Admin Review</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" onClick={() => void loadIdentities()} disabled={loadingIdentities}>
                  <RefreshCw className={`mr-1.5 h-4 w-4 ${loadingIdentities ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </CardContent>
            </Card>

            <div className="space-y-2">
              {identities.map((gp) => (
                <Card key={gp.id}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{gp.canonicalName}</span>
                        <span className="font-mono text-xs text-muted-foreground">{gp.id}</span>
                        <Badge
                          variant={gp.ownershipStatus === "verified" ? "default" : "outline"}
                          className="capitalize"
                        >
                          {gp.ownershipStatus.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Mobile: {gp.mobileNumber || "—"} • City: {gp.city || "—"} • Member: {gp.ownerMemberId || "Unlinked"}
                      </p>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {gp.verifiedAt ? `Verified ${new Date(gp.verifiedAt).toLocaleDateString()}` : "Not verified"}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="audit" className="space-y-3">
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => void loadAudit()} disabled={loadingAudit}>
                <RefreshCw className={`mr-1.5 h-4 w-4 ${loadingAudit ? "animate-spin" : ""}`} />
                Refresh Audit Trail
              </Button>
            </div>
            {auditRows.map((a) => (
              <Card key={a.id}>
                <CardContent className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={a.eventSeverity === "critical" ? "destructive" : "outline"}>
                        {a.eventAction}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        Actor: {a.actorLabel || a.actorType}
                      </span>
                    </div>
                    <p>{a.summary}</p>
                    {a.reason && <p className="text-xs text-muted-foreground">Reason: {a.reason}</p>}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(a.occurredAt).toLocaleString()}
                  </span>
                </CardContent>
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      </div>

      <Sheet open={selectedReportId !== null} onOpenChange={(o) => { if (!o) setSelectedReportId(null); }}>
        <SheetContent className="w-full sm:max-w-[560px] overflow-y-auto space-y-5">
          <SheetHeader>
            <SheetTitle>
              {reportDetail?.report?.reportCode ?? "Identity Report"}
            </SheetTitle>
            <SheetDescription>
              Review historical records and perform super-admin canonical mobile corrections if justified.
            </SheetDescription>
          </SheetHeader>

          {reportDetail && (
            <div className="space-y-5 text-sm">
              <div className="rounded-lg border p-3 space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{reportDetail.report.issueCategory}</Badge>
                  <Badge>{reportDetail.report.status}</Badge>
                </div>
                <p className="font-medium mt-1">{reportDetail.report.description}</p>
                {reportDetail.report.supportingInfo && (
                  <p className="text-xs text-muted-foreground">Supporting: {reportDetail.report.supportingInfo}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Submitted Mobile: {reportDetail.report.submittedMobile || "—"} • GP ID: {reportDetail.report.globalPlayerId || "—"}
                </p>
              </div>

              <div>
                <h4 className="font-semibold mb-2">Matching Global Players ({reportDetail.matchingGlobalPlayers?.length ?? 0})</h4>
                <div className="space-y-1.5">
                  {(reportDetail.matchingGlobalPlayers ?? []).map((gp: any) => (
                    <div key={gp.id} className="rounded border p-2 text-xs">
                      <strong>{gp.canonicalName}</strong> ({gp.id}) — {gp.mobileNumber} • Status: {gp.ownershipStatus}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-semibold mb-2">Historical Tournament Registrations ({reportDetail.historicalRegistrations?.length ?? 0})</h4>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {(reportDetail.historicalRegistrations ?? []).map((p: any) => (
                    <div key={p.id} className="rounded border p-2 text-xs">
                      <strong>{p.name}</strong> (Player #{p.id}) • {p.tournamentName || `Tournament #${p.tournamentId}`} • {p.mobileNumber}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 rounded-lg border p-3">
                <h4 className="font-semibold">Update Report Status</h4>
                <Select value={editStatus} onValueChange={setEditStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="under_review">Under Review</SelectItem>
                    <SelectItem value="more_info_required">More Info Required</SelectItem>
                    <SelectItem value="resolved">Resolved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
                <Textarea
                  rows={2}
                  placeholder="Internal admin notes..."
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
                <Input
                  placeholder="Resolution summary (visible to organizer)..."
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                />
                <Button size="sm" disabled={savingReport} onClick={() => void handleSaveReport()}>
                  Save Report Status
                </Button>
              </div>

              <form onSubmit={handleCorrectMobile} className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                <h4 className="font-semibold flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-amber-600" />
                  Super-Admin Canonical Mobile Correction
                </h4>
                <div className="space-y-1">
                  <Label className="text-xs">Global Player ID</Label>
                  <Input value={correctGpId} onChange={(e) => setCorrectGpId(e.target.value)} placeholder="gp_..." />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">New Canonical Mobile Number</Label>
                  <Input value={correctNewMobile} onChange={(e) => setCorrectNewMobile(e.target.value)} placeholder="10-digit mobile" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Mandatory Audit Reason</Label>
                  <Input value={correctReason} onChange={(e) => setCorrectReason(e.target.value)} placeholder="Verified offline via..." />
                </div>
                <Button type="submit" size="sm" variant="destructive" disabled={correctingMobile}>
                  Correct Canonical Mobile & Revoke Sessions
                </Button>
              </form>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </AdminShell>
  );
}
