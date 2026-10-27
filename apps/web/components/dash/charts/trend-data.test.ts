import { describe, expect, it } from 'vitest';
import { buildTrendRows, hasTentative } from './trend-data';

describe('buildTrendRows', () => {
  const series = [
    {
      id: 'crash',
      label: 'Crash rate',
      points: [
        { date: '2026-10-01', value: 1, status: 'Valid' },
        { date: '2026-10-02', value: 2, status: 'Valid' },
        { date: '2026-10-03', value: 3, status: 'Projected' },
      ],
    },
  ];

  it('splits settled and tentative points so the dashed segment joins the line', () => {
    const rows = buildTrendRows(series);
    expect(rows.map((r) => r.s0)).toEqual([1, 2, null]);
    expect(rows.map((r) => r.s0t)).toEqual([null, 2, 3]);
    expect(rows.map((r) => r.s0f)).toEqual([0, 0, 1]);
    expect(hasTentative(series)).toBe(true);
  });

  it('aligns the comparison series by position', () => {
    const compare = {
      id: 'prior',
      label: 'Prior period',
      points: [
        { date: '2026-09-28', value: 5 },
        { date: '2026-09-29', value: 6 },
      ],
    };
    const rows = buildTrendRows(series, compare);
    expect(rows.map((r) => r.cmp)).toEqual([5, 6, null]);
    expect(rows[0]?.cmpDate).toBe('2026-09-28');
  });
});
