import { ExternalLink, ShieldAlert } from "lucide-react";
import {
  getSponsorWebsiteHostname,
  sanitizeSponsorWebsiteUrl,
  type SponsorLogo,
} from "@workspace/api-base/sponsor-priority";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cldUrl } from "@/lib/cloudinary";

export function SponsorRedirectDialog({
  sponsor,
  open,
  onOpenChange,
}: {
  sponsor: SponsorLogo | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const safeUrl = sanitizeSponsorWebsiteUrl(sponsor?.websiteUrl);
  const hostname = getSponsorWebsiteHostname(sponsor?.websiteUrl);
  const displayName = sponsor?.name?.trim() || "this sponsor";
  const logoSrc = sponsor?.url ? cldUrl(sponsor.url, "headerLogo") || sponsor.url : null;

  return (
    <Dialog open={open && Boolean(safeUrl)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="space-y-3">
          <div className="flex items-center gap-3 text-left">
            {logoSrc ? (
              <div className="h-12 w-16 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center shrink-0 dark:border-white/10">
                <img
                  src={logoSrc}
                  alt={displayName}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : (
              <div className="h-11 w-11 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-center shrink-0">
                <ExternalLink className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
            )}
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                Visit {displayName}?
              </DialogTitle>
              {sponsor?.type ? (
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400 mt-0.5 truncate">
                  {String(sponsor.type).replace(/_/g, " ")}
                </p>
              ) : null}
            </div>
          </div>

          <DialogDescription className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed text-left">
            You are leaving BidWar to open an external website in a new browser tab.
          </DialogDescription>
        </DialogHeader>

        {safeUrl ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center gap-2.5 dark:border-white/10 dark:bg-white/5">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {hostname || safeUrl}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {safeUrl}
              </p>
            </div>
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:space-x-0 pt-1">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
          >
            Cancel
          </button>
          {safeUrl ? (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onOpenChange(false)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
            >
              Open Website
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
