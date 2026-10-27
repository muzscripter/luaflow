import type { TooltipContentProps } from 'recharts';
import { COMPARE_COLOR, seriesColor, toNumber, type ValueFormat } from './theme';
import { TooltipCard, type TooltipRow } from './tooltip';
import { COMPARE_DATE_KEY, COMPARE_KEY, type TrendSeries, trendKeys } from './trend-data';

/** A dated event on a trend, e.g. a release. `x` must be a date present in the series. */
export interface TrendMarker {
  x: string;
  label: string;
}

export const trendColors = (series: readonly TrendSeries[]) =>
  series.map((s, i) => seriesColor(i, s.color));

/**
 * Tooltip for TrendChart. Reads the hovered row directly so each series appears once, with
 * "projected" after values Roblox has not settled yet.
 */
export function trendTooltip(
  series: readonly TrendSeries[],
  compare: TrendSeries | undefined,
  colors: readonly string[],
  format: ValueFormat,
  dateFormat: (date: string) => string,
) {
  return function TrendTooltip({ active, payload, label }: TooltipContentProps) {
    const row = payload[0]?.payload as Record<string, unknown> | undefined;
    if (!active || !row) {
      return null;
    }
    const rows: TooltipRow[] = [];
    series.forEach((s, i) => {
      const keys = trendKeys(i);
      const flagged = row[keys.flag] === 1;
      const value = toNumber(flagged ? row[keys.tentative] : row[keys.solid]);
      if (value === null) {
        return;
      }
      rows.push({
        key: s.id,
        label: s.label,
        value: format(value),
        color: colors[i] ?? seriesColor(i),
        dashed: flagged,
        ...(flagged ? { note: 'projected' } : {}),
      });
    });
    const prior = toNumber(row[COMPARE_KEY]);
    if (compare && prior !== null) {
      const date = row[COMPARE_DATE_KEY];
      rows.push({
        key: '__compare',
        label: typeof date === 'string' ? `${compare.label} (${dateFormat(date)})` : compare.label,
        value: format(prior),
        color: COMPARE_COLOR,
        dashed: true,
      });
    }
    const title = typeof label === 'string' ? dateFormat(label) : undefined;
    return <TooltipCard title={title} rows={rows} />;
  };
}
