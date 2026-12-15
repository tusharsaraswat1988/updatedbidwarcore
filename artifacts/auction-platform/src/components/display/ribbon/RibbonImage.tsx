import { useEffect, useState, type CSSProperties, type ReactNode } from "react";

/**
 * Production-hardened image component for long-running LED displays.
 * Never renders a broken-image icon: gracefully falls back on missing URL or
 * transient CDN/network error, and resets cleanly whenever `src` changes.
 */
export function RibbonImage({
  src,
  alt,
  className,
  style,
  fallback = null,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallback?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
