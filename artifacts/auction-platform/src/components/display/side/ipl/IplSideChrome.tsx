import { memo, type CSSProperties, type ReactNode } from "react";
import type { LedView } from "@/lib/led-view/types";
import { cldUrl } from "@/lib/cloudinary";
import { formatLedDateDDMMYYYY } from "@/lib/led-view/format-led-date";
import { TrialLicenseBadge } from "@/components/trial-license-badge";
import { useStageTheme } from "../../v1/StageThemeProvider";
import { LedTopBrandMark } from "../../v1/led-top-brand-mark";
import { IplOrangeWave } from "../../ipl/IplOrangeWave";
import { DisplayCanvas } from "../../broadcast-canvas";
import { SideStageFrame } from "../SideStageFrame";
import { SideBreakBadge, sidePanelShowsStatusBadge } from "../SideBreakBadge";

/** Computes LED-readable non-truncating tournament title size up to 2 lines. */
export function getIplTournamentHeaderSize(name: string): number {
  const len = name.trim().length;
  if (len > 48) return 56;
  if (len > 36) return 62;
  if (len > 24) return 70;
  return 78;
}

/**
 * Shared top banner for IPL Style 1080×1920 Side LED surfaces (Player & Sponsor).
 * Syncs crest scale, bold 2-line tournament typography, orange ribbon, and electric-blue hairline
 * cleanly without header badge clutter.
 */
