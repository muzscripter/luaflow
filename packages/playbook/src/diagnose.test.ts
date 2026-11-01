import { describe, expect, it } from 'vitest';
import { checkGame, classifyQuestion, diagnose, readSignal, type MetricReading } from './index.js';

const reading = (
  metric: MetricReading['metric'],
  recent: number,
  extra: Partial<MetricReading> = {},
): MetricReading => ({
  metric,
  label: metric,
  unit: 'share',
  better: 'higher',
  recent,
  days: 14,
  median: null,
  ...extra,
});

describe('classifyQuestion', () => {
  it('reads the kind of question from plain words', () => {
    expect(classifyQuestion("why don't players come back?")).toEqual(['retention']);
    expect(classifyQuestion('my shop doesnt sell anything')).toEqual(['monetization']);
    expect(classifyQuestion('is my new update working')[0]).toBe('update');
    expect(classifyQuestion('players dropped after the update')[0]).toBe('update');
    expect(classifyQuestion('why did players drop this week')).toContain('drop');
    expect(classifyQuestion('why is our audience not shifting to console')).toContain('audience');
    expect(classifyQuestion('hello')).toEqual(['general']);
  });
});

describe('readSignal', () => {
  it('shows the arithmetic against the bar', () => {
    const check = checkGame({ metrics: [reading('ForwardD1Retention', 0.14)], answers: {} });
    const d1 = check.measured[0];
    if (!d1) throw new Error('missing');
    const read = readSignal(d1);
    expect(read.verdict).toBe('below_bar');
    expect(read.gap).toEqual({ absolute: 6, relative: 0.3 });
    expect(read.math).toContain('14.0%');
    expect(read.math).toContain('20.0%');
    expect(read.math).toContain('6.0 points short');
    expect(read.math).toContain('not a Roblox benchmark');
  });

  it('treats a lower crash rate as better', () => {
    const check = checkGame({
      metrics: [reading('ClientCrashRate15m', 3, { unit: 'percent', better: 'lower', median: 1 })],
      answers: {},
    });
    const crash = check.measured[0];
    if (!crash) throw new Error('missing');
    const read = readSignal(crash);
    expect(read.verdict).toBe('below_bar');
    expect(read.math).toContain('over the bar');
  });
});

describe('diagnose', () => {
  it('finds retention causes with math and lists what it could not measure', () => {
    const check = checkGame({
      metrics: [reading('ForwardD1Retention', 0.12), reading('ForwardD7Retention', 0.1)],
      answers: {},
    });
    const result = diagnose(check, "why don't players come back");
    expect(result.kinds).toEqual(['retention']);
    expect(result.readings.map((r) => r.metric)).toEqual([
      'ForwardD1Retention',
      'ForwardD7Retention',
    ]);
    expect(result.missing).toContain('ForwardD30Retention');
    expect(result.causes.length).toBeGreaterThan(0);
    expect(result.causes.every((c) => c.ref.startsWith('playbook:'))).toBe(true);
    expect(result.causes.some((c) => c.testable)).toBe(true);
    expect(result.checks).toContain('funnel');
    expect(result.rulesVersion).toBe(1);
  });

  it('says to fix day 1 before the shop', () => {
    const check = checkGame({
      metrics: [reading('ForwardD1Retention', 0.1), reading('PayingUsersCVR', 0.001)],
      answers: {},
    });
    const result = diagnose(check, 'my shop does not sell');
    expect(result.firstFix).toMatch(/^Day 1 comes first/);
  });

  it('leaves out ideas the game cannot use', () => {
    const answers = { 'sells-items': 'NO', 'random-items': 'NO' } as const;
    const check = checkGame({
      metrics: [reading('PayingUsersCVR', 0.001, { median: 0.02 })],
      answers,
    });
    const result = diagnose({ ...check, answers }, 'why is revenue low', ['monetization']);
    expect(result.causes.map((c) => c.entry)).not.toContain('shop-shape');
    expect(result.causes.map((c) => c.entry)).not.toContain('pity-systems');
  });

  it('is deterministic for the same input', () => {
    const check = checkGame({ metrics: [reading('ForwardD1Retention', 0.12)], answers: {} });
    expect(diagnose(check, 'why did players drop')).toEqual(
      diagnose(check, 'why did players drop'),
    );
  });
});
