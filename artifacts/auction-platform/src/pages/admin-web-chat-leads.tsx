import { useCallback, useEffect, useState } from "react";
import { useSearch } from "wouter";
import {
  CheckCircle2,
  Clock,
  Flame,
  Globe,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { useAdminPageGuard } from "@/components/admin/use-admin-page-guard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatRelativeTimestamp } from "@/lib/format-relative-time";
import { buildWhatsAppLink } from "@/lib/admin-notifications";

interface WebChatLeadRow {
  id: number;
  sessionToken: string;
  visitorName: string | null;
  visitorCity: string | null;
  visitorPhone: string | null;
  language: string;
  exploredTopics: string[];
  leadTemperature: "explorer" | "warm" | "hot";
  status: "active" | "handed_off" | "contacted" | "resolved";
  summaryText: string | null;
  adminNotes: string | null;
  whatsappPushedAt: string | null;
  whatsappPushStatus: "pending" | "sent" | "failed" | "skipped";
  whatsappPushError: string | null;
  createdAt: string;
  lastActivityAt: string;
}

interface WebChatMessageRow {
  id: number;
  sessionId: number;
  sender: "user" | "bot" | "system";
  messageType: string;
  content: string;
  metadata?: {
    card?: { title?: string };
    intent?: string;
    topic?: string;
  } | null;
  createdAt: string;
}

const TOPIC_LABELS: Record<string, string> = {
  pricing: "Pricing & Discounts",
  setup: "Ease of Setup",
  fan_pages: "Live Fan Pages",
  how_to_use: "How to Use",
  talk_to_team: "Talk to Team",
};

function temperatureBadge(temp: WebChatLeadRow["leadTemperature"]) {
  if (temp === "hot") {
    return (
      <Badge variant="outline" className="border-rose-500/40 bg-rose-500/10 text-rose-700 text-[10px]">
        <Flame className="mr-1 h-3 w-3" />
        Hot
      </Badge>
    );
  }
  if (temp === "warm") {
    return (
      <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-700 text-[10px]">
        Warm
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-slate-400/40 bg-slate-500/10 text-slate-600 text-[10px]">
      Explorer
    </Badge>
  );
}

function waStatusBadge(status: WebChatLeadRow["whatsappPushStatus"]) {
  if (status === "sent") {
    return (
      <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 text-[10px]">
        <CheckCircle2 className="mr-1 h-3 w-3" />
        WA Pushed
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge variant="outline" className="border-red-500/40 bg-red-500/10 text-red-700 text-[10px]">
        WA Failed
      </Badge>
    );
  }
  if (status === "skipped") {
    return (
      <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-700 text-[10px]">
        WA Skipped
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-slate-400/40 bg-slate-500/10 text-slate-600 text-[10px]">
      <Clock className="mr-1 h-3 w-3" />
      WA Pending
    </Badge>
  );
}

export default function AdminWebChatLeadsPage() {
  const { isLoggedIn, isLoading } = useAdminPageGuard();
  const searchStr = useSearch();

  const [leads, setLeads] = useState<WebChatLeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loadingList, setLoadingList] = useState(true);

  const [statusFilter, setStatusFilter] = useState("all");
  const [tempFilter, setTempFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedId, setSelectedId] = useState<number | null>(() => {
    try {
      const id = Number(new URLSearchParams(searchStr).get("lead"));
      return Number.isFinite(id) && id > 0 ? id : null;
    } catch {
      return null;
    }
  });
  const [selectedLead, setSelectedLead] = useState<WebChatLeadRow | null>(null);
  const [messages, setMessages] = useState<WebChatMessageRow[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [adminNotesDraft, setAdminNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [pushingWa, setPushingWa] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchLeads = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = new URLSearchParams({
        limit: "50",
        status: statusFilter,
        temperature: tempFilter,
      });
      if (searchQuery) params.set("search", searchQuery);

      const res = await fetch(`/api/auth/admin/web-chat/leads?${params}`, {
        credentials: "include",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items: WebChatLeadRow[]; total: number };
      setLeads(data.items ?? []);
      setTotal(data.total ?? 0);
      if (!selectedId && data.items?.length) {
        setSelectedId(data.items[0].id);
      }
    } finally {
      setLoadingList(false);
    }
  }, [statusFilter, tempFilter, searchQuery, selectedId]);

  const fetchLeadDetail = useCallback(async (id: number) => {
    setLoadingDetail(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/admin/web-chat/leads/${id}`, {
        credentials: "include",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        lead: WebChatLeadRow;
        messages: WebChatMessageRow[];
      };
      setSelectedLead(data.lead);
      setMessages(data.messages ?? []);
      setAdminNotesDraft(data.lead.adminNotes ?? "");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn) return;
    void fetchLeads();
  }, [isLoggedIn, fetchLeads]);

  useEffect(() => {
    if (!isLoggedIn || !selectedId) return;
    void fetchLeadDetail(selectedId);
  }, [isLoggedIn, selectedId, fetchLeadDetail]);

  async function handleUpdateLead(patch: { status?: WebChatLeadRow["status"]; adminNotes?: string | null }) {
    if (!selectedLead) return;
    setSavingNotes(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/admin/web-chat/leads/${selectedLead.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error("Update failed");
      const data = (await res.json()) as { lead: WebChatLeadRow };
      setSelectedLead(data.lead);
      setLeads((prev) => prev.map((l) => (l.id === data.lead.id ? data.lead : l)));
      setFeedback("Lead updated.");
    } catch {
      setFeedback("Could not update lead.");
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleResendWhatsApp() {
    if (!selectedLead) return;
    setPushingWa(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/auth/admin/web-chat/leads/${selectedLead.id}/resend-whatsapp`, {
        method: "POST",
        credentials: "include",
      });
      const data = (await res.json()) as {
        lead: WebChatLeadRow;
        whatsappStatus: string;
        whatsappError?: string;
      };
      if (data.lead) {
        setSelectedLead(data.lead);
        setLeads((prev) => prev.map((l) => (l.id === data.lead.id ? data.lead : l)));
      }
      setFeedback(
        data.whatsappStatus === "sent"
          ? "Summary pushed to your Admin WhatsApp!"
          : `WhatsApp push ${data.whatsappStatus}${data.whatsappError ? `: ${data.whatsappError}` : ""}`,
      );
    } catch {
      setFeedback("Failed to push WhatsApp summary.");
    } finally {
      setPushingWa(false);
    }
  }

  if (isLoading || !isLoggedIn) return null;

  const hotCount = leads.filter((l) => l.leadTemperature === "hot").length;
  const pushedCount = leads.filter((l) => l.whatsappPushStatus === "sent").length;

  return (
    <AdminShell
      title="Talk to Us Leads"
      eyebrow="Conversations & WhatsApp Summaries"
      actions={
        <Button variant="outline" size="sm" onClick={() => void fetchLeads()} disabled={loadingList}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      }
    >
      <div className="space-y-4">
        {/* Summary Bar */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs text-muted-foreground">Total Conversations</p>
                <p className="text-2xl font-bold">{total}</p>
              </div>
              <MessageSquare className="h-5 w-5 text-primary" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs text-muted-foreground">Hot / Callback Leads</p>
                <p className="text-2xl font-bold">{hotCount}</p>
              </div>
              <Flame className="h-5 w-5 text-rose-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs text-muted-foreground">Pushed to Admin WhatsApp</p>
                <p className="text-2xl font-bold">{pushedCount}</p>
              </div>
              <MessageCircle className="h-5 w-5 text-emerald-600" />
            </CardContent>
          </Card>
        </div>

        {/* Filter Bar */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <form
              className="relative flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                setSearchQuery(searchInput.trim());
              }}
            >
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by name, city, phone, or summary..."
                className="pl-9"
              />
            </form>
            <Select value={tempFilter} onValueChange={setTempFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Temperature" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Leads</SelectItem>
                <SelectItem value="hot">Hot</SelectItem>
                <SelectItem value="warm">Warm</SelectItem>
                <SelectItem value="explorer">Explorer</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="handed_off">Handed Off</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="contacted">Contacted</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        {/* Master-Detail Conversation Workspace */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_1fr]">
          {/* Leads List */}
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-border px-4 py-3">
              <CardTitle className="text-sm font-semibold">Recent Visitors</CardTitle>
              <CardDescription className="text-xs">Select a visitor to read full chat & summary</CardDescription>
            </CardHeader>
            <div className="max-h-[620px] divide-y divide-border overflow-y-auto">
              {loadingList ? (
                <div className="p-6 text-center text-xs text-muted-foreground">Loading conversations...</div>
              ) : leads.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No &ldquo;Talk to us !&rdquo; conversations yet.
                </div>
              ) : (
                leads.map((item) => {
                  const active = selectedId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full px-4 py-3 text-left transition cursor-pointer ${
                        active ? "bg-primary/10 border-l-4 border-l-primary" : "hover:bg-accent/40"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {item.visitorName || `Visitor #${item.id}`}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {item.visitorCity || "City not shared"}
                            {item.visitorPhone ? ` · ${item.visitorPhone}` : ""}
                          </p>
                        </div>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {formatRelativeTimestamp(item.lastActivityAt)}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {temperatureBadge(item.leadTemperature)}
                        {waStatusBadge(item.whatsappPushStatus)}
                        <Badge variant="secondary" className="text-[10px] uppercase">
                          {item.language}
                        </Badge>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </Card>

          {/* Detail & Transcript */}
          <Card className="flex flex-col overflow-hidden">
            {!selectedLead ? (
              <div className="flex min-h-[420px] items-center justify-center p-6 text-sm text-muted-foreground">
                Select a conversation on the left to inspect its complete transcript and WhatsApp summary.
              </div>
            ) : (
              <>
                <CardHeader className="border-b border-border space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="flex items-center gap-2 text-lg">
                          <User className="h-4 w-4 text-primary" />
                          {selectedLead.visitorName || `Visitor #${selectedLead.id}`}
                        </CardTitle>
                        {temperatureBadge(selectedLead.leadTemperature)}
                        {waStatusBadge(selectedLead.whatsappPushStatus)}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {selectedLead.visitorCity || "No city"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" />
                          {selectedLead.visitorPhone || "No phone"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Globe className="h-3.5 w-3.5" />
                          {selectedLead.language}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedLead.visitorPhone ? (
                        <Button asChild size="sm" variant="outline" className="border-emerald-600/40 text-emerald-700 hover:bg-emerald-50">
                          <a
                            href={buildWhatsAppLink(
                              selectedLead.visitorPhone,
                              `Namaste ${selectedLead.visitorName || ""}! Thank you for talking with BidWar. How can we help with your tournament?`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                            WhatsApp Visitor
                          </a>
                        </Button>
                      ) : null}

                      <Button
                        size="sm"
                        variant="default"
                        disabled={pushingWa}
                        onClick={() => void handleResendWhatsApp()}
                      >
                        <Send className="mr-1.5 h-3.5 w-3.5" />
                        {pushingWa ? "Sending..." : "Push Summary to My WhatsApp"}
                      </Button>
                    </div>
                  </div>

                  {/* Summary Box */}
                  <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      <span>Conversation Summary</span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {selectedLead.summaryText || "Summary will populate once visitor interacts or requests team handoff."}
                    </p>
                    {selectedLead.exploredTopics?.length ? (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {selectedLead.exploredTopics.map((t) => (
                          <Badge key={t} variant="secondary" className="text-[10px]">
                            {TOPIC_LABELS[t] ?? t}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                    {selectedLead.whatsappPushError ? (
                      <p className="text-[11px] text-amber-700">
                        WhatsApp note: {selectedLead.whatsappPushError}
                      </p>
                    ) : null}
                  </div>

                  {/* Status + Notes */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[180px_1fr_auto] items-start">
                    <Select
                      value={selectedLead.status}
                      onValueChange={(val) =>
                        void handleUpdateLead({ status: val as WebChatLeadRow["status"] })
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="handed_off">Handed Off</SelectItem>
                        <SelectItem value="contacted">Contacted</SelectItem>
                        <SelectItem value="resolved">Resolved</SelectItem>
                      </SelectContent>
                    </Select>
                    <Textarea
                      rows={1}
                      value={adminNotesDraft}
                      onChange={(e) => setAdminNotesDraft(e.target.value)}
                      placeholder="Internal admin follow-up notes..."
                      className="min-h-[36px] text-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={savingNotes}
                      onClick={() => void handleUpdateLead({ adminNotes: adminNotesDraft })}
                    >
                      Save Note
                    </Button>
                  </div>

                  {feedback ? <p className="text-xs font-medium text-primary">{feedback}</p> : null}
                </CardHeader>

                {/* Complete Transcript */}
                <CardContent className="flex-1 max-h-[420px] overflow-y-auto p-4 space-y-3 bg-muted/20">
                  {loadingDetail ? (
                    <p className="text-xs text-muted-foreground">Loading full transcript...</p>
                  ) : messages.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No messages logged in this session.</p>
                  ) : (
                    messages.map((m) => {
                      const isUser = m.sender === "user";
                      return (
                        <div key={m.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                          <div
                            className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                              isUser
                                ? "bg-primary text-primary-foreground"
                                : "border border-border bg-card text-foreground"
                            }`}
                          >
                            <div className="mb-1 flex items-center gap-2 text-[10px] opacity-75">
                              <span className="font-semibold uppercase">
                                {isUser ? selectedLead.visitorName || "Visitor" : "BidWar Agent"}
                              </span>
                              <span>·</span>
                              <span>{new Date(m.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
                              {m.messageType === "chip_selection" ? <span>(Clicked Option)</span> : null}
                            </div>
                            <p className="whitespace-pre-wrap">{m.content}</p>
                            {m.metadata?.card?.title ? (
                              <p className="mt-1 text-[10px] font-semibold opacity-80">
                                Card shown: {m.metadata.card.title}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </>
            )}
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}
