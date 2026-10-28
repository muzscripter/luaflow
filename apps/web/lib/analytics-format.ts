import type {
  MetricDefinitionDto,
  MetricSource,
  MetricUnit,
  ProductsResultDto,
  QueryResultDto,
  SeriesDto,
} from '@luaflow/contracts';
import { formatCompact, formatNumber } from './format';

/*
 * Pure helpers behind the analytics pages: date ranges in UTC days, number formatting by metric
 * unit and the shaping that turns API series into chart rows. No I/O, so it is unit tested.
 */

// ───────────── Date ranges (UTC, YYYY-MM-DD, inclusive) ─────────────

export const DATE_PRESETS = ['7d', '14d', '30d', 'custom'] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];

export const PRESET_LABEL: Record<DatePreset, string> = {
  '7d': 'Past 7 days',
  '14d': 'Past 14 days',
  '30d': 'Past 30 days',
  custom: 'Custom',
};

const PRESET_DAYS: Record<Exclude<DatePreset, 'custom'>, number> = {
  '7d': 7,
  '14d': 14,
  '30d': 30,
};

export interface DateRangeState {
  preset: DatePreset;
  /** Used when preset is custom. */
  from: string;
  to: string;
  /** Count today (partial) as the last day of a preset. */
  includeToday: boolean;
}

export interface DayRange {
  from: string;
  to: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  DAY_RE.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** Today's UTC day. */
export const utcDay = (now: number = Date.now()) => new Date(now).toISOString().slice(0, 10);

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Inclusive number of days in a range. */
export function dayCount(range: DayRange): number {
  const ms = Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** A preset counts back from yesterday, or from today when the current day is included. */
export function resolveRange(state: DateRangeState, now: number = Date.now()): DayRange {
  const today = utcDay(now);
  if (state.preset === 'custom') {
    const from = isDay(state.from) ? state.from : addDays(today, -7);
    const to = isDay(state.to) ? state.to : addDays(today, -1);
    return from <= to ? { from, to } : { from: to, to: from };
  }
  const to = state.includeToday ? today : addDays(today, -1);
  return { from: addDays(to, -(PRESET_DAYS[state.preset] - 1)), to };
}

/** The same number of days immediately before a range. */
export function previousPeriod(range: DayRange): DayRange {
  const days = dayCount(range);
  return { from: addDays(range.from, -days), to: addDays(range.from, -1) };
}

export function defaultRange(preset: DatePreset = '7d'): DateRangeState {
  const to = addDays(utcDay(), -1);
  return { preset, from: addDays(to, -6), to, includeToday: false };
}

const dayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const hourFormat = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});

/** "Oct 21" for a day, "14:00" for an hour bucket, both UTC. */
export function bucketLabel(iso: string, granularity: 'hour' | 'day'): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return granularity === 'hour' ? hourFormat.format(date) : dayFormat.format(date);
}

export function rangeLabel(range: DayRange): string {
  return `${bucketLabel(range.from, 'day')} – ${bucketLabel(range.to, 'day')} (UTC)`;
}

export const ENVIRONMENT_OPTIONS = [
  { value: 'LIVE', label: 'Live' },
  { value: 'TEST', label: 'Test' },
] as const;

// ───────────── Number formatting by unit ─────────────

/** "4m 12s", "1h 03m", "45s". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

/** A share arrives as 0.23; tolerate 23 from older rows. */
const asFraction = (value: number) => (Math.abs(value) > 1 ? value / 100 : value);

