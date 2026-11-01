import { describe, expect, it } from 'vitest';
import { launchItems, launchProgress, type LaunchInputs } from './launch-prep';

const ready: LaunchInputs = {
  analyticsConnected: true,
  sdkStage: 'receiving_events',
  lastPurchaseAt: '2026-11-01T02:00:00Z',
  funnels: { total: 1, active: 1 },
  playbook: { have: 12, open: 0 },
  review: { status: 'SUCCEEDED', findings: 0 },
  nextUpdate: { name: 'Launch', targetDate: '2026-11-08' },
};

describe('launchItems', () => {
  it('marks a ready game done everywhere', () => {
    const items = launchItems(ready);
    expect(items.every((item) => item.state === 'done')).toBe(true);
    expect(launchProgress(items)).toEqual({ done: 7, total: 7 });
  });

  it('never calls unreadable data done', () => {
    const items = launchItems({
      analyticsConnected: null,
      sdkStage: null,
      lastPurchaseAt: undefined,
      funnels: null,
      playbook: null,
      review: undefined,
      nextUpdate: undefined,
    });
    expect(items.map((item) => item.state)).toEqual(Array(7).fill('unknown'));
    expect(launchProgress(items).done).toBe(0);
  });

  it('says what is missing in plain words', () => {
    const items = launchItems({
      ...ready,
      sdkStage: 'receiving_test_events',
      lastPurchaseAt: null,
      funnels: { total: 2, active: 0 },
      playbook: { have: 3, open: 4 },
      review: { status: 'SUCCEEDED', findings: 1 },
      nextUpdate: { name: 'Launch', targetDate: null },
    });
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get('sdk')?.detail).toMatch(/Only Studio test events/);
    expect(byId.get('funnel')?.detail).toMatch(/2 funnels saved, but no events/);
    expect(byId.get('playbook')?.detail).toMatch(/^4 questions still open/);
    expect(byId.get('review')?.detail).toMatch(/found 1 problem\./);
    expect(byId.get('update')?.detail).toMatch(/no target date/);
    expect(launchProgress(items)).toEqual({ done: 1, total: 7 });
  });
});
