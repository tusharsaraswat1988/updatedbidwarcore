import { SIDE_LED_LAYOUT } from "@/lib/broadcast-canvas/constants";

/** Horizontal broadcast rule below tournament header. */
export function SideDivider({
  top = SIDE_LED_LAYOUT.dividerTop,
  ornament = false,
}: {
  top?: number;
  ornament?: boolean;
}) {
  if (!ornament) {
    return (
      <div
        aria-hidden
        style={{
          position: "absolute",
          left: 60,
          right: 60,
          top,
          height: SIDE_LED_LAYOUT.dividerHeight,
          background:
            "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.18) 50%, transparent 100%)",
        }}
      />
    );
  }

  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top,
        height: 14,
        transform: "translateY(-50%)",
        display: "flex",
        alignItems: "center",
        gap: 14,
      }}
    >
      <div
        style={{
          flex: 1,
          height: 1.5,
          background:
            "linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent, #F5D77F) 55%, rgba(255,255,255,0.35)) 100%)",
        }}
      />
      <div
        style={{
          width: 10,
          height: 10,
          transform: "rotate(45deg)",
          background: "var(--accent, #F5D77F)",
          boxShadow: "0 0 12px var(--accent-glow, rgba(245, 215, 127, 0.5))",
        }}
      />
      <div
        style={{
          flex: 1,
          height: 1.5,
          background:
            "linear-gradient(90deg, color-mix(in srgb, var(--accent, #F5D77F) 55%, rgba(255,255,255,0.35)) 0%, transparent 100%)",
        }}
      />
    </div>
  );
}
