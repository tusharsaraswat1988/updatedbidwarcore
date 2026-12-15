import { memo } from "react";
import { cldUrl } from "@/lib/cloudinary";
import { fitSingleLineCqH } from "../ribbon-fit";
import { RibbonFitText } from "../RibbonFitText";
import { RibbonImage } from "../RibbonImage";

/**
 * STATE 1 — TOURNAMENT BRANDING (V2)
 * Strictly ONE horizontal line, ZERO truncation, ZERO borders/boxes around logos or text.
 * Full-height tournament crest + full adaptive gold-illuminated tournament name
 * spanning the entire 13:1 ribbon + glowing LIVE beacon.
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
  const fontSize = fitSingleLineCqH(displayName, logoUrl ? 70 : 74, {
    maxCqH: 74,
    minCqH: 12,
    charWidthEm: 0.7,
  });

  return (
    <div className="relative flex h-full w-full flex-nowrap items-center justify-between gap-[1.8cqw] overflow-hidden">
      {/* Continuous scrolling ghost wordmark for stadium depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center opacity-[0.07] overflow-hidden"
      >
        <div className="bw-ribbon-bg-marquee items-center whitespace-nowrap">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="mx-[3.5cqw] font-black uppercase tracking-[0.08em] text-white"
              style={{ fontSize: "96cqh", lineHeight: 1 }}
            >
              {displayName}
            </span>
          ))}
        </div>
      </div>

      {/* Left Glowing Chevron Accent (borderless) */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[82cqh] w-[0.95cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #FFE28A 0%, #F5C542 55%, #F97316 100%)",
          boxShadow: "0 0 18px rgba(245,197,66,0.75)",
        }}
      />

      {/* Full-Height Borderless Crest + Complete Single-Line Tournament Name */}
      <div className="bw-ribbon-enter-ltr relative z-10 flex flex-1 min-w-0 flex-nowrap items-center justify-center gap-[1.5cqw] overflow-hidden">
        <RibbonImage
          src={logoUrl ? cldUrl(logoUrl, "teamLogo") : null}
          alt={displayName}
          adaptiveLogoPlate
          className="h-[88cqh] w-auto max-w-[12cqw] shrink-0 object-contain"
          style={{
            filter: "drop-shadow(0 0 14px rgba(245,197,66,0.5)) drop-shadow(0 2px 6px rgba(0,0,0,0.65))",
          }}
          fallback={
            <div
              className="bw-ribbon-chamfer flex h-[84cqh] w-[8.5cqw] shrink-0 items-center justify-center font-black uppercase tracking-wider"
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
          className="bw-ribbon-text-gold font-black uppercase tracking-[0.025em]"
        />
      </div>

      {/* Right Single-Line LIVE Beacon (borderless glowing pill) */}
      <div
        className="relative z-10 flex shrink-0 flex-nowrap items-center gap-[0.5cqw] whitespace-nowrap"
        style={{ paddingRight: "0.4cqw" }}
      >
        <span
          className="bw-ribbon-beacon inline-block h-[18cqh] w-[18cqh] rounded-full shrink-0"
          style={{
            backgroundColor: "#A3E635",
            boxShadow: "0 0 14px rgba(163,230,53,0.95)",
          }}
        />
        <span
          className="font-black uppercase tracking-[0.14em] text-[#ECFCCB] whitespace-nowrap"
          style={{
            fontFamily: "var(--rb-font-label)",
            fontSize: "20cqh",
            lineHeight: 1,
            textShadow: "0 0 12px rgba(163,230,53,0.55)",
          }}
        >
          LIVE
        </span>
      </div>

      {/* Right Glowing Slash Accent */}
      <div
        aria-hidden="true"
        className="bw-ribbon-chamfer relative z-10 h-[82cqh] w-[0.8cqw] shrink-0"
        style={{
          background: "linear-gradient(180deg, #38BDF8 0%, #2563EB 100%)",
          boxShadow: "0 0 18px rgba(56,189,248,0.8)",
        }}
      />
    </div>
  );
});
