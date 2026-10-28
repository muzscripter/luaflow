import { describe, expect, it } from 'vitest';
import {
  percentileAt,
  percentileLayout,
  percentileTop,
  strongEndLabel,
} from './percentile';

describe('percentileTop', () => {
  it('adds headroom above the farthest mark', () => {
    expect(percentileTop({ own: 80, median: 50, strong: 90 })).toBeCloseTo(90 * 1.15);
  });

  it('falls back to 1 when every mark is zero', () => {
    expect(percentileTop({ own: 0, median: 0, strong: 0 })).toBe(1);
  });
});

describe('percentileAt', () => {
  it('clamps to the track', () => {
    expect(percentileAt(50, 100)).toBe(0.5);
    expect(percentileAt(-10, 100)).toBe(0);
    expect(percentileAt(200, 100)).toBe(1);
    expect(percentileAt(10, 0)).toBe(0);
  });
});

describe('percentileLayout', () => {
  it('marks ahead when higher is better and own clears the median', () => {
    const layout = percentileLayout({ own: 70, median: 50, strong: 90, better: 'higher' });
    expect(layout.aheadOfMedian).toBe(true);
    expect(layout.ownAt).toBeCloseTo(70 / (90 * 1.15));
    expect(layout.medianAt).toBeCloseTo(50 / (90 * 1.15));
    expect(layout.strongAt).toBeCloseTo(90 / (90 * 1.15));
  });

  it('marks ahead when lower is better and own is at or below the median', () => {
    const layout = percentileLayout({ own: 0.02, median: 0.04, strong: 0.01, better: 'lower' });
    expect(layout.aheadOfMedian).toBe(true);
  });

  it('leaves ahead unknown when own is missing', () => {
    const layout = percentileLayout({ own: null, median: 50, strong: 90 });
    expect(layout.ownAt).toBeNull();
    expect(layout.aheadOfMedian).toBeNull();
  });
});

describe('strongEndLabel', () => {
  it('names the strong end for each direction', () => {
    expect(strongEndLabel('higher')).toBe('top 10%');
    expect(strongEndLabel('lower')).toBe('best 10%');
  });
});
