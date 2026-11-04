import type { InsightMetricDto, ReleaseImpactDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  isWatchable,
  preflight,
  preflightVerdict,
  watchUpdate,
  type PreflightInput,
} from './update-autopilot.js';

const NOW = Date.parse('2026-11-01T12:00:00Z');
const NONE = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
const audit = (daysAgo: number) => ({
  id: 'a',
  status: 'SUCCEEDED',
  findingsTotal: 0,
  finishedAt: new Date(NOW - daysAgo * 86_400_000).toISOString(),
});
const crash = (trend: InsightMetricDto['trend']) =>
  ({ metric: 'ClientCrashRate15m', recent: 1, trend }) as unknown as InsightMetricDto;

const input = (patch: Partial<PreflightInput> = {}): PreflightInput => ({
  project: { lastAudit: audit(1), openFindings: NONE },
  crashes: crash('steady'),
  runningTests: 0,
  now: NOW,
  ...patch,
});

describe('pre-flight', () => {
  it('is ready when reviewed, crashes steady and nothing running', () => {
    const checks = preflight(input());
    expect(checks.map((c) => c.state)).toEqual(['good', 'good', 'good']);
    expect(preflightVerdict(checks)).toBe('good');
  });

  it('says fix first for serious open findings', () => {
    const checks = preflight(
      input({ project: { lastAudit: audit(1), openFindings: { ...NONE, HIGH: 2 } } }),
    );
    expect(checks[0]).toMatchObject({
      state: 'fix',
      detail: expect.stringContaining('2 serious problems'),
    });
    expect(preflightVerdict(checks)).toBe('fix');
  });

  it('asks for a review when none or an old one', () => {
    expect(preflight(input({ project: { lastAudit: null, openFindings: NONE } }))[0]?.state).toBe(
      'watch',
    );
    expect(
      preflight(input({ project: { lastAudit: audit(10), openFindings: NONE } }))[0]?.detail,
    ).toContain('10 days old');
  });

  it('warns about rising crashes and a running A/B test', () => {
    const checks = preflight(input({ crashes: crash('worse'), runningTests: 1 }));
    expect(checks[1]?.state).toBe('watch');
    expect(checks[2]?.detail).toContain('1 A/B test is running');
  });

  it('stays unknown without data', () => {
    const checks = preflight(input({ crashes: null, runningTests: null }));
    expect(checks[1]?.state).toBe('unknown');
    expect(checks[2]?.state).toBe('unknown');
  });
});

describe('24-hour watch', () => {
  const released = '2026-11-01T06:00:00.000Z';
  const hourly = (before: number, after: number) =>
    Array.from({ length: 36 }, (_, i) => {
      const at = Date.parse('2026-10-31T00:00:00.000Z') + i * 3_600_000;
      return { at: new Date(at).toISOString(), avg: at >= Date.parse(released) ? after : before };
    });

  it('is early in the first hours', () => {
    const w = watchUpdate({
      releasedAt: released,
      hourly: hourly(100, 100),
      impact: null,
      now: Date.parse('2026-11-01T07:30:00Z'),
    });
    expect(w).toMatchObject({ hours: 1, verdict: 'early' });
  });

  it('compares the same hours a day earlier', () => {
    const steady = watchUpdate({
      releasedAt: released,
      hourly: hourly(100, 104),
      impact: null,
      now: NOW,
    });
    expect(steady).toMatchObject({ hours: 6, before: 100, after: 104, verdict: 'steady' });
    const drop = watchUpdate({
      releasedAt: released,
      hourly: hourly(100, 70),
      impact: null,
      now: NOW,
    });
    expect(drop.verdict).toBe('drop');
    expect(drop.advice).toContain('down 30%');
    expect(drop.advice).toContain('consider rolling back');
  });

  it('advises a rollback when crashes got worse, whatever players do', () => {
    const impact = {
      rows: [{ metric: 'ClientCrashRate15m', verdict: 'worse' }],
    } as unknown as ReleaseImpactDto;
    const w = watchUpdate({ releasedAt: released, hourly: hourly(100, 120), impact, now: NOW });
    expect(w).toMatchObject({ verdict: 'drop', crashesWorse: true });
  });

  it('says when there are no readings to compare', () => {
    expect(watchUpdate({ releasedAt: released, hourly: [], impact: null, now: NOW }).verdict).toBe(
      'no_data',
    );
  });

  it('caps at 24 hours and stops after 3 days', () => {
    expect(
      watchUpdate({ releasedAt: released, hourly: [], impact: null, now: NOW + 2 * 86_400_000 })
        .done,
    ).toBe(true);
    expect(isWatchable(released, NOW)).toBe(true);
    expect(isWatchable(released, NOW + 4 * 86_400_000)).toBe(false);
    expect(isWatchable(null, NOW)).toBe(false);
  });
});
