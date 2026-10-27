import type { QueryResultDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { computeUpdateTiming } from './update-timing.js';

const PROJECT = '0192aaaa-0000-7000-8000-000000000001';
// Tuesday 2026-10-27 12:00 UTC.
const NOW = new Date('2026-10-27T12:00:00.000Z');

function result(
  series: { key: string; points: { t: string; value: number | null }[]; total?: number }[],
  emptyReason: QueryResultDto['meta']['emptyReason'] = null,
): QueryResultDto {
  return {
    metric: {
      id: 'sdk.active_users',
      label: 'Active players',
      source: 'sdk',
      unit: 'count',
      better: 'higher',
      group: 'engagement',
      definition: '',
      needsEvent: false,
      splits: [],
    },
    series: series.map((one) => ({
      key: one.key,
      label: one.key,
      points: one.points.map((point) => ({ ...point, status: null })),
      total: one.total ?? null,
    })),
    compare: null,
    meta: { source: 'sdk', freshAt: null, tentative: false, isDemo: false, emptyReason, notes: [] },
  };
}

/** 14 days of hours: a few players all day, a Saturday 20:00 UTC rush. */
function hours(): QueryResultDto {
  const points: { t: string; value: number }[] = [];
  for (let day = 13; day <= 26; day += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      const at = new Date(Date.UTC(2026, 9, day, hour));
      const saturday = at.getUTCDay() === 6;
      const value = hour === 20 ? (saturday ? 90 : 40) : hour >= 17 ? 25 : 8;
      points.push({ t: at.toISOString(), value });
    }
  }
  return result([{ key: 'all', points }]);
}

describe('computeUpdateTiming', () => {
  it('ships on the busiest day, two hours before its busiest hour, in the main audience’s time', () => {
    const timing = computeUpdateTiming({
      projectId: PROJECT,
      now: NOW,
      hourly: hours(),
      robloxDaily: null,
      countries: result([
        { key: 'US', points: [], total: 600 },
        { key: 'GB', points: [], total: 250 },
        { key: 'other', points: [], total: 150 },
      ]),
      platforms: result([
        { key: 'mobile', points: [], total: 700 },
        { key: 'desktop', points: [], total: 300 },
      ]),
    });
    expect(timing.confidence).toBe('measured');
    expect(timing.peak).toEqual({ weekday: 6, hourUtc: 20 });
    expect(timing.recommended?.weekday).toBe(6);
    expect(timing.recommended?.hourUtc).toBe(18);
    // Saturday 31 October is more than two days away.
    expect(timing.recommended?.nextAt).toBe('2026-10-31T18:00:00.000Z');
    expect(timing.recommended?.localLabel).toBe(
      'Sat 14:00 for players in United States (New York time)',
    );
    expect(timing.countries[0]).toEqual({ key: 'US', label: 'United States', share: 0.6 });
    expect(timing.countries.at(-1)?.label).toBe('Other');
    expect(timing.platforms.map((row) => row.key)).toEqual(['mobile', 'desktop']);
    expect(timing.notes.some((note) => note.includes('ages'))).toBe(true);
  });

  it('calls a few quiet days thin, not measured', () => {
    const quiet = result([
      {
        key: 'all',
        points: [
          { t: '2026-10-25T18:00:00.000Z', value: 2 },
          { t: '2026-10-26T18:00:00.000Z', value: 1 },
        ],
      },
    ]);
    const timing = computeUpdateTiming({
      projectId: PROJECT,
      now: NOW,
      hourly: quiet,
      robloxDaily: null,
      countries: null,
      platforms: null,
    });
    expect(timing.confidence).toBe('thin');
    expect(timing.notes[0]).toMatch(/hint/);
  });

  it('falls back to Roblox weekdays and says the hour is a general default', () => {
    const days: { t: string; value: number }[] = [];
    for (let day = 1; day <= 28; day += 1) {
      const at = new Date(Date.UTC(2026, 9, day));
      days.push({ t: at.toISOString(), value: at.getUTCDay() === 0 ? 500 : 200 });
    }
    const timing = computeUpdateTiming({
      projectId: PROJECT,
      now: NOW,
      hourly: result([], 'no_sdk'),
      robloxDaily: result([{ key: 'all', points: days }]),
      countries: result([], 'no_sdk'),
      platforms: result([], 'no_sdk'),
    });
    expect(timing.confidence).toBe('none');
    expect(timing.sources.weekdays).toBe('roblox');
    expect(timing.byHourUtc).toBeNull();
    expect(timing.recommended?.weekday).toBe(0);
    expect(timing.recommended?.reason).toMatch(/general default/);
    expect(timing.countries).toEqual([]);
  });

  it('gives a labelled general default with no data at all', () => {
    const timing = computeUpdateTiming({
      projectId: PROJECT,
      now: NOW,
      hourly: null,
      robloxDaily: null,
      countries: null,
      platforms: null,
    });
    expect(timing.recommended?.weekday).toBe(6);
    expect(timing.recommended?.hourUtc).toBe(15);
    expect(timing.recommended?.reason).toMatch(/No player data yet/);
  });
});