export function formatPercent(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

/** One number, written the way its unit is read. */
export function formatMetricValue(unit: MetricUnit, value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  switch (unit) {
    case 'share':
      return formatPercent(asFraction(value));
    case 'percent':
      return `${value.toFixed(value >= 10 ? 1 : 2)}%`;
    case 'seconds':
      return formatDuration(value);
    case 'minutes':
      return formatDuration(value * 60);
    case 'robux':
      return `${formatNumber(Math.round(value))} Robux`;
    case 'count':
      return Math.abs(value) >= 100 || Number.isInteger(value)
        ? formatNumber(Math.round(value))
        : value.toFixed(2);
  }
}

/** Shorter text for axis ticks. */
export function formatAxisValue(unit: MetricUnit, value: number): string {
  switch (unit) {
    case 'share':
      return `${Math.round(asFraction(value) * 100)}%`;
    case 'percent':
      return `${Math.round(value)}%`;
    case 'seconds':
      return value >= 60 ? `${Math.round(value / 60)}m` : `${Math.round(value)}s`;
    case 'minutes':
      return `${Math.round(value)}m`;
    case 'robux':
    case 'count':
      return Math.abs(value) >= 10_000 ? formatCompact(value) : formatNumber(Math.round(value));
  }
}

/** "+12.3%" / "−4.0%" change between two totals, or null when it cannot be computed. */
export function formatDelta(current: number | null, previous: number | null): string | null {
  if (current === null || previous === null || previous === 0) return null;
  const change = (current - previous) / Math.abs(previous);
  const pct = (change * 100).toFixed(1);
  return change >= 0 ? `+${pct}%` : `−${pct.replace('-', '')}%`;
}

export const SOURCE_LABEL: Record<MetricSource, string> = {
  roblox: 'Roblox',
  sdk: 'ShipLua SDK',
};

export const GROUP_LABEL: Record<MetricDefinitionDto['group'], string> = {
  engagement: 'Engagement',
  retention: 'Retention',
  monetization: 'Monetization',
  acquisition: 'Acquisition',
  health: 'Health',
  events: 'Events',
};

const GROUP_ORDER = Object.keys(GROUP_LABEL) as MetricDefinitionDto['group'][];

/** Catalog grouped for a select, groups in a fixed order, sdk metrics before Roblox ones. */
export function groupMetrics(
  metrics: MetricDefinitionDto[],
): { group: MetricDefinitionDto['group']; label: string; metrics: MetricDefinitionDto[] }[] {
  return GROUP_ORDER.map((group) => ({
    group,
    label: GROUP_LABEL[group],
    metrics: metrics
      .filter((m) => m.group === group)
      .sort((a, b) =>
        a.source === b.source ? a.label.localeCompare(b.label) : a.source === 'sdk' ? -1 : 1,
      ),
  })).filter((g) => g.metrics.length > 0);
}

/** Whether values of a metric add up across days and split groups (counts and revenue do, averages and rates do not). */
export function isAdditive(metric: Pick<MetricDefinitionDto, 'id' | 'unit'>): boolean {
  if (metric.unit !== 'count' && metric.unit !== 'robux') return false;
  return !/arp|average|per_user|peruser|perdau|avg_/i.test(metric.id);
}

// ───────────── Chart shaping ─────────────

/**
 * Categorical slots for split series, validated for the dark chart surface (adjacent CVD ΔE ≥ 8).
 * A single series uses the app accent instead. "Other" is always neutral grey.
 */
export const SERIES_COLORS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9'];
export const OTHER_COLOR = 'var(--color-fg-3)';
export const SINGLE_COLOR = 'var(--color-accent)';

export function seriesColor(key: string, index: number, count: number): string {
  if (key.toLowerCase() === 'other') return OTHER_COLOR;
  if (count <= 1) return SINGLE_COLOR;
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? SINGLE_COLOR;
}

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
  values: (number | null)[];
  total: number | null;
  /** Drawn dashed and lighter: the previous period. */
  compare?: boolean;
}

export interface ChartData {
  labels: string[];
  /** Index of each bucket that Roblox marks as Projected or not significant. */
  tentative: boolean[];
  series: ChartSeries[];
}

/**
 * Aligns series on their bucket timestamps (the first series sets the order), and puts the
 * previous period's series under the same x positions so they read as an overlay.
 */
export function shapeSeries(
  series: SeriesDto[],
  granularity: 'hour' | 'day',
  compare: SeriesDto[] | null = null,
): ChartData {
  const stamps: string[] = [];
  for (const s of series) {
    for (const p of s.points) if (!stamps.includes(p.t)) stamps.push(p.t);
  }
  stamps.sort();
  const shaped: ChartSeries[] = series.map((s, index) => {
    const byT = new Map(s.points.map((p) => [p.t, p.value]));
    return {
      key: s.key,
      label: s.label,
      color: seriesColor(s.key, index, series.length),
      values: stamps.map((t) => byT.get(t) ?? null),
      total: s.total,
    };
  });
  const tentative = stamps.map((t) =>
    series.some((s) => {
      const p = s.points.find((point) => point.t === t);
      return p?.status === 'Projected' || p?.status === 'NotStatisticallySignificant';
    }),
  );
  if (compare) {
    compare.forEach((c, index) => {
      shaped.push({
        key: `${c.key}:previous`,
        label: `${c.label} (previous period)`,
        color: shaped[index]?.color ?? SINGLE_COLOR,
        values: stamps.map((_, i) => c.points[i]?.value ?? null),
        total: c.total,
        compare: true,
      });
    });
  }
  return { labels: stamps.map((t) => bucketLabel(t, granularity)), tentative, series: shaped };
}

