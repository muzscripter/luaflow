import { ROBLOX_METRICS, SDK_METRICS } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { deltaTone } from './delta';
import { betterFromApi, goodDirection, metricFamily, METRIC_META } from './metric-meta';

describe('metric meta', () => {
  it('knows every Roblox and SDK metric', () => {
    for (const id of [...ROBLOX_METRICS, ...SDK_METRICS]) {
      expect(METRIC_META[id], id).toBeDefined();
    }
  });

  it('says down is good for crash, error and churn style metrics', () => {
    for (const id of ['ClientCrashRate15m', 'sdk.errors', 'ServerCrashCount', 'churn']) {
      expect(goodDirection(id)).toBe('lower');
    }
    expect(deltaTone(-0.2, goodDirection('ClientCrashRate15m'))).toBe('ok');
    expect(deltaTone(0.2, goodDirection('ClientCrashRate15m'))).toBe('danger');
  });

  it('says up is good for players, retention and revenue', () => {
    expect(deltaTone(0.1, goodDirection('DailyActiveUsers'))).toBe('ok');
    expect(deltaTone(-0.1, goodDirection('ForwardD1Retention'))).toBe('danger');
    expect(deltaTone(0.1, goodDirection('DailyRevenue'))).toBe('ok');
  });

  it('keeps event counts and unknown keys grey', () => {
    expect(deltaTone(0.5, goodDirection('sdk.event_count'))).toBe('neutral');
    expect(deltaTone(0.5, goodDirection('nope'))).toBe('neutral');
    expect(goodDirection('nope', 'higher')).toBe('higher');
  });

  it('groups metrics into families', () => {
    expect(metricFamily('ClientCrashRate15m')).toBe('stability');
    expect(metricFamily('ForwardD7Retention')).toBe('retention');
    expect(metricFamily('nope')).toBeUndefined();
  });

  it('maps the API neutral to neither', () => {
    expect(betterFromApi('neutral')).toBe('neither');
    expect(betterFromApi('lower')).toBe('lower');
  });
});
