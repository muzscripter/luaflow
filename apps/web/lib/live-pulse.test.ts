import type { ReleaseImpactDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { buildPulse, latestShipped, sinceUpdate } from './live-pulse.js';

const hours = (n: number, start = '2026-10-31T00:00:00.000Z') =>
  Array.from({ length: n }, (_, i) => ({
    at: new Date(Date.parse(start) + i * 3_600_000).toISOString(),
    avg: 100 + i,
  }));

describe('buildPulse', () => {
  it('uses hourly readings and snaps an update to the nearest hour', () => {
    const pulse = buildPulse({
      hourly: hours(6),
      daily: [],
      now: null,
      releases: [{ name: 'Halloween', releasedAt: '2026-10-31T02:20:00.000Z' }],
      robloxUpdates: [],
    });
    expect(pulse.grain).toBe('hour');
    expect(pulse.points).toHaveLength(6);
    expect(pulse.markers).toEqual([{ x: '2026-10-31T02:00:00.000Z', label: 'Halloween' }]);
  });

  it('drops updates outside the chart and duplicate marks on one point', () => {
    const pulse = buildPulse({
      hourly: hours(3),
      daily: [],
      now: null,
      releases: [
        { name: 'Old', releasedAt: '2026-09-01T00:00:00.000Z' },
        { name: 'Unshipped', releasedAt: null },
      ],
      robloxUpdates: ['2026-10-31T01:05:00.000Z', '2026-10-31T00:55:00.000Z'],
    });
    expect(pulse.markers).toEqual([{ x: '2026-10-31T01:00:00.000Z', label: 'Roblox update' }]);
  });

  it('falls back to daily averages and appends the live count when newer', () => {
    const pulse = buildPulse({
      hourly: [],
      daily: [
        { day: '2026-10-30', avg: 50.4 },
        { day: '2026-10-31', avg: 60.6 },
      ],
      now: { at: '2026-11-01T08:00:00.000Z', playing: 70 },
      releases: [],
      robloxUpdates: [],
    });
    expect(pulse.grain).toBe('day');
    expect(pulse.points.map((p) => p.value)).toEqual([50, 61, 70]);
  });
});

describe('since update', () => {
  const impact = (rows: object[], unavailable: string | null = null) =>
    ({
      release: { id: 'r', name: 'Pets update', releasedAt: null },
      project: null,
      unavailable,
      windowDays: 7,
      isMock: false,
      rows,
    }) as unknown as ReleaseImpactDto;

  it('reports D1 in points', () => {
    expect(
      sinceUpdate(
        impact([
          {
            metric: 'ForwardD1Retention',
            unit: 'share',
            before: 0.18,
            after: 0.21,
            change: 0.16,
            verdict: 'better',
          },
        ]),
      ),
    ).toEqual({ text: 'Since “Pets update”: D1 +3 pts', tone: 'good' });
  });

  it('skips thin data and falls through to players in percent', () => {
    expect(
      sinceUpdate(
        impact([
          {
            metric: 'ForwardD1Retention',
            unit: 'share',
            before: null,
            after: 0.2,
            change: null,
            verdict: 'not_enough_data',
          },
          {
            metric: 'DailyActiveUsers',
            unit: 'count',
            before: 1000,
            after: 900,
            change: -0.1,
            verdict: 'worse',
          },
        ]),
      ),
    ).toEqual({ text: 'Since “Pets update”: Players a day −10%', tone: 'bad' });
  });

  it('says nothing when the comparison is unavailable', () => {
    expect(sinceUpdate(impact([], 'Not shipped yet'))).toBeNull();
    expect(sinceUpdate(undefined)).toBeNull();
  });

  it('picks the newest shipped release', () => {
    expect(
      latestShipped([
        { id: 'a', releasedAt: '2026-10-01T00:00:00Z' },
        { id: 'b', releasedAt: null },
        { id: 'c', releasedAt: '2026-10-20T00:00:00Z' },
      ])?.id,
    ).toBe('c');
  });
});
