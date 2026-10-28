import { describe, expect, it } from 'vitest';
import { aggregateJourneys, evaluateJourney, median } from './funnel-math.js';

const H = 3_600_000;
const options = { windowMs: 24 * H, ordered: true, startMin: 0, startMax: 100 * H };

describe('funnel step matching', () => {
  it('follows steps in order within the window', () => {
    expect(evaluateJourney([[1 * H], [2 * H], [3 * H]], options)).toEqual({
      reached: 3,
      times: [1 * H, 2 * H, 3 * H],
    });
    // Step 3 before step 2 does not count in an ordered funnel.
    expect(evaluateJourney([[1 * H], [3 * H], [2 * H]], options).reached).toBe(2);
    // Step 2 after the window does not count.
    expect(evaluateJourney([[1 * H], [30 * H]], options).reached).toBe(1);
  });

  it('counts any order after the first step when unordered', () => {
    const unordered = { ...options, ordered: false };
    expect(evaluateJourney([[1 * H], [3 * H], [2 * H]], unordered).reached).toBe(3);
    // A step before the first one does not count.
    expect(evaluateJourney([[5 * H], [1 * H]], unordered).reached).toBe(1);
  });

  it('picks the best attempt and ignores first steps outside the range', () => {
    const journey = evaluateJourney([[1 * H, 40 * H], [50 * H], [51 * H]], options);
    expect(journey).toEqual({ reached: 3, times: [40 * H, 50 * H, 51 * H] });
    expect(evaluateJourney([[200 * H], [201 * H]], options).reached).toBe(0);
  });

  it('aggregates conversion, drop-off and median gaps', () => {
    const steps = aggregateJourneys(
      [
        { reached: 3, times: [0, 10_000, 20_000] },
        { reached: 2, times: [0, 30_000] },
        { reached: 1, times: [0] },
        { reached: 1, times: [0] },
      ],
      ['A', 'B', 'C'],
      true,
    );
    expect(steps.map((s) => s.users)).toEqual([4, 2, 1]);
    expect(steps.map((s) => s.conversion)).toEqual([1, 0.5, 0.25]);
    expect(steps.map((s) => s.dropOff)).toEqual([0, 0.5, 0.5]);
    expect(steps.map((s) => s.medianSecondsFromPrevious)).toEqual([null, 20, 10]);
  });

  it('keeps the earliest attempt when two reach the same number of steps', () => {
    const journey = evaluateJourney(
      [
        [1 * H, 5 * H],
        [2 * H, 6 * H],
      ],
      options,
    );
    expect(journey).toEqual({ reached: 2, times: [1 * H, 2 * H] });
  });

  it('includes a step that lands on the window boundary and excludes the next millisecond', () => {
    const windowed = { ...options, windowMs: 2 * H };
    expect(evaluateJourney([[1 * H], [3 * H]], windowed).reached).toBe(2);
    expect(evaluateJourney([[1 * H], [3 * H + 1]], windowed).reached).toBe(1);
  });

  it('treats the start range as half-open and counts equal timestamps in order', () => {
    expect(evaluateJourney([[options.startMax], [options.startMax + H]], options).reached).toBe(0);
    expect(evaluateJourney([[5 * H], [5 * H], [5 * H]], options).reached).toBe(3);
  });

  it('reports zero conversion when nobody started and skips medians when unordered', () => {
    const none = aggregateJourneys([], ['A', 'B'], true);
    expect(none.map((s) => s.conversion)).toEqual([0, 0]);
    expect(none.map((s) => s.users)).toEqual([0, 0]);
    const unordered = aggregateJourneys([{ reached: 2, times: [0, 5_000] }], ['A', 'B'], false);
    expect(unordered.map((s) => s.medianSecondsFromPrevious)).toEqual([null, null]);
    expect(unordered[1]?.dropOff).toBe(0);
  });

  it('computes medians', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});
