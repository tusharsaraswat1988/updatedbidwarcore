import { motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { formatShortIndianRupee, resolveAuctionUnit } from "@/lib/format";
import { useBranding } from "@/hooks/useBranding";
import { HEADER_BRAND_LOGO_FALLBACK } from "@/lib/brand-assets";

interface Props {
  teamName: string;
  teamColor: string;
  tournamentName?: string;
  auctionDate?: string | null;
  auctionUnit?: string | null;
  playersBought?: number;
  purseSpent?: number;
}

export function Completed({ teamName, teamColor, tournamentName, auctionDate, auctionUnit, playersBought, purseSpent }: Props) {
  const { brandName, logos, poweredByText, miniBrandText } = useBranding();
  const unit = resolveAuctionUnit(auctionUnit);

  const date = auctionDate
    ? new Date(auctionDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })
    : null;

  return (
    <div
      className="h-full flex flex-col items-center justify-center px-6 bg-transparent"
      style={{ background: `radial-gradient(ellipse at top, ${teamColor}10 0%, transparent 55%)` }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, type: "spring" }}
        className="w-full max-w-sm space-y-8 text-center"
      >
        {/* Brand */}
        <div className="flex items-center justify-center gap-2">
          {logos.mini ? (
            <img src={logos.mini} alt={brandName} className="h-8 w-auto opacity-60" />
          ) : (
            <img
              src={HEADER_BRAND_LOGO_FALLBACK}
              alt={brandName}
              className="h-8 w-auto opacity-60"
              onError={(e) => {
                const target = e.currentTarget;
                if (!target.dataset.triedFallback) {
                  target.dataset.triedFallback = "1";
                  target.src = "/assets/branding/bidwar-reverse-logo-official.png";
                }
              }}
            />
          )}
        </div>

        <div className="space-y-4">
          <div
            className="w-28 h-28 rounded-3xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: `${teamColor}20`, border: `3px solid ${teamColor}50` }}
          >
            <CheckCircle2 className="w-16 h-16" style={{ color: teamColor }} />
          </div>
          <div className="space-y-1">
            <h1 className="font-display font-black text-4xl text-white leading-tight">
              {tournamentName || teamName}
            </h1>
            {date && <p className="text-lg text-[#a8a0c4]">{date}</p>}
          </div>
        </div>

        {/* Stats */}
        {(playersBought != null || purseSpent != null) && (
          <div className="grid grid-cols-2 gap-4">
            {playersBought != null && (
              <div
                className="rounded-2xl p-5 text-center"
                style={{ backgroundColor: `${teamColor}12`, border: `1px solid ${teamColor}30` }}
              >
                <p className="font-display font-black text-5xl" style={{ color: teamColor }}>{playersBought}</p>
                <p className="text-sm text-[#a8a0c4] mt-2 uppercase tracking-wider">Players Won</p>
              </div>
            )}
            {purseSpent != null && (
              <div
                className="rounded-2xl p-5 text-center"
                style={{ backgroundColor: `${teamColor}12`, border: `1px solid ${teamColor}30` }}
              >
                <p className="font-display font-black text-3xl" style={{ color: teamColor }}>
                  {formatShortIndianRupee(purseSpent, unit)}
                </p>
                <p className="text-sm text-[#a8a0c4] mt-2 uppercase tracking-wider">Total Spent</p>
              </div>
            )}
          </div>
        )}

        <div
          className="rounded-2xl border px-6 py-5 space-y-2"
          style={{ borderColor: `${teamColor}30`, backgroundColor: `${teamColor}08` }}
        >
          <p className="font-display font-bold text-2xl text-white">Auction Concluded</p>
          <p className="text-base text-[#a8a0c4] leading-relaxed">
            Contact the tournament operator for any further queries.
          </p>
        </div>

        <p className="text-sm text-[#3d3670] uppercase tracking-widest">{poweredByText}</p>
      </motion.div>
    </div>
  );
}
