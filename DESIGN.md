---
version: alpha
name: shipLua
description: 'Dark-first Roblox studio operations UI. Near-black zinc neutrals (#09090b canvas), cobalt brand (#2f5bff) reserved for the primary AI action and marketing CTAs, soft accent blue (#93a4f4) for focus rings, links and chart series. Geist Variable everywhere; Geist Mono for code and IDs. Tight radii (4–10px), hairline borders, sparse motion. shadcn/Radix primitives first — no vibe-coded purple glow stacks or pill badge rows.'

colors:
  brand: '#2f5bff'
  brand-hover: '#4a70ff'
  accent: '#93a4f4'
  on-brand: '#ffffff'
  canvas: '#09090b'
  frame: '#050506'
  bg-subtle: '#0d0d10'
  surface: '#111114'
  surface-2: '#18181b'
  surface-3: '#1f1f23'
  tip: '#252a3a'
  tip-fg: '#f2f4fa'
  line: '#222226'
  line-strong: '#2e2e33'
  fg: '#f4f4f5'
  fg-2: '#c8c8d0'
  fg-3: '#a3a3ad'
  fg-4: '#8b8b96'
  ok: '#4cb782'
  warn: '#eb9f86'
  danger: '#e5625e'
  sev-critical: '#e5625e'
  sev-high: '#dc8a5a'
  sev-medium: '#e8b4a0'
  sev-low: '#8394bd'
  sev-info: '#71717a'
  chart-1: '#93a4f4'
  chart-2: '#5b6cc4'
  chart-3: '#c8d0fa'
  chart-4: '#3e4a8a'
  chart-5: '#8b8b95'
  chart-muted: '#5c5c66'
  chart-grid: '#1c1c20'
  chart-dash: '#3a3a42'
  light-canvas: '#ffffff'
  light-frame: '#eef2ff'
  light-fg: '#0b1437'
  light-accent: '#2f5bff'

typography:
  display:
    fontFamily: Geist Variable
    fontSize: clamp(2.25rem, 4.5vw, 3.5rem)
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: '-0.042em'
  hero:
    fontFamily: Geist Variable
    fontSize: clamp(2.25rem, 4.8vw, 3.5rem)
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: '-0.045em'
  h2:
    fontFamily: Geist Variable
    fontSize: clamp(1.75rem, 3.2vw, 2.5rem)
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: '-0.032em'
  h3:
    fontFamily: Geist Variable
    fontSize: 1.0625rem
    fontWeight: 560
    lineHeight: 1.4
    letterSpacing: '-0.012em'
  lead:
    fontFamily: Geist Variable
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.65
  body:
    fontFamily: Geist Variable
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.6
  eyebrow:
    fontFamily: Geist Variable
    fontSize: 0.8125rem
    fontWeight: 500
    lineHeight: 1.25rem
  caption:
    fontFamily: Geist Variable
    fontSize: 0.6875rem
    fontWeight: 500
    lineHeight: 1rem
  button:
    fontFamily: Geist Variable
    fontSize: 14px
    fontWeight: 500
    letterSpacing: '-0.005em'
  mono:
    fontFamily: Geist Mono Variable
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5

rounded:
  sm: 4px
  md: 6px
  lg: 8px
  xl: 10px
  site-bezel: 1.5rem

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  section: 96px

