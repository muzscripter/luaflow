import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TransactionClient } from '@luaflow/db';
import { assertHistory, assertProjectRoom, planPolicy, policyFor } from './plan-policy.js';

afterEach(() => vi.unstubAllEnvs());

describe('plan limits v1', () => {
  it('bounds Free and Pro and applies validated backend overrides', () => {
    expect(planPolicy('FREE')).toMatchObject({
      messagesPerMonth: 30,
      funnelGroupsPerGame: 1,
      experimentsPerGame: 1,
      winnerAnalysis: false,
      historyDays: 14,
      model: 'claude-haiku-5-5',
    });
    expect(planPolicy('CREATOR').funnelGroupsPerGame).toBe(5);
    vi.stubEnv(
      'PLAN_POLICY_V1',
      JSON.stringify({ FREE: { name: 'Free edition', messagesPerMonth: 12 } }),
    );
    expect(planPolicy('FREE')).toMatchObject({
      name: 'Free edition',
      messagesPerMonth: 12,
      historyDays: 14,
    });
    vi.stubEnv('PLAN_POLICY_V1', '{"FREE":{"funnelGroupsPerGame":null}}');
    expect(() => planPolicy('FREE')).toThrow();
  });

  it('applies gifts and payment grace through the existing effective-plan resolver', async () => {
    const now = new Date('2026-10-29T12:00:00Z');
    const tx = {
      billingAccount: {
        findUnique: vi
          .fn()
          .mockResolvedValue({
            plan: 'CREATOR',
            status: 'PAST_DUE',
            pastDueSince: new Date('2026-10-01'),
          }),
      },
      compPlan: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ plan: 'STUDIO', until: new Date('2026-11-01'), source: 'gift' }),
      },
    };
    expect((await policyFor(tx as unknown as TransactionClient, 'org', now)).id).toBe('STUDIO');
    tx.compPlan.findUnique.mockResolvedValue(null);
    expect((await policyFor(tx as unknown as TransactionClient, 'org', now)).id).toBe('FREE');
  });

  it('locks the project before counting tenant-scoped funnels and rejects the second group', async () => {
    const sequence: string[] = [];
    const tx = {
      $queryRaw: vi.fn(async () => {
        sequence.push('lock');
        return [];
      }),
      billingAccount: { findUnique: vi.fn().mockResolvedValue(null) },
      compPlan: { findUnique: vi.fn().mockResolvedValue(null) },
      savedAnalysis: {
        count: vi.fn(async () => {
          sequence.push('count');
          return 1;
        }),
      },
    };
    await expect(
      assertProjectRoom(tx as unknown as TransactionClient, 'org', 'project', 'funnel'),
    ).rejects.toMatchObject({ code: 'plan_limit_reached' });
    expect(sequence).toEqual(['lock', 'count']);
    expect(tx.savedAnalysis.count).toHaveBeenCalledWith({
      where: { orgId: 'org', projectId: 'project', kind: 'FUNNEL', archivedAt: null },
    });
  });

  it('allows the fourteenth UTC day and refuses older history', () => {
    const now = new Date('2026-10-29T23:00:00Z');
    expect(() => assertHistory('2026-10-16', 14, now)).not.toThrow();
    expect(() => assertHistory('2026-10-15', 14, now)).toThrow('Upgrade to use');
  });
});
