import { describe, expect, it } from 'vitest';
import { covers, easter, SEASONS, thanksgiving, upcomingSeasons } from './seasons.js';

describe('seasons', () => {
  it('computes the moving dates', () => {
    expect(easter(2026)).toBe('2026-04-05');
    expect(easter(2027)).toBe('2027-03-28');
    expect(thanksgiving(2026)).toBe('2026-11-26');
    expect(thanksgiving(2027)).toBe('2027-11-25');
  });

  it('lists what is coming within four weeks, nearest first', () => {
    const upcoming = upcomingSeasons('2026-10-27');
    // Thanksgiving is 30 days out, past the four-week lead.
    expect(upcoming.map((u) => [u.season.key, u.days])).toEqual([['halloween', 4]]);
    expect(upcomingSeasons('2026-12-20').map((u) => u.season.key)).toEqual([
      'christmas',
      'new_year',
    ]);
  });

  it('treats a themed name or a window over the day as planned', () => {
    const halloween = SEASONS.find((s) => s.key === 'halloween')!;
    expect(covers(halloween, '2026-10-31', { name: 'Haunted map', from: null, to: null })).toBe(
      true,
    );
    expect(
      covers(halloween, '2026-10-31', { name: 'Weekend 2x', from: '2026-10-30', to: '2026-11-01' }),
    ).toBe(true);
    expect(covers(halloween, '2026-10-31', { name: 'Ranked season', from: null, to: null })).toBe(
      false,
    );
  });
});
