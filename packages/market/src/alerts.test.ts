import { describe, expect, it } from 'vitest';
import { alertsFor, type AlertInput } from './alerts.js';

const base: AlertInput = {
  name: 'Lava Tycoon',
  avg1: null,
  prior1: null,
  avg7: null,
  peakPlaying: null,
  peakAt: null,
  playingAtSave: 100,
  avg7AtSave: 100,
  since: new Date('2026-10-20T00:00:00Z'),
};

describe('saved game alerts', () => {
  it('flags day-over-day spikes and drops on games with real players', () => {
    expect(alertsFor({ ...base, avg1: 300, prior1: 150 }).map((a) => a.kind)).toEqual(['spike']);
    expect(alertsFor({ ...base, avg1: 50, prior1: 120 }).map((a) => a.kind)).toEqual(['drop']);
    expect(alertsFor({ ...base, avg1: 20, prior1: 10 })).toEqual([]);
  });

  it('flags new highs since the last check and milestones crossed since saving', () => {
    const peak = alertsFor({
      ...base,
      peakPlaying: 500,
      peakAt: new Date('2026-10-21T00:00:00Z'),
    });
    expect(peak.map((a) => a.kind)).toEqual(['peak']);
    expect(
      alertsFor({ ...base, peakPlaying: 500, peakAt: new Date('2026-10-19T00:00:00Z') }),
    ).toEqual([]);
    const milestone = alertsFor({ ...base, avg7: 1500, avg7AtSave: 800 });
    expect(milestone[0]?.message).toContain('1K');
  });
});