/** Sum of a series when the API gave no total (e.g. counts per hour). */
export function seriesTotal(series: Pick<SeriesDto, 'points' | 'total'>): number | null {
  if (series.total !== null) return series.total;
  const values = series.points.map((p) => p.value).filter((v): v is number => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

/** Highest stacked total per bucket, for a stacked bar's axis. */
export function stackedMax(series: ChartSeries[]): number {
  const length = Math.max(0, ...series.map((s) => s.values.length));
  let max = 0;
  for (let i = 0; i < length; i++) {
    max = Math.max(
      max,
      series.filter((s) => !s.compare).reduce((sum, s) => sum + (s.values[i] ?? 0), 0),
    );
  }
  return max;
}

export function hasAnyValue(result: Pick<QueryResultDto, 'series'>): boolean {
  return result.series.some((s) => s.points.some((p) => p.value !== null));
}

export function isTentative(series: SeriesDto[]): boolean {
  return series.some((s) =>
    s.points.some((p) => p.status === 'Projected' || p.status === 'NotStatisticallySignificant'),
  );
}

/** Lighter-to-stronger accent alpha for a heat cell, 0 when there is no value. */
export function heatAlpha(value: number | null, max: number): number {
  if (value === null || !Number.isFinite(value) || max <= 0) return 0;
  const ratio = Math.min(Math.max(value / max, 0), 1);
  return Math.round((0.08 + ratio * 0.62) * 100) / 100;
}

/** Index of the step with the largest drop-off after the first, or null. */
/** One line for a finished funnel run: empty, or how many players reached the ends. */
export function funnelRunMessage(groups: { steps: { users: number }[] }[]): {
  empty: boolean;
  message: string;
} {
  const empty = groups.length === 0 || groups.every((group) => (group.steps[0]?.users ?? 0) === 0);
  if (empty) {
    return { empty: true, message: 'No player reached the first step in this range.' };
  }
  const steps = groups[0]?.steps ?? [];
  const first = steps[0]?.users ?? 0;
  const last = steps.at(-1)?.users ?? 0;
  return {
    empty: false,
    message: `Funnel ran. ${formatNumber(first)} players reached step 1, and ${formatNumber(last)} reached the last step.`,
  };
}

export function biggestDrop(steps: { dropOff: number }[]): number | null {
  let best: number | null = null;
  steps.forEach((step, index) => {
    if (index === 0) return;
    if (best === null || step.dropOff > (steps[best]?.dropOff ?? 0)) best = index;
  });
  return best;
}

export function bucketRangeLabel(
  bucket: { min: number; max: number },
  metric: 'playtime_seconds' | 'sessions' | 'robux_spent' | 'purchases' | 'level',
): string {
  const fmt = (v: number) =>
    metric === 'playtime_seconds'
      ? formatDuration(v)
      : metric === 'robux_spent'
        ? formatAxisValue('robux', v)
        : formatNumber(Math.round(v));
  return bucket.min === bucket.max ? fmt(bucket.min) : `${fmt(bucket.min)}–${fmt(bucket.max)}`;
}

// ───────────── Products table ─────────────

export type ProductSortKey =
  'name' | 'robux' | 'purchases' | 'buyers' | 'conversion' | 'revenueShare';
type Product = ProductsResultDto['products'][number];

export function sortProducts(
  products: Product[],
  key: ProductSortKey,
  direction: 'asc' | 'desc',
): Product[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...products].sort((a, b) => {
    if (key === 'name') return sign * a.name.localeCompare(b.name);
    const av = a[key] ?? -Infinity;
    const bv = b[key] ?? -Infinity;
    return av === bv ? a.name.localeCompare(b.name) : sign * (av < bv ? -1 : 1);
  });
}

// ───────────── Links ─────────────

/** The metric explorer (Roblox and SDK metrics), prefilled: used by anomaly rows and widgets. */
export function exploreHref(
  base: string,
  params: { metric: string; from?: string; to?: string; category?: string; name?: string },
): string {
  const search = new URLSearchParams({ metric: params.metric });
  if (params.from) search.set('from', params.from);
  if (params.to) search.set('to', params.to);
  if (params.category) search.set('category', params.category);
  if (params.name) search.set('name', params.name);
  return `${base}/explore/events?${search.toString()}`;
}

/** The week around an anomaly day, clamped so it never runs past today. */
export function anomalyWindow(day: string, now: number = Date.now()): DayRange {
  const today = utcDay(now);
  const to = addDays(day, 3) > today ? today : addDays(day, 3);
  return { from: addDays(day, -10), to };
}

// ───────────── Dashboard layout ─────────────

interface GridItem {
  x: number;
  y: number;
  w: number;
}

/** Widgets in reading order: by row, then column. */
export function orderWidgets<T extends GridItem>(widgets: T[]): T[] {
  return [...widgets].sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
}

/**
 * Re-packs widgets left to right into 12-column rows in the given order, so reordering or
 * resizing never leaves overlaps. Row height is not tracked: rows are numbered 0, 1, 2…
 */
export function packWidgets<T extends GridItem>(widgets: T[]): T[] {
  let x = 0;
  let y = 0;
  return widgets.map((widget) => {
    const w = Math.min(Math.max(widget.w, 2), 12);
    if (x + w > 12) {
      x = 0;
      y += 1;
    }
    const placed = { ...widget, w, x, y };
    x += w;
    return placed;
  });
}

/** Stable URL key for a dashboard: its id, or its name for the built-in ones. */
export const dashboardKey = (d: { id?: string | null; name: string; predefined: boolean }) =>
  d.predefined || !d.id ? `builtin-${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : d.id;

// ───────────── Funnel steps ─────────────

const STEP_NAME = /^[A-Za-z0-9_\-. ]{1,48}(:[A-Za-z0-9_\-. ]{1,48}){0,4}$/;

/** An exact "Part:Part" event name, or a prefix ending in ":*" (same rules as ingest). */
export function isValidStepName(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 160) return false;
  return STEP_NAME.test(trimmed.endsWith(':*') ? trimmed.slice(0, -2) : trimmed);
}

/** "36 h", "2 d": a funnel window given in hours. */
export function formatWindow(hours: number): string {
  return hours % 24 === 0 ? `${hours / 24} d` : `${hours} h`;
}