components:
  button-primary:
    backgroundColor: '{colors.fg}'
    textColor: '{colors.canvas}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    height: 32px
  button-brand:
    backgroundColor: '{colors.brand}'
    textColor: '{colors.on-brand}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    height: 32px
  button-secondary:
    backgroundColor: '{colors.surface-2}'
    textColor: '{colors.fg}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    height: 32px
  button-outline:
    backgroundColor: transparent
    textColor: '{colors.fg}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    height: 32px
  button-ghost:
    backgroundColor: transparent
    textColor: '{colors.fg-2}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    height: 32px
  button-danger:
    backgroundColor: 'color-mix(in srgb, {colors.danger} 10%, transparent)'
    textColor: '{colors.danger}'
    typography: '{typography.button}'
    rounded: '{rounded.md}'
    height: 32px
  input:
    backgroundColor: '{colors.bg-subtle}'
    textColor: '{colors.fg}'
    typography: '{typography.body}'
    rounded: '{rounded.md}'
    height: 36px
  badge:
    backgroundColor: '{colors.surface-2}'
    textColor: '{colors.fg-2}'
    typography: '{typography.caption}'
    rounded: '{rounded.md}'
  panel:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.fg}'
    rounded: '{rounded.xl}'
  site-glass:
    backgroundColor: '{colors.surface}'
    textColor: '{colors.fg}'
    rounded: '{rounded.site-bezel}'
---

# shipLua DESIGN.md

Source of truth for tokens: `apps/web/app/globals.css` (Tailwind 4 `@theme`). Do **not** invent a new palette. Extend only by mapping to existing CSS variables. This file is the one design-system source (tokens, scales, components, states, variants). `docs/DESIGN_SYSTEM.md` only adds the analytics page grammar and points back here. The style is Vercel-like: hairlines over shadows, a tight 4px grid, label/value rows, quiet section headers. Everything below describes what exists in code; if you need something new, add it to `globals.css` first and then document it. Historical marketing direction notes live in `design/DESIGN.md`.

## 1. Visual Theme & Atmosphere

shipLua is a **dark-first operations workspace** for Roblox studios: Intelligence, Guardian, Economy, Agent. The default canvas is near-black zinc (`{colors.canvas}` / `--color-bg` `#09090b`) with a slightly cooler frame (`{colors.frame}` `#050506`) around the inset app panel — Linear-inspired chrome, not a purple SaaS shell.

**Mood:** calm, technical, product-led. Colour is semantic. Cobalt brand (`{colors.brand}` `#2f5bff`) marks the single primary AI action and marketing CTAs. Soft accent blue (`{colors.accent}` `#93a4f4`) is for focus, links and the first chart series — never decoration. Green / coral / red mean real states only.

**Density:** App surfaces are compact (8–32px control heights, tight gaps). Marketing is airier (section spacing ~96px) but still uses the same tokens. The app has no grain or waves: panels and frame are flat. The homepage keeps a subtle grain (`site-grain`) and waves, and the soft blue aura (`app-aura`, `site-aurora`) add atmosphere without a second brand colour.

**Key characteristics:**

- Dark zinc neutrals; one cobalt brand; one soft accent blue
- Geist Variable + Geist Mono only
- Radii 4 / 6 / 8 / 10px (marketing bezels may use ~1.5rem)
- Hairline borders (`hairline` / `--color-line`) over heavy shadows
- shadcn-style + Radix primitives in `apps/web/components/ui`
- Sparse badges; no pill clusters; no multi-layer purple glow

## 2. Color Palette & Roles

All values below are the **default / marketing dark** tokens from `@theme` in `globals.css`. The signed-in app may set `html[data-theme='dark'|'light']` and retune the same roles — prefer token names (`bg-surface`, `text-fg-2`, `border-line`) over hard-coded hex in components.

### Brand & accent

| Token                        | Hex                         | Role                                                                               |
| ---------------------------- | --------------------------- | ---------------------------------------------------------------------------------- |
| `{colors.brand}` / `brand`   | `#2f5bff`                   | Primary AI / marketing CTA (at most one brand button per view)                     |
| `{colors.brand-hover}`       | `#4a70ff`                   | Brand hover                                                                        |
| `{colors.accent}` / `accent` | `#93a4f4`                   | Focus rings, links, chart-1; not decoration                                        |
| `{colors.on-brand}`          | `#ffffff`                   | Text on brand fills                                                                |
| `{colors.selected-ring}`     | `#e4e4ec` (light `#0b1437`) | Selected ring on avatars and tiles; match `ring-offset-*` to the surface behind it |

### Surfaces

