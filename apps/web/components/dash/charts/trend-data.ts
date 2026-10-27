import type { ChartDatum } from './theme';

/** Roblox Analytics data-point status. Anything other than Valid is drawn as tentative. */
export type PointStatus = 'Valid' | 'Projected' | 'NotStatisticallySignificant' | (string & {});

export interface TrendPoint {
  /** 'YYYY-MM-DD' or ISO; sorted ascending. */
  date: string;
  value: number | null;
  status?: PointStatus;
}

export interface TrendSeries {
  id: string;
  label: string;
  points: readonly TrendPoint[];
  color?: string;
}

export const isTentative = (point: Pick<TrendPoint, 'status'> | undefined) =>
  point?.status !== undefined && point.status !== 'Valid';

/** Row keys for series `i`: settled value, tentative value, tentative flag. */
export const trendKeys = (i: number) => ({ solid: `s${i}`, tentative: `s${i}t`, flag: `s${i}f` });
export const COMPARE_KEY = 'cmp';
export const COMPARE_DATE_KEY = 'cmpDate';

/**
 * Chart rows keyed by date. Each series gets a settled key (Valid points) and a tentative key
 * (other points plus their settled neighbours, so the dashed segment joins the solid line).
 * The comparison series is aligned by position: its first point sits on the first date.
 */
export function buildTrendRows(
  series: readonly TrendSeries[],
  compare?: TrendSeries,
): ChartDatum[] {
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const rows: ChartDatum[] = dates.map((date) => ({ date }));
  series.forEach((s, i) => {
    const keys = trendKeys(i);
    const byDate = new Map(s.points.map((p) => [p.date, p]));
    const points = dates.map((d) => byDate.get(d));
    const tentative = points.map(isTentative);
    rows.forEach((row, r) => {
      const value = points[r]?.value ?? null;
      const near = tentative[r] || tentative[r - 1] === true || tentative[r + 1] === true;
      row[keys.solid] = tentative[r] ? null : value;
      row[keys.tentative] = near ? value : null;
      row[keys.flag] = tentative[r] ? 1 : 0;
    });
  });
  if (compare) {
    rows.forEach((row, r) => {
      const point = compare.points[r];
      row[COMPARE_KEY] = point?.value ?? null;
      row[COMPARE_DATE_KEY] = point?.date ?? null;
    });
  }
  return rows;
}

/** True when any point of any series is not Valid, for a "projected" legend entry. */
export const hasTentative = (series: readonly TrendSeries[]) =>
  series.some((s) => s.points.some(isTentative));
