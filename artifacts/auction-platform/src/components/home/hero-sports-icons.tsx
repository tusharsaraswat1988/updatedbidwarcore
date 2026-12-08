import type { SVGProps } from "react";

/**
 * Supplementary sports-specific vector icons (1.75px uniform stroke)
 * used in the public hero product discovery cards where Lucide lacks
 * dedicated Cricket / Badminton equipment silhouettes.
 */

export function CricketSportIcon({ className = "h-5 w-5", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {/* Angled cricket bat */}
      <path d="M16.5 3.5l4 4-8.8 8.8a2.2 2.2 0 0 1-3.1 0l-.9-.9a2.2 2.2 0 0 1 0-3.1L16.5 3.5z" />
      <path d="M8.7 15.3L4.5 19.5" />
      <path d="M3.5 18.5l2 2" />
      {/* Cricket ball with seam */}
      <circle cx="17.5" cy="17.5" r="3" />
      <path d="M15.7 15.7c1 .8 2.6 1 3.6 0" />
    </svg>
  );
}

export function BadmintonSportIcon({ className = "h-5 w-5", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {/* Shuttlecock cork base */}
      <path d="M5.5 15.5a3 3 0 0 0 4 4l1.5-1.5-4-4-1.5 1.5z" />
      {/* Shuttlecock feathers */}
      <path d="M7 14L14 4l6 6-10 7" />
      <path d="M10.5 16.5L18 9" />
      <path d="M8.5 14.5L15 6" />
      <path d="M14 4l1.5 4.5L20 10" />
    </svg>
  );
}
