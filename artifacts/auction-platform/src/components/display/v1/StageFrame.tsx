import type { ReactNode, CSSProperties } from "react";
import { useStageTheme } from "./StageThemeProvider";
import { WaitingStadiumAtmosphere } from "../waiting-stage-visuals";

/**
 * Full-bleed stage surface inside DisplayStageViewport (16:9 canvas).
 * Applies the active theme via CSS custom properties.
 */
export function StageFrame({
  children,
  isWaiting = false,
}: {
  children: ReactNode;
  isWaiting?: boolean;
}) {
  const { theme } = useStageTheme();
  const styleVars = theme.vars as unknown as CSSProperties;
  const isIplStyle = theme.designSystem === "ipl-style";
  const patternImage = isIplStyle ? theme.vars["--led-pattern-image"] : undefined;
  const heroSurface = isIplStyle ? theme.vars["--led-surface-hero"] : undefined;

  return (
    <div
      data-led-design-system={theme.designSystem}
      data-led-theme={theme.id}
      className="auction-stage bidwar-led-surface absolute inset-0 overflow-hidden"
      style={{
        ...styleVars,
        backgroundColor: "var(--stage-bg)",
        backgroundImage: heroSurface || undefined,
        color: "var(--stage-text)",
      }}
    >
      {isWaiting ? <WaitingStadiumAtmosphere /> : null}
      {patternImage ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: patternImage,
            backgroundRepeat: "repeat",
            backgroundSize: theme.vars["--led-pattern-size"] ?? "240px 240px",
            opacity: theme.vars["--led-pattern-opacity"] ?? "1",
          }}
        />
      ) : null}
      {children}
    </div>
  );
}
