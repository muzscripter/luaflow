import { describe, expect, it } from 'vitest';
import { healthBand, healthScore } from './health-score';
import { SCORECARD, type ScoreRow } from './scorecard';

const row = (id: string, beats: number | null, detail = ''): ScoreRow => ({
  metric: SCORECARD.find((m) => m.id === id)!,
  value: 1,
  unit: 'share',
  verdict: beats === null ? 'unknown' : 'good',
  standing: null,
  line: '',
  detail,
  beats,
  median: null,
});

describe('healthScore', () => {
  it('weights retention and crashes extra and the parts add up to the score', () => {
    const h = healthScore([
      row('ForwardD1Retention', 40),
      row('ClientCrashRate15m', 80),
      row('PayingUsersCVR', 30),
    ]);
    // (40*1.5 + 80*1.5 + 30*1) / 4 = 52.5
    expect(h.score).toBe(53);
    expect(h.band).toBe('Mixed');
    const sum = h.parts.reduce((s, p) => s + p.points, 0);
    expect(Math.abs(sum - 52.5)).toBeLessThan(0.2);
  });

  it('refuses a score from fewer than two placed numbers and says what is missing', () => {
    const h = healthScore([
      row('ForwardD1Retention', 60),
      row('ForwardD7Retention', null, 'fewer than 7 days from Roblox yet'),
    ]);
    expect(h.score).toBeNull();
    expect(h.missing).toEqual(['Came back a week later: fewer than 7 days of data']);
  });

  it('never counts Robux per paying player', () => {
    const h = healthScore([
      row('ARPPU', 99),
      row('ForwardD1Retention', 50),
      row('ForwardD7Retention', 50),
    ]);
    expect(h.parts.map((p) => p.label)).not.toContain('Robux per paying player');
    expect(h.score).toBe(50);
  });

  it('names the bands', () => {
    expect(healthBand(80)).toBe('Strong');
    expect(healthBand(60)).toBe('Healthy');
    expect(healthBand(40)).toBe('Mixed');
    expect(healthBand(10)).toBe('Struggling');
  });
});