| Token                              | Hex                   | Role                                     |
| ---------------------------------- | --------------------- | ---------------------------------------- |
| `{colors.frame}`                   | `#050506`             | Outer app frame behind the inset panel   |
| `{colors.canvas}` / `bg`           | `#09090b`             | Page background                          |
| `{colors.bg-subtle}`               | `#0d0d10`             | Inputs, recessed wells                   |
| `{colors.surface}`                 | `#111114`             | Cards / panels (`bg-surface hairline`)   |
| `{colors.surface-2}`               | `#18181b`             | Secondary fills, hover                   |
| `{colors.surface-3}`               | `#1f1f23`             | Lifted / pressed                         |
| `{colors.line}`                    | `#222226`             | Default hairline                         |
| `{colors.line-strong}`             | `#2e2e33`             | Strong borders, scroll thumbs            |
| `{colors.tip}` / `{colors.tip-fg}` | `#252a3a` / `#f2f4fa` | Tooltips (stay dark even on light theme) |

### Text

| Token           | Hex (default) | Role                   |
| --------------- | ------------- | ---------------------- |
| `{colors.fg}`   | `#f4f4f5`     | Primary text           |
| `{colors.fg-2}` | `#c8c8d0`     | Secondary / lead       |
| `{colors.fg-3}` | `#a3a3ad`     | Eyebrows, placeholders |
| `{colors.fg-4}` | `#8b8b96`     | Disabled / footnotes   |

### Semantic & severity

Use only for real status. Never as brand chrome.

