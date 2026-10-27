import { describe, expect, it } from 'vitest';
import { computeDelta, deltaLabel, deltaTone, formatDelta } from './delta';

describe('computeDelta', () => {
  it('returns the change as a fraction of the previous value', () => {
    expect(computeDelta(112, 100)).toBeCloseTo(0.12);
    expect(computeDelta(90, 100)).toBeCloseTo(-0.1);
    expect(computeDelta(-5, -10)).toBeCloseTo(0.5);
  });
  it('makes no claim without an honest base', () => {
    expect(computeDelta(5, 0)).toBeNull();
    expect(computeDelta(null, 3)).toBeNull();
    expect(computeDelta(3, undefined)).toBeNull();
    expect(computeDelta(Number.NaN, 3)).toBeNull();
  });
});

describe('formatDelta', () => {
  it('signs with + and a true minus, dropping decimals above 10%', () => {
    expect(formatDelta(0.12)).toBe('+12%');
    expect(formatDelta(-0.034)).toBe('−3.4%');
    expect(formatDelta(0.0001)).toBe('0%');
    expect(formatDelta(1.5)).toBe('+150%');
  });
});

describe('deltaTone', () => {
  it('colours by whether the change is good', () => {
    expect(deltaTone(0.1, 'higher')).toBe('ok');
    expect(deltaTone(0.1, 'lower')).toBe('danger');
    expect(deltaTone(-0.1, 'lower')).toBe('ok');
    expect(deltaTone(-0.1, 'neither')).toBe('neutral');
    expect(deltaTone(0, 'higher')).toBe('neutral');
  });
});

describe('deltaLabel', () => {
  it('reads naturally for screen readers', () => {
    expect(deltaLabel(0.12, 'prior 7 days')).toBe('up 12% vs prior 7 days');
    expect(deltaLabel(-0.034)).toBe('down 3.4%');
    expect(deltaLabel(0, 'prior 28 days')).toBe('no change vs prior 28 days');
  });
});
