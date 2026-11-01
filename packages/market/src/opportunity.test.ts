import { describe, expect, it } from 'vitest';
import { foundEarly, momentumOf, opportunityScore, type Signals } from './scoring.js';

const now = new Date('2026-10-27T12:00:00Z');
const base: Signals = {
  avg1: null,
  prior1: null,
  avg7: null,
  prior7: null,
  coverage7: 1,
  avg30: null,
  prior30: null,
  visits: null,
  visitsGain7: null,
  upVotes: null,
  downVotes: null,
  createdAt: null,
};

describe('opportunity score', () => {
  it('is null without a comparable week', () => {
    expect(opportunityScore(base, now)).toBeNull();
    expect(opportunityScore({ ...base, avg7: 500, prior7: 200, coverage7: 0.2 }, now)).toBeNull();
  });

  it('ranks a small fast-growing new game above a huge steady one', () => {
    const small = opportunityScore(
      {
        ...base,
        avg7: 900,
        prior7: 300,
        avg1: 1200,
        prior1: 800,
        createdAt: new Date('2026-09-20T00:00:00Z'),
        upVotes: 900,
        downVotes: 100,
      },
      now,
    );
    const huge = opportunityScore({ ...base, avg7: 200_000, prior7: 195_000 }, now);
    expect(small?.score).toBeGreaterThan(huge?.score ?? 0);
    expect(small?.score).toBeLessThanOrEqual(100);
  });

  it('scales by confidence', () => {
    const full = opportunityScore({ ...base, avg7: 500, prior7: 250 }, now);
    const half = opportunityScore({ ...base, avg7: 500, prior7: 250, coverage7: 0.4 }, now);
    expect(half?.score).toBeLessThan(full?.score ?? 0);
  });
});

describe('momentum', () => {
  it('classifies breakouts, declines, acceleration, emerging and established games', () => {
    expect(momentumOf({ ...base, avg7: 3000, prior7: 1000 })).toBe('breakout');
    expect(momentumOf({ ...base, avg7: 700, prior7: 1000 })).toBe('declining');
    expect(momentumOf({ ...base, avg7: 1150, prior7: 1000, avg1: 1300, prior1: 1100 })).toBe(
      'accelerating',
    );
    expect(momentumOf({ ...base, avg7: 130, prior7: 100 })).toBe('emerging');
    expect(momentumOf({ ...base, avg7: 50_000, prior7: 49_000 })).toBe('established');
    expect(momentumOf({ ...base, avg7: 12_000, prior7: 8_000 })).toBe('emerging');
    expect(momentumOf({ ...base, avg7: 500, prior7: 490 })).toBe('steady');
    expect(momentumOf({ ...base, avg7: 10, prior7: 5 })).toBeNull();
  });
});

describe('found early', () => {
  const firstSeenAt = new Date('2026-10-10T00:00:00Z');
  it('needs a small first reading and real growth since', () => {
    expect(foundEarly({ firstPlaying: 40, firstSeenAt, avg7: 600, now })).toBe(true);
    expect(foundEarly({ firstPlaying: 5000, firstSeenAt, avg7: 20_000, now })).toBe(false);
    expect(foundEarly({ firstPlaying: 40, firstSeenAt, avg7: 80, now })).toBe(false);
    expect(foundEarly({ firstPlaying: null, firstSeenAt, avg7: 600, now })).toBe(false);
    expect(foundEarly({ firstPlaying: 40, firstSeenAt: now, avg7: 600, now })).toBe(false);
  });
});

describe('day basis before a comparable week', () => {
  it('scores a game on its last day against the day before, at half confidence', () => {
    const day = opportunityScore({ ...base, coverage7: 0, avg1: 400, prior1: 200 }, now);
    expect(day).not.toBeNull();
    expect(day?.basis).toBe('24h');
    expect(day?.confidence).toBe(0.5);
    const week = opportunityScore({ ...base, avg7: 400, prior7: 200 }, now);
    expect(week?.basis).toBe('7d');
    expect(week && day && week.score > day.score).toBe(true);
    expect(opportunityScore({ ...base, coverage7: 0, avg1: 10, prior1: 5 }, now)).toBeNull();
  });

  it('gives momentum from one day only as emerging, declining or established', () => {
    expect(momentumOf({ ...base, coverage7: 0, avg1: 300, prior1: 200 })).toBe('emerging');
    expect(momentumOf({ ...base, coverage7: 0, avg1: 100, prior1: 200 })).toBe('declining');
    expect(momentumOf({ ...base, coverage7: 0, avg1: 25_000, prior1: 24_000 })).toBe('established');
    expect(momentumOf({ ...base, coverage7: 0, avg1: 210, prior1: 200 })).toBeNull();
  });
});
