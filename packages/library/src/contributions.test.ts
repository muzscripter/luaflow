import { describe, expect, it } from 'vitest';
import { ccuMilestones, fillDays, streaks } from './contributions.js';

describe('contributions', () => {
  it('fills missing days with zero and sums duplicates', () => {
    const days = fillDays(
      [
        { day: '2026-10-25', count: 2 },
        { day: '2026-10-25', count: 1 },
        { day: '2026-10-27', count: 4 },
      ],
      new Date('2026-10-24T12:00:00Z'),
      new Date('2026-10-27T08:00:00Z'),
    );
    expect(days).toEqual([
      { day: '2026-10-24', count: 0 },
      { day: '2026-10-25', count: 3 },
      { day: '2026-10-26', count: 0 },
      { day: '2026-10-27', count: 4 },
    ]);
  });

  it('keeps the current streak alive until a full day passes', () => {
    const counts = [1, 1, 0, 1, 1, 1, 0];
    const days = counts.map((count, i) => ({ day: `d${i}`, count }));
    expect(streaks(days)).toEqual({ current: 3, longest: 3 });
    expect(streaks([...days, { day: 'd7', count: 0 }])).toEqual({ current: 0, longest: 3 });
    expect(streaks([])).toEqual({ current: 0, longest: 0 });
  });

  it('dates each player milestone by the first day it was reached', () => {
    const result = ccuMilestones([
      { day: '2026-01-01', peak: 80 },
      { day: '2026-02-01', peak: 1_500 },
      { day: '2026-03-01', peak: 900 },
    ]);
    expect(result.slice(0, 3)).toEqual([
      { threshold: 100, reachedOn: '2026-02-01' },
      { threshold: 1_000, reachedOn: '2026-02-01' },
      { threshold: 10_000, reachedOn: null },
    ]);
  });
});
