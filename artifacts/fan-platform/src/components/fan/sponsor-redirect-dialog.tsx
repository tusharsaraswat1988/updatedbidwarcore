import { ExternalLink, ShieldCheck } from "lucide-react";
import {
  getSponsorWebsiteHostname,
  sanitizeSponsorWebsiteUrl,
  type SponsorLogo,
} from "@workspace/api-base/sponsor-priority";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
      <DialogContent className="w-[min(336px,calc(100vw-2rem))] sm:max-w-[360px] rounded-2xl p-4 sm:p-5 gap-3">
        <DialogHeader className="space-y-2.5 pr-6">
          <div className="flex items-center gap-3 text-left">
            {logoSrc ? (
              <div className="h-10 w-14 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center shrink-0 shadow-2xs dark:border-white/10">
                <img
                  src={logoSrc}
                  alt={displayName}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : (
              <div className="h-10 w-10 rounded-xl border border-[#176B9A]/25 bg-[#EAF3FA] flex items-center justify-center shrink-0 dark:border-sky-400/25 dark:bg-sky-500/15">
                <ExternalLink className="h-4 w-4 text-[#176B9A] dark:text-sky-300" />
              </div>
            )}
            <div className="min-w-0">
              <DialogTitle className="text-sm sm:text-base font-semibold text-slate-800 dark:text-white leading-snug break-words">
                Visit {displayName}?
              </DialogTitle>
              {sponsor?.type ? (
                <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {String(sponsor.type).replace(/_/g, " ")}
                </p>
              ) : null}
            </div>
          </div>

          <DialogDescription className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed text-left">
            You&apos;ll open the sponsor&apos;s website in a new tab.
          </DialogDescription>
        </DialogHeader>

        {safeUrl ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 flex items-center gap-2 dark:border-white/10 dark:bg-white/5">
            <ShieldCheck className="h-4 w-4 text-[#176B9A] dark:text-sky-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-800 dark:text-white truncate">
                {hostname || safeUrl}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={safeUrl}>
                {safeUrl}
              </p>
            </div>
          </div>
        ) : null}

        {safeUrl ? (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onOpenChange(false)}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F2942] to-[#176B9A] px-4 text-sm font-semibold text-white shadow-[0_6px_16px_-6px_rgba(23,107,154,0.5)] transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#176B9A] focus-visible:ring-offset-2"
          >
            <span>Open Website</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
