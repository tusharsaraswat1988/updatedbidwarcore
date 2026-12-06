import { useBranding } from "@/hooks/use-branding";

import { getBrandLogoAlt, getObsBroadcastLogoSrc } from "@/lib/brand-assets";

import { SIDE_LED_LAYOUT } from "@/lib/broadcast-canvas/constants";



function tournamentTitleSize(name: string): number {

  const len = name.trim().length;

  if (len <= 22) return SIDE_LED_LAYOUT.tournamentNameSize;

  if (len <= 36) return 72;

  return 64;

}



function profileTitleSize(name: string): number {
  const len = name.trim().length;
  if (len <= 42) return SIDE_LED_LAYOUT.profileTitleSize;
  if (len <= 56) return 52;
  return 46;
}



type SideBroadcastHeaderVariant = "profile" | "sponsor";



/** Shared top header — BidWar logo + tournament name, canvas-absolute. */

export function SideBroadcastHeader({
  tournamentName,
  variant = "sponsor",
  showLiveDot = false,
  isTrial = false,
}: {
  tournamentName: string;
  variant?: SideBroadcastHeaderVariant;
  showLiveDot?: boolean;
  isTrial?: boolean;
}) {

  const { logos, brandName, iconVersion } = useBranding();

  const logoSrc = getObsBroadcastLogoSrc(logos, iconVersion);

  const logoAlt = getBrandLogoAlt(brandName);



  if (variant === "profile") {

    const titleSize = profileTitleSize(tournamentName);



    return (

      <>

        {isTrial ? (
          <div
            aria-label="Trial auction"
            style={{
              position: "absolute",
              top: SIDE_LED_LAYOUT.profileLiveDotTop,
              left: SIDE_LED_LAYOUT.profileLiveDotRight,
              padding: "6px 14px",
              borderRadius: 6,
              border: "1.5px solid rgba(251, 191, 36, 0.6)",
              backgroundColor: "rgba(251, 191, 36, 0.14)",
              color: "#fcd34d",
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
            }}
          >
            Trial
          </div>
        ) : null}

        {showLiveDot ? (

          <div

            aria-hidden

            style={{

              position: "absolute",

              top: SIDE_LED_LAYOUT.profileLiveDotTop,

              right: SIDE_LED_LAYOUT.profileLiveDotRight,

              width: 20,

              height: 20,

              borderRadius: "50%",

              backgroundColor: "var(--accent)",

              boxShadow: "0 0 16px rgba(212, 175, 55, 0.55)",

            }}

          />

        ) : null}

        {logoSrc ? (

          <img

            src={logoSrc}

            alt={logoAlt}

            className="broadcast-logo-premium"

            loading="eager"

            decoding="async"

            style={{

              position: "absolute",

              left: "50%",

              top: SIDE_LED_LAYOUT.profileLogoTop,

              transform: "translateX(-50%)",

              maxHeight: SIDE_LED_LAYOUT.profileLogoMaxHeight,

              maxWidth: SIDE_LED_LAYOUT.profileLogoMaxWidth,

              width: "auto",

              height: "auto",

              objectFit: "contain",

            }}

          />

        ) : null}

        <h1
          className="broadcast-tournament-name"
          style={{
            position: "absolute",
            left: "50%",
            top: logoSrc
              ? SIDE_LED_LAYOUT.profileTitleTopWithLogo
              : SIDE_LED_LAYOUT.profileTitleTopNoLogo,
            transform: "translateX(-50%)",
            width: SIDE_LED_LAYOUT.profileTitleMaxWidth,
            margin: 0,
            padding: "0 24px",
            textAlign: "center",
            fontFamily: '"Barlow Condensed", "Bebas Neue", sans-serif',
            fontSize: titleSize,
            fontWeight: 800,
            lineHeight: 1.0,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            color: "rgba(255, 255, 255, 0.96)",
            textShadow: "0 2px 18px rgba(0, 0, 0, 0.85)",
            overflow: "hidden",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
          }}
        >
          {tournamentName}
        </h1>

      </>

    );

  }



  const titleSize = tournamentTitleSize(tournamentName);



  return (

    <>

      {isTrial ? (
        <div
          aria-label="Trial auction"
          style={{
            position: "absolute",
            top: 52,
            right: 60,
            padding: "6px 14px",
            borderRadius: 6,
            border: "1.5px solid rgba(251, 191, 36, 0.6)",
            backgroundColor: "rgba(251, 191, 36, 0.14)",
            color: "#fcd34d",
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            zIndex: 2,
          }}
        >
          Trial
        </div>
      ) : null}

      {logoSrc ? (

        <img

          src={logoSrc}

          alt={logoAlt}

          className="broadcast-logo-premium"

          loading="eager"

          decoding="async"

          style={{

            position: "absolute",

            left: "50%",

            top: SIDE_LED_LAYOUT.headerLogoTop,

            transform: "translateX(-50%)",

            maxHeight: SIDE_LED_LAYOUT.headerLogoMaxHeight,

            maxWidth: SIDE_LED_LAYOUT.headerLogoMaxWidth,

            width: "auto",

            height: "auto",

            objectFit: "contain",

          }}

        />

      ) : null}

      <h1
        className="broadcast-tournament-name"
        style={{
          position: "absolute",
          left: "50%",
          top: logoSrc
            ? SIDE_LED_LAYOUT.tournamentNameTop
            : SIDE_LED_LAYOUT.tournamentNameNoLogoTop,
          transform: "translateX(-50%)",
          width: SIDE_LED_LAYOUT.tournamentNameMaxWidth,
          margin: 0,
          textAlign: "center",
          fontFamily: '"Barlow Condensed", "Bebas Neue", sans-serif',
          fontSize: titleSize,
          fontWeight: 800,
          lineHeight: 1.0,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.96)",
          textShadow: "0 2px 18px rgba(0, 0, 0, 0.85)",
          overflow: "hidden",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
        }}
      >
        {tournamentName}
      </h1>

    </>

  );

}

