import { useMemo, useState, useCallback } from "react";
import { useBranding } from "@/hooks/use-branding";
import { getBrandLogoAlt, isBrandLogoPlaceholderSrc } from "@/lib/brand-assets";

const BIDWAR_HOME_URL = "https://bidwar.in/";
const FALLBACK_LOGO_SRC = "/assets/branding/bidwar-clean-logo-v2.png";

type RegistrationPlatformBarProps = {
  registrationState?: "open" | "closed";
};

/**
 * Dedicated top platform header for public player registration.
 * Ensures BidWar maintains an authoritative, prominent platform identity
 * completely independent from tournament branding and logos.
 */
export function RegistrationPlatformBar({ registrationState }: RegistrationPlatformBarProps = {}) {
  const { brandName, logos } = useBranding();

  const initialLogoSrc = useMemo(() => {
    const candidates = [logos.main, logos.mainReverse, logos.mini];
    for (const c of candidates) {
      if (c && !isBrandLogoPlaceholderSrc(c)) return c;
    }
    return FALLBACK_LOGO_SRC;
  }, [logos]);

  const [currentLogoSrc, setCurrentLogoSrc] = useState(initialLogoSrc);

  const handleError = useCallback(() => {
    setCurrentLogoSrc(FALLBACK_LOGO_SRC);
  }, []);

  const logoAlt = getBrandLogoAlt(brandName) || "BidWar";

  return (
    <header className="reg-platform-bar" role="banner">
      <div className="reg-platform-bar-inner">
        <div className="reg-platform-brand">
          <a
            href={BIDWAR_HOME_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${brandName || "BidWar"} — opens official homepage in a new tab`}
            title={`${brandName || "BidWar"} — Official Platform`}
            className="reg-platform-logo-link"
          >
            <img
              src={currentLogoSrc}
              alt={logoAlt}
              onError={handleError}
              className="reg-platform-logo"
              loading="eager"
              decoding="async"
            />
          </a>
          <span className="reg-platform-divider" aria-hidden="true" />
          <span className="reg-platform-portal-label">Player Registration Portal</span>
        </div>

        <div className="reg-platform-actions">
          {registrationState === "open" ? (
            <span className="reg-platform-status reg-platform-status--open">
              Registration Open
            </span>
          ) : registrationState === "closed" ? (
            <span className="reg-platform-status reg-platform-status--closed">
              Registration Closed
            </span>
          ) : null}
        </div>
      </div>
    </header>
  );
}
