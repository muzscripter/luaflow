import { describe, expect, it } from 'vitest';
import { axisTicks, formatValue } from './chart';

describe('axisTicks', () => {
  it('rounds the top to a readable step', () => {
    expect(axisTicks(1.9)).toEqual({ top: 2, ticks: [0, 0.5, 1, 1.5, 2] });
    expect(axisTicks(1650)).toEqual({ top: 2000, ticks: [0, 500, 1000, 1500, 2000] });
    expect(axisTicks(0)).toEqual({ top: 1, ticks: [0, 1] });
  });
  it('formats values', () => {
    expect(formatValue(1650.4)).toBe('1,650');
    expect(formatValue(1.234)).toBe('1.23');
  });
});
