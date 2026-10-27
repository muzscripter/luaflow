import { describe, expect, it } from 'vitest';
import {
  assign,
  buildEligible,
  compareBuilds,
  inRollout,
  orderVariants,
  type AssignableExperiment,
} from './assignment.js';
import { srmPValue } from './stats.js';

const players = Array.from({ length: 20_000 }, (_, i) => `player-${i.toString().padStart(6, '0')}`);

function counts(experiment: AssignableExperiment) {
  const tally = new Map<string | null, number>();
  for (const p of players) {
    const v = assign(experiment, p);
    tally.set(v, (tally.get(v) ?? 0) + 1);
  }
  return tally;
}

describe('assignment', () => {
  it('splits evenly and passes its own SRM check', () => {
    const tally = counts({
      key: 'tutorial_length',
      enrollmentPercent: 100,
      variants: [
        { key: 'control', allocation: 50 },
        { key: 'short', allocation: 50 },
      ],
    });
    expect(tally.get(null) ?? 0).toBe(0);
    const observed = [tally.get('control') ?? 0, tally.get('short') ?? 0];
    expect(Math.abs((observed[0] ?? 0) / players.length - 0.5)).toBeLessThan(0.015);
    expect(srmPValue(observed, [50, 50])).toBeGreaterThan(0.001);
  });

  it('respects uneven allocation and enrollment share', () => {
    const tally = counts({
      key: 'shop_layout',
      enrollmentPercent: 40,
      variants: [
        { key: 'control', allocation: 20 },
        { key: 'a', allocation: 30 },
        { key: 'b', allocation: 50 },
      ],
    });
    const enrolled = players.length - (tally.get(null) ?? 0);
    expect(enrolled / players.length).toBeCloseTo(0.4, 1);
    const observed = ['control', 'a', 'b'].map((k) => tally.get(k) ?? 0);
    expect(srmPValue(observed, [20, 30, 50])).toBeGreaterThan(0.001);
  });

  it('is stable and independent between experiments', () => {
    const one: AssignableExperiment = {
      key: 'one',
      enrollmentPercent: 100,
      variants: [
        { key: 'control', allocation: 50 },
        { key: 'b', allocation: 50 },
      ],
    };
    const two = { ...one, key: 'two' };
    expect(assign(one, 'abc')).toBe(assign(one, 'abc'));
    let same = 0;
    for (const p of players.slice(0, 4000)) if (assign(one, p) === assign(two, p)) same++;
    expect(same / 4000).toBeGreaterThan(0.45);
    expect(same / 4000).toBeLessThan(0.55);
  });

  it('keeps enrolled players in their variant when enrollment grows', () => {
    const base = {
      key: 'grow',
      variants: [
        { key: 'control', allocation: 50 },
        { key: 'b', allocation: 50 },
      ],
    };
    for (const p of players.slice(0, 2000)) {
      const before = assign({ ...base, enrollmentPercent: 20 }, p);
      if (before !== null) expect(assign({ ...base, enrollmentPercent: 60 }, p)).toBe(before);
    }
  });

  it('rolls out by share, independently per config key', () => {
    const inside = players.filter((p) => inRollout('max_pets', p, 25)).length;
    expect(inside / players.length).toBeCloseTo(0.25, 1);
    expect(players.filter((p) => inRollout('max_pets', p, 100)).length).toBe(players.length);
  });

  it('orders variants control first, then by key', () => {
    const ordered = orderVariants([
      { key: 'b', isControl: false },
      { key: 'a', isControl: false },
      { key: 'z', isControl: true },
    ]);
    expect(ordered.map((v) => v.key)).toEqual(['z', 'a', 'b']);
  });
});

describe('build comparison', () => {
  it('compares numeric parts as numbers', () => {
    expect(compareBuilds('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareBuilds('v2.0', '2.0')).toBe(0);
    expect(compareBuilds('2.0', '2.0.1')).toBeLessThan(0);
    expect(compareBuilds('2026.10.27', '2026.9.30')).toBeGreaterThan(0);
    expect(compareBuilds('1.0.1', '1.0.rc')).toBeGreaterThan(0);
  });

  it('decides eligibility', () => {
    expect(buildEligible(null, undefined)).toBe(true);
    expect(buildEligible('1.4', undefined)).toBe(false);
    expect(buildEligible('1.4', '1.4.0')).toBe(true);
    expect(buildEligible('1.4', '1.3.9')).toBe(false);
  });
});
