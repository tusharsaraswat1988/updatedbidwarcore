import type { MouseEvent } from "react";
import { BrandLogoImage } from "@/components/brand-logo-image";
import { getBrandLogoAlt, getBrandWordmarkSrc, getPublicBrandLogoSrc } from "@/lib/brand-assets";
import { getBrandSurfacePreset } from "@/lib/brand-usage";
import { usePublicBranding } from "@/lib/initial-data/use-public-branding";
import { resolveSectionId } from "@/lib/public-site-links";

export const BRAND_NAME = "BidWar";
export const LIVE_FAN_PAGES_URL = "https://fan.bidwar.in";
export const DEMO_WA_MESSAGE =
  "Hi, I want to book a live BidWar demo for my sports tournament. Can you help me set up?";

const landingHeaderPreset = getBrandSurfacePreset("landing-header");
const landingFooterPreset = getBrandSurfacePreset("landing-footer");

export function scrollToSection(
  sectionId: string,
  event?: MouseEvent<HTMLAnchorElement>,
  surfaceIndex?: number,
) {
  event?.preventDefault();
  const targetId = resolveSectionId(sectionId);
  const el = document.getElementById(targetId) || document.getElementById(sectionId);
  if (el) {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const yOffset = -80;
    const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset;
    window.scrollTo({ top: y, behavior: reduce ? "auto" : "smooth" });
  }
  if (surfaceIndex !== undefined) {
    window.dispatchEvent(
      new CustomEvent("bidwar:select-surface", { detail: { index: surfaceIndex } }),
    );
  }
}

export function ArenaBrandMark({
  className,
  variant = "header",
  loading = "eager",
}: {
  className?: string;
  variant?: "header" | "footer";
  loading?: "eager" | "lazy";
}) {
  const { logos, iconVersion, brandName } = usePublicBranding();
  const preset = variant === "footer" ? landingFooterPreset : landingHeaderPreset;
  const adminWordmark = getBrandWordmarkSrc(logos, preset.logoOrder);
  const src = adminWordmark || getPublicBrandLogoSrc(preset.logoOrder, iconVersion);

  return (
    <BrandLogoImage
      src={src}
      alt={getBrandLogoAlt(brandName || BRAND_NAME)}
      className={
        className ??
        (variant === "footer"
          ? "h-10 w-auto max-w-[168px] object-contain object-left"
          : "h-8 sm:h-9 w-auto max-w-[128px] sm:max-w-[152px] object-contain object-left")
      }
      width={variant === "footer" ? 168 : 152}
      height={variant === "footer" ? 40 : 36}
      loading={loading}
      fallback={
        <span
          className="font-display text-xl tracking-tight font-extrabold text-[#F6F4EF]"
          role="img"
          aria-label={`${BRAND_NAME} logo`}
        >
          BidWar<span className="text-[#F5B82E]">.in</span>
        </span>
      }
    />
  );
}
