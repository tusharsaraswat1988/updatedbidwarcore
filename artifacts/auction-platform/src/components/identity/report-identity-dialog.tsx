import { useState } from "react";
import { Flag, Loader2, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const IDENTITY_ISSUE_CATEGORY_OPTIONS = [
  { value: "incorrect_profile", label: "Incorrect player profile displayed" },
  { value: "mobile_belongs_to_other", label: "Mobile number belongs to another person" },
  { value: "mobile_changed", label: "My mobile number has changed" },
  { value: "duplicate_profile", label: "Duplicate player profile" },
  { value: "multiple_players_same_mobile", label: "Multiple players sharing one mobile number" },
  { value: "incorrect_global_player_id", label: "Incorrect Global Player ID association" },
  { value: "other", label: "Other" },
] as const;

export interface ReportIdentityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMobile?: string;
  registrationCode?: string;
  tournamentId?: number;
  playerId?: number;
  globalPlayerId?: string | null;
  defaultCategory?: string;
  onSubmitted?: (reportCode: string) => void;
}

export function ReportIdentityDialog({
  open,
  onOpenChange,
  defaultMobile = "",
  registrationCode,
  tournamentId,
  playerId,
  globalPlayerId,
  defaultCategory = "incorrect_profile",
  onSubmitted,
}: ReportIdentityDialogProps) {
  const [issueCategory, setIssueCategory] = useState<string>(defaultCategory);
  const [submittedMobile, setSubmittedMobile] = useState<string>(defaultMobile);
  const [description, setDescription] = useState("");
  const [supportingInfo, setSupportingInfo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (description.trim().length < 10) {
      setError("Please describe the issue (at least 10 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/identity-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issueCategory,
          description: description.trim(),
          supportingInfo: supportingInfo.trim() || undefined,
          submittedMobile: (submittedMobile || defaultMobile).trim() || undefined,
          code: registrationCode || undefined,
          tournamentId: tournamentId || undefined,
          playerId: playerId || undefined,
          globalPlayerId: globalPlayerId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Unable to submit report right now.");
        return;
      }
      const code = String(data?.report?.reportCode ?? "SUBMITTED");
      setSubmittedCode(code);
      onSubmitted?.(code);
    } catch {
      setError("Network error while submitting report.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleClose(nextOpen: boolean) {
    if (!nextOpen) {
      setSubmittedCode(null);
      setError(null);
      setDescription("");
      setSupportingInfo("");
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-amber-600" />
            Report Identity Issue to Admin
          </DialogTitle>
          <DialogDescription>
            Submit an identity or mobile-number mismatch for manual admin review. Submitting a report
            does not alter any profile until verified by an administrator.
          </DialogDescription>
        </DialogHeader>

        {submittedCode ? (
          <div className="space-y-4 py-3">
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">Report Submitted ({submittedCode})</p>
                <p className="mt-1 text-xs text-emerald-800">
                  Our team will review the historical records and contact you if verification is needed.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => handleClose(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Issue Category</Label>
              <Select value={issueCategory} onValueChange={setIssueCategory}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {IDENTITY_ISSUE_CATEGORY_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Mobile Number Involved (Optional)</Label>
              <Input
                value={submittedMobile || defaultMobile}
                onChange={(e) => setSubmittedMobile(e.target.value)}
                placeholder="10-digit mobile number"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Explanation / Description *</Label>
              <Textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what looks wrong (e.g. another person's profile appears, or mobile number changed)..."
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Supporting Information (Optional)</Label>
              <Input
                value={supportingInfo}
                onChange={(e) => setSupportingInfo(e.target.value)}
                placeholder="Previous tournament name, old mobile, or alternate contact"
              />
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600">{error}</p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleClose(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Submit Report
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
