export interface FunnelOptions {
  windowMs: number;
  ordered: boolean;
  /** A journey starts with a first-step event in [startMin, startMax). */
  startMin: number;
  startMax: number;
}

export interface PlayerJourney {
  /** Steps completed in a row from the first (0 when no first step in range). */
  reached: number;
  /** Time of each completed step, in ms. */
  times: number[];
}

/** First value in an ascending list that is >= `min` and <= `max`. */
function firstBetween(sorted: readonly number[], min: number, max: number): number | null {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sorted[mid] ?? 0) < min) lo = mid + 1;
    else hi = mid;
  }
  const found = sorted[lo];
  return found !== undefined && found <= max ? found : null;
}

/**
 * One player's best journey through the funnel. Each first-step event in range starts an
 * attempt; the attempt reaching the most steps (earliest on ties) counts. Ordered funnels need
 * every step at or after the previous one; unordered funnels need each step anywhere between
 * the first step and the end of the window. `stepTimes[i]` must be sorted ascending.
 */
export function evaluateJourney(
  stepTimes: readonly (readonly number[])[],
  options: FunnelOptions,
): PlayerJourney {
  let best: PlayerJourney = { reached: 0, times: [] };
  const starts = stepTimes[0] ?? [];
  for (const t0 of starts) {
    if (t0 < options.startMin) continue;
    if (t0 >= options.startMax) break;
    const deadline = t0 + options.windowMs;
    const times = [t0];
    let previous = t0;
    for (let i = 1; i < stepTimes.length; i++) {
      const next = firstBetween(stepTimes[i] ?? [], options.ordered ? previous : t0, deadline);
      if (next === null) break;
      times.push(next);
      previous = next;
    }
    if (times.length > best.reached) best = { reached: times.length, times };
    if (best.reached === stepTimes.length) break;
  }
  return best;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export interface FunnelStepResult {
  label: string;
  users: number;
  conversion: number;
  dropOff: number;
  medianSecondsFromPrevious: number | null;
}

/** Step counts, conversion from step 1, drop-off from the previous step and median gaps. */
export function aggregateJourneys(
  journeys: readonly PlayerJourney[],
  labels: readonly string[],
  ordered: boolean,
): FunnelStepResult[] {
  const first = journeys.filter((j) => j.reached >= 1).length;
  let previousUsers = first;
  return labels.map((label, i) => {
    const reached = journeys.filter((j) => j.reached > i);
    const users = reached.length;
    const gaps =
      i === 0 || !ordered
        ? []
        : reached.map((j) => ((j.times[i] ?? 0) - (j.times[i - 1] ?? 0)) / 1000);
    const step = {
      label,
      users,
      conversion: first > 0 ? users / first : 0,
      dropOff: i === 0 || previousUsers === 0 ? 0 : (previousUsers - users) / previousUsers,
      medianSecondsFromPrevious: i === 0 || !ordered ? null : median(gaps),
    };
    previousUsers = users;
    return step;
  });
}
