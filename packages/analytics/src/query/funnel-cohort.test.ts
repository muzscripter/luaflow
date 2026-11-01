import { describe, expect, it } from 'vitest';
import { MAX_FUNNEL_COHORTS, cohortGroups, cohortKey } from './funnel.js';

const at = (iso: string) => new Date(iso).getTime();

describe('funnel cohorts', () => {
  it('keys a journey by its UTC start day or the Monday of that week', () => {
    // 2026-10-28 is a Wednesday.
    expect(cohortKey(at('2026-10-28T23:59:00Z'), 'start_day')).toBe('2026-10-28');
    expect(cohortKey(at('2026-10-28T23:59:00Z'), 'start_week')).toBe('2026-10-26');
    expect(cohortKey(at('2026-10-26T00:00:00Z'), 'start_week')).toBe('2026-10-26');
    expect(cohortKey(at('2026-11-01T12:00:00Z'), 'start_week')).toBe('2026-10-26');
  });

  it('groups journeys oldest first and skips players without a first step', () => {
    const { groups, truncated } = cohortGroups(
      [
        { reached: 2, times: [at('2026-10-28T10:00:00Z'), at('2026-10-28T11:00:00Z')] },
        { reached: 1, times: [at('2026-10-27T10:00:00Z')] },
        { reached: 0, times: [] },
        { reached: 1, times: [at('2026-10-28T20:00:00Z')] },
      ],
      'start_day',
    );
    expect(truncated).toBe(false);
    expect(groups.map((g) => [g.key, g.journeys.length])).toEqual([
      ['2026-10-27', 1],
      ['2026-10-28', 2],
    ]);
  });

  it('keeps only the latest cohorts', () => {
    const start = at('2026-01-01T00:00:00Z');
    const journeys = Array.from({ length: MAX_FUNNEL_COHORTS + 5 }, (_, i) => ({
      reached: 1,
      times: [start + i * 86_400_000],
    }));
    const { groups, truncated } = cohortGroups(journeys, 'start_day');
    expect(truncated).toBe(true);
    expect(groups).toHaveLength(MAX_FUNNEL_COHORTS);
    expect(groups[0]?.key).toBe('2026-01-06');
  });
});
