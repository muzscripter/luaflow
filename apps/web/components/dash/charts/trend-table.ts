import type { ReactNode } from 'react';
import type { ChartTable } from '../chart-frame';
import { defaultFormat, formatShortDate, type ValueFormat } from './theme';
import { isTentative, type TrendSeries } from './trend-data';

/**
 * Table rows for ChartFrame from the same series a TrendChart draws: one row per date, one
 * column per series, "(projected)" after values that are not Valid.
 */
export function trendTable(
  series: readonly TrendSeries[],
  {
    format = defaultFormat,
    dateFormat = formatShortDate,
    caption,
  }: { format?: ValueFormat; dateFormat?: (date: string) => string; caption?: string } = {},
): ChartTable {
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const lookups = series.map((s) => new Map(s.points.map((p) => [p.date, p])));
  return {
    ...(caption ? { caption } : {}),
    columns: [
      { id: 'date', header: 'Date' },
      ...series.map((s) => ({ id: s.id, header: s.label, numeric: true })),
    ],
    rows: dates.map((date) => {
      const cells: Record<string, ReactNode> = { date: dateFormat(date) };
      series.forEach((s, i) => {
        const point = lookups[i]?.get(date);
        cells[s.id] =
          point?.value === null || point?.value === undefined
            ? '—'
            : `${format(point.value)}${isTentative(point) ? ' (projected)' : ''}`;
      });
      return { id: date, cells };
    }),
  };
}