- `{colors.ok}` `#4cb782` · `{colors.warn}` `#eb9f86` (soft coral, not yellow/gold; light theme `#9a5806`, amber-brown, per #156) · `{colors.danger}` `#e5625e`
- Severity ladder: `sev-critical` → `sev-info` (muted; finding level ≠ brand)
- `sev-medium` is a pale peach in dark (`#e8b4a0`) and a plum (`#8f3f6b`) in light, kept apart from `warn`, `sev-high` (saturated orange) and `danger` (red). Warn and sev-medium clear WCAG AA (4.5:1) on `bg`, `surface`, `surface-2` and `surface-3` in both themes. Do not reintroduce mustard or gold for status.

### Status colours

`--color-status-*` alias the palette, so each theme's override carries through. Use them for progress, deadlines and callouts; never hard-code hex.

| Token                    | Aliases    | Use                      |
| ------------------------ | ---------- | ------------------------ |
| `--color-status-done`    | `ok`       | Finished, healthy        |
| `--color-status-active`  | `accent`   | In progress              |
| `--color-status-blocked` | `sev-high` | Waiting on something     |
| `--color-status-overdue` | `danger`   | Past due, failed         |
| `--color-status-warn`    | `warn`     | Needs a look (no yellow) |

`warn` is `#eb9f86` in dark and `#9a5806` in light. Always pair the colour with a word or icon.

### Charts

Fixed series: `chart-1`…`chart-5`, then `chart-muted` / `chart-grid` / `chart-dash`. Step accent by lightness so series stay apart in greyscale.

### Light theme (app only)

`html[data-theme='light']` remaps the same roles to paper white + navy ink + cobalt actions (`{colors.light-canvas}`, `{colors.light-fg}`, `{colors.light-accent}`). Marketing keeps the dark tokens (no `data-theme`).

## 3. Typography Rules

| Family              | CSS                              | Use                                     |
| ------------------- | -------------------------------- | --------------------------------------- |
| Geist Variable      | `--font-sans` / `--font-display` | All UI and marketing type               |
| Geist Mono Variable | `--font-mono`                    | Code, IDs, timestamps, technical fields |

Utility classes: `t-display`, `t-h2`, `t-h3`, `t-lead`, `t-eyebrow`, marketing `t-hero` / `t-hero-2`. Body default: **15px / 1.6** on `body`.

| Class / token                        | Size           | Weight | Tracking | Use                               |
| ------------------------------------ | -------------- | ------ | -------- | --------------------------------- |
| `t-display` / `{typography.display}` | clamp ~36–56px | 600    | -0.042em | App page titles                   |
| `t-hero` / `{typography.hero}`       | clamp ~36–56px | 700    | -0.045em | Marketing hero                    |
| `t-h2` / `{typography.h2}`           | clamp ~28–40px | 600    | -0.032em | Section titles                    |
| `t-h3` / `{typography.h3}`           | 17px           | 560    | -0.012em | Card / subsection                 |
| `t-lead` / `{typography.lead}`       | 16px           | 400    | —        | Supporting sentence (`text-fg-2`) |
| body / `{typography.body}`           | 15px           | 400    | —        | Default                           |
| `t-eyebrow`                          | 13px           | 500    | —        | Taxonomy labels (`text-fg-3`)     |
| `text-2xs` / `{typography.caption}`  | 11px           | 500    | —        | Badges, meta                      |
| buttons                              | 12–14px        | 500    | -0.005em | Control labels                    |

In-app text also uses Tailwind sizes: `text-sm` (14px) for rows and body copy in cards, `text-xs` (12px) for hints, descriptions and secondary values (`text-fg-3`), `text-2xs` (11px) for badges and meta. Card titles are `text-sm font-medium`. The `t-*` classes are for page and marketing headings; do not use them inside cards.

**Rules:** Headings balance; paragraphs use pretty wrapping. Mono only for code/ids. Do not introduce Inter, Roboto, or a second display face.

## 4. Component Stylings

Prefer primitives in `apps/web/components/ui` (shadcn patterns on Radix via `radix-ui`). Compose; do not restyle with one-off hex.

### Buttons (`buttonVariants`)

| Variant     | Look                                                     |
| ----------- | -------------------------------------------------------- |
| `primary`   | Dark: `bg-fg text-bg`. Light theme: remaps to brand blue |
| `brand`     | Cobalt fill — **one per view**, AI / primary ship action |
| `secondary` | `bg-surface-2` + hairline (default)                      |
| `outline`   | Strong line inset; hover `surface-2`                     |
| `ghost`     | Quiet `fg-2`; hover surface                              |
| `danger`    | Danger tint wash                                         |
| `link`      | Underline on hover                                       |

Sizes: `sm` h-7 · `md` h-8 · `lg` h-10 · `icon` 32×32 (with `touch-hit`). Radius `{rounded.md}`. Marketing primary may use `.site-liquid` (glossy cobalt) on CTAs only.

**Pending buttons:** a `loading` prop on `Button` is added by #175 (open at the time of writing). Until it merges, show `<Loader2 className="animate-spin" aria-hidden />` before the label and set `disabled`; keep the label, do not swap it for "Saving…". **Spacing:** a button row is `flex items-center gap-3`, with `pt-1` after a form's last field group (fields use `space-y-4`); the inline "Saved" note is `text-xs text-ok` with `role="status"`.

### Label / value rows

`LabelValueList` + `LabelValue` (`components/ui/label-value.tsx`): a `<dl>` with `space-y-3 text-sm`. Each row is `dt` in `fg-3` and `dd` in `fg`; stacked on phones, a 160px label column with baseline alignment from `sm`. A short status (Verified) goes in `note` (`text-xs fg-3`), not in the value. Use it for read-only facts in a card; use `Field` for anything editable.

### Section headers and cards

`Panel` (`components/ui/misc.tsx`) is the card: `rounded-lg bg-surface hairline shadow-panel`, a header row (`min-h-11 px-4 py-2.5`, bottom hairline) with a `text-sm font-medium` title, an optional one-line `text-xs text-fg-3` description and right-aligned `actions`, then a `p-4` body. Keep the description to one line; put longer explanations in the body as `text-xs text-fg-3`. Cards on a page stack with `space-y-6`. Give a card an anchor with `id` and `scroll-mt-16`. No nested cards.

### Tabs

`SegmentedTabs` (`components/ui/segmented-tabs.tsx`): the pill row for sections inside a page (Settings, Agents). The page owns the value, usually in the URL (`?tab=`), and renders the matching panel. Tabs scroll sideways on narrow screens with a fade at the edge; an optional `count` and `icon` per tab.

### Empty, loading and error states

All from `@/components/states`; a data view renders exactly one of them or its content.

- **Skeleton vs spinner:** if the shape is known (cards, rows, charts), use `Skeleton` inside a `LoadingRegion` so the layout does not move. Use `LoadingState` (spinner) only for a full-page or unknown-shape load. Use the button spinner for an action in flight, never a page spinner.
- `EmptyState` (`page`: no box, an icon, one sentence, one secondary button; `inline`: compact line in a chart or list). `InlineEmpty` is the same inline form.
- `UnavailableState` is neutral (the source cannot answer). `ErrorState` shows a plain message with retry and a reference; `PermissionDeniedState` names the action.
- `DemoDataBadge` marks mock data. Every state has a text label; colour is never the only signal.

### Dialogs

Every modal goes through `DialogShell` (`components/ui/dialog.tsx`): centred card `rounded-xl bg-surface p-5 shadow-pop hairline`, sizes `sm` / `md` / `lg` (max-w-md / xl / 2xl), `bg-black/60` overlay, no blur. `role="alertdialog"` for confirmations; `layer={60}` when it opens over another dialog. Put buttons in `DialogFooter`. Use `useConfirm` / `useAlert` for quick questions. Sheets and palettes with their own layout use `DialogOverlay`. Focus returns to the trigger on close.

### Inputs

`fieldControl`: `bg-bg-subtle`, hairline, `h-9`, accent focus ring (`inset` + soft outer glow). Invalid → danger inset. Labels: `text-xs font-medium text-fg-2`.

### Badges

`Badge` is a compact status chip. **One per region** — not decorative pill rows. Variants: default / secondary / outline / accent / warn / ok.

### Panels & elevation

- App cards: `bg-surface hairline` (+ theme `shadow-panel` glass sheen when themed)
- Popovers / menus: `shadow-pop`
- AI-critical surfaces only: `.edge-lit` (thin brand top edge) and `.gloss`
- Marketing frames: `.site-bezel` / `.site-glass` / `.site-spotlight` (pointer-lit border) — keep to marketing

### Focus

Global `:focus-visible` → 2px `{colors.accent}` outline, 2px offset. Do not remove focus styles.

## 5. Layout Principles

- **Base unit:** 4px (Tailwind `--spacing`). Prefer Tailwind spacing that maps to `{spacing.*}`.
- **Spacing scale in use:** `gap-0.5` (2) label to value · `gap-1.5` (6) label to input · `gap-2` (8) inline controls · `gap-3` (12) button rows, list items · `space-y-3` rows in a card · `space-y-4` (16) form fields, card padding `p-4` · `space-y-6` (24) between cards · `py-3` list rows with `divide-y divide-line`.
- **App:** Linear-like inset panel in a darker frame; sidebar + content; compact control rows.
- **Marketing:** Max content ~1200px header; full-bleed atmospheric hero (aurora with subtle grain and waves); one job per section.
- **Whitespace:** Prefer empty zinc over extra cards. If removing a border/shadow/radius does not hurt interaction, remove it.
- **No card-for-card’s-sake** on marketing heroes; cards are for interactive containers.

## 6. Depth & Elevation

| Layer           | Treatment                                                     |
| --------------- | ------------------------------------------------------------- |
| Page            | `bg` / frame + optional `app-aura` / `site-aurora`            |
| Panel           | Surface + hairline; optional inset highlight (`shadow-panel`) |
| Overlay         | `shadow-pop` (line-strong ring + deep drop)                   |
| Marketing bezel | Layered inset highlights + ambient cobalt wash                |

Avoid stacked multi-colour glows, neon borders, or glassmorphism that fights the zinc ladder.

## 7. Motion

Defined easings: `--ease-out` `cubic-bezier(0.2, 0.8, 0.2, 1)`, `--ease-smooth` `cubic-bezier(0.16, 1, 0.3, 1)`.

| Motion                              | Use                               |
| ----------------------------------- | --------------------------------- |
| `fade-up`                           | Soft enter (~0.45s)               |
| `pop-in` / `pop-out`                | Menus / popovers (~160ms / 120ms) |
| `site-hero-rise` / `site-hero-step` | Marketing hero choreography       |
| Chart draw / bar grow               | Data reveal only                  |
| `pulse-dot` / `shimmer`             | Live / generating status          |

**Always honour `prefers-reduced-motion`** (global shorten in `globals.css`; spinners may keep a slow turn so waiting does not look frozen). Prefer `opacity` / `transform`. Never `transition: all`.

## 8. Do's and Don'ts

**Do**

- Reuse tokens from `globals.css` and UI primitives
- Keep brand cobalt scarce (one primary AI action)
- Use accent for focus/links/charts only
- Pair colour status with text / icons
- Follow [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines) for interaction, forms, a11y, performance
- Verify UI PRs with Playwright desktop + mobile screenshots

**Don't**

- Invent a new theme, purple/indigo gradient skin, cream+terracotta look, or broadsheet newspaper layout
- Ship pill badge clusters, emoji decoration, or multi-layer neon glow
- Use colour as the only signal
- Put secrets, Roblox passwords, or `.ROBLOSECURITY` anywhere in UI or prompts
- Change marketing copy unless the task explicitly asks for it

## 9. Responsive Behavior

- Mobile-first; touch targets ≥ 44px on coarse pointers where controls are primary. Add the `touch-hit` class to a small control: it keeps the visible size and adds an invisible 44px hit area on coarse pointers (`Button size="icon"` has it). Neighbouring hit areas must not overlap.
- Marketing header collapses secondary links into More / sheet below `lg`
- Verify layouts at ~390px and ~1280–1440px (visual smoke covers desktop + mobile)
- Inputs ≥ 16px font on mobile to avoid iOS zoom (prefer existing field styles)

## 10. Agent Prompt Guide

**Quick colour reference:** canvas `#09090b` · surface `#111114` · fg `#f4f4f5` · fg-2 `#c8c8d0` · brand `#2f5bff` · accent `#93a4f4` · line `#222226` · ok / warn / danger as above.

**When building UI:** Read this file and `apps/web/app/globals.css` first. Compose from `components/ui`. Match nearby pages. No new CSS variables unless a human asks to extend the system — and then add them in `globals.css` with a clear role.

**Ready prompts:**

- “Build this screen with shipLua tokens only; one `brand` button max; hairline panels; Geist.”
- “Fix contrast using `fg` / `fg-2` / `fg-3` — no one-off greys.”
- “Add an empty state with one sentence and one secondary button; no badge row.”

## 11. Variant: Classic blue (dashboard only)

Classic blue is an **approved theme variant** (approved by Thierry): the light theme plus `data-palette="classic"` on `<html>`, chosen in the theme menu. It uses palette tokens only. It keeps the **full cobalt sidebar** and frame (gradient `#2f5bff` to `#2346dc`) on purpose; the public site stays dark only. Differences from light:

| Part                  | Classic blue                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sidebar text          | `fg` and `fg-2` white, `fg-3` white at 0.9                                                                                                       |
| Active nav item       | white at 0.24 plus a 2px white left bar                                                                                                          |
| Lines                 | `line` `#dfe3ee`, `line-strong` `#c9cfdd`                                                                                                        |
| Top bar and nav sheet | below `lg`, the same gradient with white text                                                                                                    |
| Primary button        | accent blue `#2f5bff`, white text; inside the sidebar and top bar: white fill with `#2346dc` text (open PR #188). Brand blue stays the AI action |
| Settings tab pill     | `surface-2`                                                                                                                                      |
| Noise layer           | none                                                                                                                                             |
