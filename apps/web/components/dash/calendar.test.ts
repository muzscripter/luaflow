import { describe, expect, it } from 'vitest';
import { calendarWeeks } from './calendar';
import { heatLevel, intensity } from './heat';

describe('calendarWeeks', () => {
  it('lays days into Monday-first weeks and marks missing days as no data', () => {
    // 2026-10-01 is a Thursday.
    const weeks = calendarWeeks([
      { date: '2026-10-01', value: 3 },
      { date: '2026-10-05', value: 1 },
    ]);
    expect(weeks).toHaveLength(2);
    expect(weeks[0]?.days.slice(0, 3)).toEqual([null, null, null]);
    expect(weeks[0]?.days[3]).toEqual({ date: '2026-10-01', value: 3 });
    expect(weeks[0]?.days[4]).toEqual({ date: '2026-10-02', value: null });
    expect(weeks[0]?.month).toBe('Oct');
    expect(weeks[1]?.days[0]).toEqual({ date: '2026-10-05', value: 1 });
    expect(weeks[1]?.days[1]).toBeNull();
  });
  it('returns nothing for no data', () => {
    expect(calendarWeeks([])).toEqual([]);
  });
});

describe('heat scale', () => {
  it('clamps intensity and buckets levels', () => {
    expect(intensity(5, 0, 10)).toBe(0.5);
    expect(intensity(20, 0, 10)).toBe(1);
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(1, 10)).toBe(1);
    expect(heatLevel(10, 10)).toBe(4);
  });
});
