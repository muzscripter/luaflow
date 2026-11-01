import { describe, expect, it } from 'vitest';
import { togglePin } from './member-layout';

const m = (metric: 'DailyActiveUsers' | 'DailyRevenue') =>
  ({ kind: 'metric', projectId: '00000000-0000-7000-8000-000000000001', metric }) as const;

describe('togglePin', () => {
  it('adds a new pin first and removes a pinned one', () => {
    const once = togglePin([m('DailyRevenue')], m('DailyActiveUsers'));
    expect(once).toEqual([m('DailyActiveUsers'), m('DailyRevenue')]);
    expect(togglePin(once, m('DailyRevenue'))).toEqual([m('DailyActiveUsers')]);
  });

  it('keeps at most 12 pins', () => {
    const many = Array.from(
      { length: 12 },
      (_, i) => ({ kind: 'agent', agentId: `a${i}` }) as const,
    );
    expect(togglePin(many as never, m('DailyRevenue'))).toHaveLength(12);
  });
});
