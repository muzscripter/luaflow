import { describe, expect, it } from 'vitest';
import { aggregateJourneys, countFunnelSequence, evaluateJourney, median } from './funnel-math.js';
import { instantRange } from './time.js';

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

  it('computes medians', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('countFunnelSequence', () => {
  const { start, end } = instantRange('2026-10-10', '2026-10-12');
  const options = {
    windowMs: 24 * 3_600_000,
    ordered: true,
    startMin: start.getTime(),
    startMax: end.getTime(),
  };
  const at = (iso: string) => Date.parse(iso);
  const ev = (player: string, category: string, name: string, iso: string) => ({
    player,
    category,
    name,
    atMs: at(iso),
  });
  // Same players and times as the funnel rows in query.int.test.ts, plus a finish that
  // happens before player 3 starts (it must not count).
  const tutorial = [
    ev('p1', 'session_start', 'Session', '2026-10-10T10:00:00Z'),
    ev('p1', 'funnel', 'Tutorial:Start', '2026-10-10T10:01:00Z'),
    ev('p1', 'funnel', 'Tutorial:Step1', '2026-10-10T10:05:00Z'),
    ev('p1', 'funnel', 'Tutorial:Finish', '2026-10-10T10:20:00Z'),
    ev('p2', 'session_start', 'Session', '2026-10-10T11:00:00Z'),
    ev('p2', 'funnel', 'Tutorial:Start', '2026-10-10T11:01:00Z'),
    ev('p2', 'funnel', 'Tutorial:Step1', '2026-10-10T11:11:00Z'),
    ev('p3', 'funnel', 'Tutorial:Finish', '2026-10-11T08:00:00Z'),
    ev('p3', 'session_start', 'Session', '2026-10-11T09:00:00Z'),
    ev('p3', 'funnel', 'Tutorial:Start', '2026-10-11T09:01:00Z'),
    ev('p1', 'design', 'Shop:Open', '2026-10-10T10:30:00Z'),
  ];

  it('counts a known tutorial sequence, including an early step that does not count', () => {
    const steps = countFunnelSequence(
      tutorial,
      [
        { category: 'funnel', name: 'Tutorial:Start' },
        { category: 'funnel', name: 'Tutorial:Step1' },
        { category: 'funnel', name: 'Tutorial:Finish', label: 'Done' },
      ],
      options,
    );
    expect(steps.map((step) => step.users)).toEqual([3, 2, 1]);
    expect(steps.map((step) => step.conversion)).toEqual([1, 2 / 3, 1 / 3]);
    expect(steps[1]?.medianSecondsFromPrevious).toBe(420);
    expect(steps[2]?.medianSecondsFromPrevious).toBe(900);
    expect(steps[2]?.label).toBe('Done');
  });

  it('counts a session followed by any tutorial event', () => {
    const steps = countFunnelSequence(
      tutorial,
      [
        { category: 'session_start', name: 'Session' },
        { category: 'funnel', name: 'Tutorial:*' },
      ],
      options,
    );
    expect(steps.map((step) => step.users)).toEqual([3, 3]);
  });
});