export const IplSideTopBanner = memo(function IplSideTopBanner({ view }: { view: LedView }) {
  const { tournament } = view;
  const metaLine = [tournament.venue, formatLedDateDDMMYYYY(tournament.date)]
    .filter(Boolean)
    .join(" • ");
  const titleFontSize = getIplTournamentHeaderSize(tournament.name);

  return (
    <header
      className="relative z-10 flex min-h-[198px] shrink-0 items-center gap-6 px-[44px] py-[22px] border-b-[3px] border-[#60A5FA]/65 shadow-[0_8px_28px_rgba(2,1,16,0.65)] overflow-hidden"
      style={{
        background:
          "linear-gradient(90deg, rgba(16, 28, 86, 0.96) 0%, rgba(8, 13, 44, 0.98) 50%, rgba(16, 28, 86, 0.96) 100%)",
      }}
    >
      <IplOrangeWave
        variant="header-ribbon"
        className="absolute left-0 bottom-0 h-[16px] w-[620px] opacity-95 z-0"
      />

      {tournament.logoUrl ? (
        <img
          src={cldUrl(tournament.logoUrl, "teamLogo")}
          alt={tournament.name}
          className="relative z-10 h-[112px] w-[112px] shrink-0 rounded-xl object-contain bg-white p-1.5 border-2 border-slate-200/80 shadow-lg"
        />
      ) : (
        <div className="relative z-10 h-[112px] w-[112px] shrink-0 rounded-xl bg-white text-[#060B24] font-['Barlow_Condensed'] font-black text-[38px] flex items-center justify-center border-2 border-slate-200/80 shadow-lg">
          {tournament.name.slice(0, 3).toUpperCase()}
        </div>
      )}

      <div className="relative z-10 flex flex-1 min-w-0 flex-col justify-center gap-2">
        <div
          role="heading"
          aria-level={2}
          className="font-['Barlow_Condensed'] font-black uppercase tracking-[0.02em] !text-[#FFFFFF] leading-[0.98] line-clamp-2"
          style={{
            fontSize: titleFontSize,
            color: "#FFFFFF",
            textShadow: "0 3px 12px rgba(2, 1, 16, 0.85)",
          }}
        >
          {tournament.name}
        </div>

        {(metaLine || tournament.isTrial) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {metaLine ? (
              <div className="font-['Space_Grotesk'] text-[30px] font-extrabold text-slate-100 tracking-[0.02em] truncate">
                {metaLine}
              </div>
            ) : (
              <span />
            )}
            {tournament.isTrial && (
              <div className="shrink-0">
                <TrialLicenseBadge />
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
});

/**
 * Shared centered BidWar brand footer (or break status bar) for IPL Style Side LED surfaces.
 */
export const IplSideBottomFooter = memo(function IplSideBottomFooter({ view }: { view: LedView }) {
  if (sidePanelShowsStatusBadge(view)) {
    return (
      <footer className="relative z-10 shrink-0 border-t-[3px] border-[#60A5FA]/55 bg-[#060B24]/96 px-[44px] py-5">
        <SideBreakBadge view={view} layout="flex" />
      </footer>
    );
  }

  return (
    <footer
      className="relative z-10 flex h-[116px] shrink-0 items-center justify-center gap-8 px-[44px] border-t-[3px] border-[#60A5FA]/55 overflow-hidden"
      style={{
        background:
          "linear-gradient(90deg, rgba(11, 20, 66, 0.98) 0%, rgba(6, 11, 36, 0.99) 50%, rgba(11, 20, 66, 0.98) 100%)",
      }}
    >
      <IplOrangeWave
        variant="header-ribbon"
        className="absolute right-0 top-0 h-[12px] w-[420px] opacity-80 z-0"
      />
      <span
        aria-hidden="true"
        className="relative z-10 h-[2px] flex-1 max-w-[260px]"
        style={{
          background:
            "linear-gradient(90deg, transparent 0%, rgba(96, 165, 250, 0.55) 70%, rgba(249, 115, 22, 0.85) 100%)",
        }}
      />
      <div className="relative z-10 scale-[1.45] origin-center shrink-0">
        <LedTopBrandMark />
      </div>
      <span
        aria-hidden="true"
        className="relative z-10 h-[2px] flex-1 max-w-[260px]"
        style={{
          background:
            "linear-gradient(90deg, rgba(249, 115, 22, 0.85) 0%, rgba(96, 165, 250, 0.55) 30%, transparent 100%)",
        }}
      />
    </footer>
  );
});

/**
 * Shared 1080×1920 IPL Style vertical surface shell with Stadium Floodlights,
 * Broadcast Texture C, ambient sweep, unified top banner, and centered BidWar footer.
 */
export function IplSideSurfaceShell({
  view,
  frameVariant,
  children,
}: {
  view: LedView;
  frameVariant: "viewport" | "canvas";
  children: ReactNode;
}) {
  const { theme } = useStageTheme();
  const styleVars = theme.vars as unknown as CSSProperties;
  const patternImage = theme.vars["--led-pattern-image"];

  return (
    <DisplayCanvas>
      <SideStageFrame variant={frameVariant}>
        <div
          className="relative flex h-full w-full flex-col overflow-hidden"
          style={{
            ...styleVars,
            backgroundColor: "#060B24",
            backgroundImage:
              "radial-gradient(ellipse 95% 70% at 50% 24%, #13256B 0%, #0B1442 52%, #060B24 100%)",
            color: "#F8FAFC",
          }}
        >
          {/* Stadium Floodlights matching Main Live LED */}
          <div
            aria-hidden="true"
            className="ipl-stadium-floodlights pointer-events-none absolute inset-0"
            style={{
              background: [
                "radial-gradient(ellipse 56% 36% at 14% 0%, rgba(56, 189, 248, 0.24) 0%, rgba(37, 99, 235, 0.08) 45%, transparent 72%)",
                "radial-gradient(ellipse 56% 36% at 86% 0%, rgba(59, 130, 246, 0.26) 0%, rgba(37, 99, 235, 0.08) 45%, transparent 72%)",
                "radial-gradient(ellipse 68% 28% at 50% 100%, rgba(249, 115, 22, 0.14) 0%, transparent 68%)",
              ].join(", "),
            }}
          />

          {/* Broadcast Texture C + Ambient Sweep */}
          {patternImage ? (
            <>
              <div
                aria-hidden="true"
                className="ipl-signature-texture"
                style={{
                  backgroundImage: patternImage,
                  backgroundRepeat: "repeat",
                  backgroundSize: theme.vars["--led-pattern-size"] ?? "240px 240px",
                  opacity: theme.vars["--led-pattern-opacity"] ?? "1",
                }}
              />
              <div aria-hidden="true" className="ipl-signature-sweep" />
            </>
          ) : null}

          <IplSideTopBanner view={view} />
          {children}
          <IplSideBottomFooter view={view} />
        </div>
      </SideStageFrame>
    </DisplayCanvas>
  );
}
