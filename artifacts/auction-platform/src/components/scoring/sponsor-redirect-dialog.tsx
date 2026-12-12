import { ExternalLink, ShieldAlert } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  getSponsorWebsiteHostname,
  sanitizeSponsorWebsiteUrl,
  type SponsorLogo,
} from "@/lib/sponsor-logo";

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

  return (
    <Dialog open={open && Boolean(safeUrl)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md border-white/15 bg-[#0e161d] text-white">
        <DialogHeader className="space-y-3">
          <div className="flex items-center gap-3">
            {sponsor?.url ? (
              <div className="h-12 w-16 rounded-xl border border-white/10 bg-black/40 p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={sponsor.url}
                  alt={displayName}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : (
              <div className="h-11 w-11 rounded-xl border border-amber-400/30 bg-amber-500/15 flex items-center justify-center shrink-0">
                <ExternalLink className="h-5 w-5 text-amber-400" />
              </div>
            )}
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-white leading-tight">
                Visit {displayName}?
              </DialogTitle>
              {sponsor?.type ? (
                <p className="text-[11px] uppercase tracking-wider text-amber-400/90 mt-0.5 truncate">
                  {String(sponsor.type).replace(/_/g, " ")}
                </p>
              ) : null}
            </div>
          </div>

          <DialogDescription className="text-sm text-white/75 leading-relaxed">
            You are leaving BidWar to open an external website in a new browser tab.
          </DialogDescription>
        </DialogHeader>

        {safeUrl ? (
          <div className="rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">
                {hostname || safeUrl}
              </p>
              <p className="text-[11px] text-white/50 truncate">{safeUrl}</p>
            </div>
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {safeUrl ? (
            <Button
              asChild
              className="bg-amber-500 text-black font-semibold hover:bg-amber-400 gap-1.5"
            >
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onOpenChange(false)}
              >
                Open Website
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
