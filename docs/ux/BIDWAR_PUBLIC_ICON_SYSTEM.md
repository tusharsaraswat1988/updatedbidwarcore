# BidWar Public Icon System Standard

Centralized source of truth: [`artifacts/auction-platform/src/lib/public-icon-system.ts`](../../artifacts/auction-platform/src/lib/public-icon-system.ts)

## Scope

This standard governs all **public marketing routes** rendered under `.bw-home-light` (homepage `/`, shared public navbar and footer, pricing, contact, blog, academy/how-to-use, BPL hub, and SEO landing pages).

**Protected surfaces excluded from this pass:** Live LED screens, OBS broadcast overlays, operator consoles, team owner bidding app, and live cricket/badminton scorer pads retain their separate high-contrast dark visual contracts.

## Library Strategy

| Layer | Library | Usage |
|---|---|---|
| Primary UI & Product Icons | `lucide-react` | Default standard for all navigation, product, status, media, and action icons. |
| Social Brand Marks | `react-icons/si` (Simple Icons) | Genuine third-party brand marks (`SiInstagram`, `SiFacebook`, `SiYoutube`, `SiX`). |
| Custom Inline SVGs | Prohibited for standard UI | Only permitted for BidWar's own brand wordmark/logo assets. |

## Visual Discipline

- **Stroke weight:** Uniform `1.75` (`PUBLIC_ICON_STROKE_WIDTH`), enforced in CSS via `.bw-home-light .lucide { stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; }`.
- **Size hierarchy:**
  - `xs` (`14px` / `h-3.5 w-3.5`) — inline live status indicator, compact badges, metadata cues.
  - `sm` (`16px` / `h-4 w-4`) — primary/secondary button arrows, checklists, form cues, dropdown chevrons.
  - `md` (`18px` / `h-[18px] w-[18px]`) — product discovery cards, social brand marks, contact channel icons.
  - `lg` (`20px` / `h-5 w-5`) — mobile drawer hamburger trigger, media lightbox controls.
- **Accessibility:** Every decorative icon paired with visible text uses `aria-hidden="true"`. Every icon-only button carries an explicit `aria-label`.
- **Prohibited patterns:** Random emoji (`🏆`, `⚡`), Unicode glyphs standing in for icons (`→`, `✕`, `▲`, `▼`, `◆`, `★`, `+`), mixed filled + thin-outline icons without semantic intent, and decorative filler icons (`Sparkles` on section headings).

## Canonical Mapping

| Concept | Icon | Source | Size |
|---|---|---|---|
| Player Auctions | `Gavel` | `lucide-react` | `md` (18px) |
| Cricket Scoring | `CircleDot` | `lucide-react` | `md` (18px) |
| Badminton Scoring | `Trophy` | `lucide-react` | `md` (18px) |
| Broadcast & OBS | `MonitorPlay` | `lucide-react` | `md` (18px) |
| Live Fan Pages | `Radio` | `lucide-react` | `xs` (14px) |
| Mobile Menu / Close | `Menu` / `X` | `lucide-react` | `lg` (20px) / `sm` (16px) |
| Directional CTAs | `ArrowRight` / `ArrowUpRight` | `lucide-react` | `sm` (16px) |
| Accordion / Dropdown | `Plus` / `ChevronDown` | `lucide-react` | `sm` (16px) |
| Verification & Trust | `Check` / `CheckCircle2` / `ShieldCheck` | `lucide-react` | `sm` (16px) |
| Product Showcase Tabs | `Laptop`, `Smartphone`, `Tv`, `Radio`, `Globe`, `MessageSquare`, `FileSpreadsheet` | `lucide-react` | `sm` (16px) |
| Social Brand Marks | `SiInstagram`, `SiFacebook`, `SiYoutube`, `SiX` | `react-icons/si` | `md` (18px) |
