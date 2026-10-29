# shipLua design system (analytics pages)

The visual language stays the one in `apps/web/app/globals.css` (Tailwind 4 tokens) and
`docs/architecture/` design notes. This document sets the page grammar the analytics,
experimentation and setup pages share, modelled on the calm structure of GameAnalytics without
copying its look.

## Tokens (existing, reuse only)

| Role                       | Token                                                                        |
| -------------------------- | ---------------------------------------------------------------------------- |
| Page / panel backgrounds   | `bg`, `bg-subtle`, `surface`, `surface-2`, `surface-3`                       |
| Text, strongest to weakest | `fg`, `fg-2`, `fg-3`, `fg-4`                                                 |
| Lines                      | `line`, `line-strong`, `frame`                                               |
| Brand / accent             | `brand`, `brand-hover`, `accent`                                             |
| Status                     | `ok`, `warn`, `danger`; severity `sev-critical..sev-info`                    |
| Radius                     | `radius-sm` (inputs, chips), `radius-md` (cards), `radius-lg`/`xl` (dialogs) |
| Shadow                     | `shadow-panel` (cards), `shadow-pop` (menus, popovers)                       |
| Type                       | `font-sans` body, `font-display` page titles, `font-mono` keys, ids, code    |

No new colors. Chart series use a fixed order derived from `brand`, `accent`, `ok`, `warn`,
then neutral tints; compare periods are the same hue at lower opacity with a dashed line.

## Page grammar

Every experience analytics page has the same four bands:

1. **Header**: title, one-line description, source badge (Roblox / shipLua SDK / Demo), freshness
   ("updated 4 min ago" or "daily, through Oct 26").
2. **Tabs** (secondary navigation within the area, e.g. Realtime: Charts · Live events · SDK status).
3. **Controls row**: date range, granularity, compare, split, filters, environment (LIVE/TEST
   only on SDK pages). Controls live in the URL so a view can be shared.
4. **Content**: KPI strip (≤ 5 tiles), then charts and tables. Never more than one hero chart.

## Components (in `apps/web/components/analytics` and `components/experimentation`)

| Component              | Use                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SourceBadge`          | Always next to a metric or chart title.                                                                                                                 |
| `KpiTile`              | Value, delta vs previous period with arrow and color only when the change is meaningful (≥ 1 point or ≥ 5 %), tentative marker for projected data.      |
| `TimeSeriesChart`      | Hand-written SVG line/area with hover crosshair, compare overlay, release markers.                                                                      |
| `BarList`, `DataTable` | Ranked breakdowns and tables with sortable headers and CSV copy.                                                                                        |
| `FeatureIntro`         | Empty state for a feature never used: what it is, a preview illustration, three bullets, one primary action (pattern from GA Funnels/Segments screens). |
| `EmptyReason`          | Data empty for a known reason (`no_sdk`, `no_connection`, `no_events_in_range`, `not_enough_history`, `demo`) with one fix link.                        |
| `SetupSteps`           | Integration page: numbered steps that check themselves off as status changes.                                                                           |
| `StatCI`               | Value with 95 % CI bar for experiment results; verdict chip only from the server verdict.                                                               |

## Writing rules

- Plain sentences, no jargon without a definition; each metric has a tooltip from the catalog.
- Never write "significant", "winner" or "predicted" unless the server said so.
- Numbers: thousands separators, Robux with the R$ sign, percentages with one decimal.
- Time: UTC for daily data (say so), local time for realtime and live events.

## Loading, empty, error

Import all of these from `@/components/states`.

- Loading: use a `Skeleton` (inside a `LoadingRegion`) for areas with a known shape, so the layout
  does not move when data arrives. Use `LoadingState` (a spinner) only for full-page loads. The
  region is `aria-busy` and announces loading once; skeletons carry no role.
- Empty: `EmptyState` is `page` (no box, one sentence, one secondary button) for a view with
  nothing in it, and `inline` inside a chart or list. `AnalyticsEmpty` is inline by default.
- Unavailable (`UnavailableState`) is neutral: the source cannot answer. Errors use `ErrorState`.
- Every state shows a text label; colour is never the only signal.

## Accessibility

Contrast meets WCAG AA in both themes, charts have a table alternative, every control is
keyboard reachable with visible focus, color is never the only signal (arrows and labels).

## Variant: Classic blue (dashboard only)

Classic blue is the light theme plus `data-palette="classic"` on `<html>` (chosen in the theme
menu). It keeps the **full cobalt sidebar** and frame (gradient `#2f5bff` to `#2346dc`) on purpose;
the public site stays dark only. Differences from light:

| Part                  | Classic blue                                               |
| --------------------- | ---------------------------------------------------------- |
| Sidebar text          | `fg` and `fg-2` white, `fg-3` white at 0.9                 |
| Active nav item       | white at 0.24 plus a 2px white left bar                    |
| Lines                 | `line` `#dfe3ee`, `line-strong` `#c9cfdd`                  |
| Top bar and nav sheet | below `lg`, the same gradient with white text              |
| Primary button        | dark ink (`fg`); brand blue is kept for the AI action only |
| Settings tab pill     | `surface-2`                                                |
| Noise layer           | none                                                       |
