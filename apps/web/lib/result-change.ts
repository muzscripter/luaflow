import type { QueryResultDto, SeriesDto } from '@luaflow/contracts';
import { computeDelta } from '../components/dash/delta';
import { isAdditive, seriesTotal } from './analytics-format';
import { hasCoverage } from './game-metrics';

/** The headline total of a result: the single series' total, or the sum of a split. */
export function resultTotal(result: QueryResultDto): number | null {
  const totals = result.series.map(seriesTotal).filter((v): v is number => v !== null);
  if (totals.length === 0) return null;
  const additive = isAdditive(result.metric);
  return additive ? totals.reduce((a, b) => a + b, 0) : (totals[0] ?? null);
}

const presentDays = (series: SeriesDto[]) =>
  Math.max(0, ...series.map((s) => s.points.filter((p) => p.value !== null).length));
const windowDays = (series: SeriesDto[]) => Math.max(0, ...series.map((s) => s.points.length));

/**
 * The total's change against the previous period, when the query asked for it. Null when either
 * window is mostly missing (under 80% of its days stored), so a short history makes no claim.
 */
export function resultChange(result: QueryResultDto): number | null {
  if (!result.compare) return null;
  const expected = Math.max(windowDays(result.series), windowDays(result.compare));
  if (
    !hasCoverage(presentDays(result.series), expected) ||
    !hasCoverage(presentDays(result.compare), expected)
  ) {
    return null;
  }
  return computeDelta(resultTotal(result), resultTotal({ ...result, series: result.compare }));
}
