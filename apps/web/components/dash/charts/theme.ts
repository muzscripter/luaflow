import { formatValue } from '@/lib/chart';

/** Series colours in order. The first is the accent; use one series where you can. */
export const SERIES_COLORS = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
  'var(--color-chart-4)',
  'var(--color-chart-5)',
] as const;

export const seriesColor = (index: number, override?: string): string =>
  override ?? SERIES_COLORS[index % SERIES_COLORS.length] ?? 'var(--color-chart-1)';

export const COMPARE_COLOR = 'var(--color-chart-muted)';
export const GRID_COLOR = 'var(--color-chart-grid)';
export const DASH_COLOR = 'var(--color-chart-dash)';

/** Shared axis styling: no lines, small grey tabular ticks. */
export const AXIS_TICK = {
  fill: 'var(--color-fg-3)',
  fontSize: 10,
  fontVariantNumeric: 'tabular-nums',
} as const;

export const axisProps = {
  tick: AXIS_TICK,
  tickLine: false,
  axisLine: false,
  tickMargin: 6,
} as const;

export const gridProps = {
  stroke: GRID_COLOR,
  strokeDasharray: '0',
  vertical: false,
} as const;

/** A cell value in chart data rows. */
export type ChartValue = string | number | null | undefined;
export type ChartDatum = Record<string, ChartValue>;

export type ValueFormat = (value: number) => string;
export const defaultFormat: ValueFormat = formatValue;

const shortDate = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** "Oct 3" for 'YYYY-MM-DD' or ISO dates; other strings pass through. */
export function formatShortDate(value: string): string {
  const ms = Date.parse(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isFinite(ms) ? shortDate.format(ms) : value;
}

export const toNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
