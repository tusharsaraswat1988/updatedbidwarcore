import { memo } from "react";
import { cldUrl } from "@/lib/cloudinary";
import { fitSingleLineCqH } from "../ribbon-fit";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";

/**
 * STATE 1 — TOURNAMENT BRANDING V2 (Premium Championship Broadcast Identity)
 * - Strictly ONE horizontal line, full use of 13:1 canvas, zero clipping/ellipsis.
 * - Dominant condensed metallic/champagne gold tournament typography with subtle reflection.
 * - Maximum practical height borderless tournament crest preserving aspect ratio.
 * - Oversized transparent background wordmark + illuminated LIVE beacon.
 */
export const TournamentBrandingState = memo(function TournamentBrandingState({
  tournamentName,
  logoUrl,
}: {
  tournamentName: string;
  logoUrl: string | null;
  venue?: string | null;
}) {
  const displayName = (tournamentName || "BIDWAR LIVE AUCTION").toUpperCase();
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0])
    .join("");
  const fontSize = fitSingleLineCqH(displayName, logoUrl ? 76 : 82, {
    maxCqH: 82,
    minCqH: 14,
    charWidthEm: 0.56,
  });

  return (
    <div className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.6cqw] overflow-hidden">
      {/* Continuous scrolling oversized metallic ghost wordmark for stadium depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center opacity-[0.11] overflow-hidden"
      >
        <div className="bw-ribbon-bg-marquee items-center whitespace-nowrap">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="bw-ribbon-bg-name-echo mx-[3.5cqw] font-black uppercase tracking-[0.08em]"
              style={{ fontSize: "96cqh", lineHeight: 1 }}
            >
              {displayName}
            </span>
          ))}
        </div>
      </div>

      {/* Left Glowing Championship Accent (borderless) */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[86cqh] w-[0.9cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #FFE28A 0%, #F5C542 55%, #F97316 100%)",
          boxShadow: "0 0 22px rgba(245,197,66,0.85)",
        }}
      />

      {/* Full-Height Borderless Crest + Dominant Complete Single-Line Tournament Name */}
      <div className="bw-ribbon-enter-ltr relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.8cqw] overflow-hidden">
        <RibbonImage
          src={logoUrl ? cldUrl(logoUrl, "teamLogo") : null}
          alt={displayName}
          className="h-[94cqh] w-auto max-w-[13cqw] shrink-0 object-contain"
          style={{
            filter:
              "drop-shadow(0 0 18px rgba(245,197,66,0.55)) drop-shadow(0 0 28px rgba(56,189,248,0.35)) drop-shadow(0 2px 8px rgba(0,0,0,0.7))",
          }}
          fallback={
            <div
              className="bw-ribbon-chamfer flex h-[86cqh] w-[8.5cqw] shrink-0 items-center justify-center font-black uppercase tracking-wider"
              style={{
                background: "linear-gradient(135deg, #FFE28A 0%, #F5C542 100%)",
                color: "#07091E",
                fontSize: "42cqh",
                boxShadow: "0 0 24px rgba(245,197,66,0.6)",
              }}
            >
              {initials || "BW"}
            </div>
          }
        />

        <RibbonFitText
          text={displayName}
          initialFontSize={fontSize}
          className="bw-ribbon-text-championship-gold font-black uppercase tracking-[0.02em]"
        />
      </div>

      {/* Right Illuminated LIVE Indicator */}
      <div
        className="relative z-10 flex shrink-0 flex-nowrap items-center gap-[0.6cqw] whitespace-nowrap"
        style={{ paddingRight: "0.4cqw" }}
      >
        <span
          className="bw-ribbon-beacon inline-block h-[22cqh] w-[22cqh] rounded-full shrink-0"
          style={{
            backgroundColor: "#A3E635",
            boxShadow:
              "0 0 16px rgba(163,230,53,0.95), 0 0 28px rgba(34,197,94,0.65)",
          }}
        />
        <span
          className="font-black uppercase tracking-[0.14em] text-[#ECFCCB] whitespace-nowrap"
          style={{
            fontFamily: "var(--rb-font-label)",
            fontSize: "22cqh",
            lineHeight: 1,
            textShadow: "0 0 14px rgba(163,230,53,0.65)",
          }}
        >
          LIVE
        </span>
      </div>

      {/* Right Glowing Electric-Blue Accent */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[86cqh] w-[0.8cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #7DD3FC 0%, #2563EB 100%)",
          boxShadow: "0 0 20px rgba(56,189,248,0.85)",
        }}
      />
    </div>
  );
});
