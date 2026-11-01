import { describe, expect, it } from 'vitest';
import { DEVEX_USD_PER_ROBUX, valueGame, type RevenueDay } from './valuation.js';

function days(values: number[], start = '2026-09-01'): RevenueDay[] {
  const t0 = Date.parse(`${start}T00:00:00Z`);
  return values.map((value, i) => ({
    date: new Date(t0 + i * 86_400_000).toISOString().slice(0, 10),
    value,
    status: 'Valid',
  }));
}
const repeat = (value: number, n: number) => Array.from({ length: n }, () => value);

describe('valueGame', () => {
  it('needs 21 final days in the latest four weeks', () => {
    expect(valueGame(days(repeat(1000, 20)))).toEqual({
      state: 'not_enough_data',
      daysFound: 20,
      daysNeeded: 21,
    });
    expect(valueGame([])).toMatchObject({ state: 'not_enough_data', daysFound: 0 });
  });

  it('values a flat game at a year of DevEx times the multiples', () => {
    const v = valueGame(days(repeat(1000, 28)));
    if (v.state !== 'ready') throw new Error('expected ready');
    expect(v.robuxPerMonth).toBe(30_000);
    expect(v.trend).toBeNull();
    expect(v.range.basis).toBe('flat');
    const year = 360_000 * DEVEX_USD_PER_ROBUX;
    expect(v.scenarios.find((s) => s.id === 'flat')?.usd).toBeCloseTo(year);
    expect(v.range.low).toBeCloseTo(year);
    expect(v.range.high).toBeCloseTo(year * 3);
    expect(v.window).toEqual({ from: '2026-09-01', to: '2026-09-28' });
  });

  it('projects the recent trend, capped at 20% a month', () => {
    const v = valueGame(days([...repeat(1000, 28), ...repeat(1100, 28)]));
    if (v.state !== 'ready') throw new Error('expected ready');
    expect(v.trend).toBeCloseTo(0.1);
    expect(v.range.basis).toBe('trend');
    expect(v.scenarios.map((s) => s.id)).toEqual(['shrink', 'flat', 'trend', 'grow']);
    const boom = valueGame(days([...repeat(100, 28), ...repeat(1000, 28)]));
    expect(boom.state === 'ready' && boom.trend).toBe(0.2);
  });

  it('leaves out Projected days and applies the earned share', () => {
    const rows = days(repeat(1000, 28));
    rows.push({ date: '2026-09-29', value: 999_999, status: 'Projected' });
    const v = valueGame(rows, { earnedShare: 0.7, devexRate: 0.0038, multiples: [2, 2] });
    if (v.state !== 'ready') throw new Error('expected ready');
    expect(v.window.to).toBe('2026-09-28');
    expect(v.robuxPerDay).toBeCloseTo(700);
  });
});
