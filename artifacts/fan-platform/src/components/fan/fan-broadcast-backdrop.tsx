import { memo, type CSSProperties } from "react";

const BASE = import.meta.env.BASE_URL || "/";
const ASSET_PREFIX = BASE.endsWith("/") ? BASE : `${BASE}/`;

/**
 * Global animated stadium broadcast backdrop for all Fan Platform screens.
 * Mirrors the LED Display's 3-layer GPU architecture (horizon + floodlight cones,
 * seamless 240x240 geometric tile drift, and diagonal light sweep) with dedicated
 * Light Mode (architectural cool-blue emboss) and Dark Mode (LED royal-blue) palettes.
 */
export const FanBroadcastBackdrop = memo(function FanBroadcastBackdrop() {
  const styleVars = {
    "--fan-bg-pattern-light": `url("${ASSET_PREFIX}assets/broadcast/bidwar-broadcast-texture-light.svg")`,
    "--fan-bg-pattern-dark": `url("${ASSET_PREFIX}assets/broadcast/bidwar-broadcast-texture-dark.svg")`,
  } as CSSProperties;

  return (
    <div
      aria-hidden="true"
      className="fan-backdrop-canvas pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      style={styleVars}
    >
      <div className="fan-backdrop-floodlights pointer-events-none absolute inset-0" />
      <div className="fan-backdrop-texture pointer-events-none" />
      <div className="fan-backdrop-sweep pointer-events-none" />
    </div>
  );
});

export default FanBroadcastBackdrop;
