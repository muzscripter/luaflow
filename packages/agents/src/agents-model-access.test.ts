import { describe, expect, it, vi } from 'vitest';
import type { DatabaseClient } from '@luaflow/db';
import type { AuditLogService } from '@luaflow/audit-log';
import type { BillingPlanId, HostedTier } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { AgentsService } from './agents.service.js';
import { ModelRoster } from './model-roster.js';
import type { AgentModel } from './model-port.js';

const { tx } = vi.hoisted(() => ({
  tx: {
    memberPreference: { findUnique: vi.fn() },
    agentStop: { findUnique: vi.fn().mockResolvedValue(null) },
    agentRun: { updateMany: vi.fn().mockResolvedValue({ count: 1 }), findFirst: vi.fn() },
    conversation: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
  },
}));
vi.mock('@luaflow/db', async (original) => ({
  ...(await original<typeof import('@luaflow/db')>()),
  withTenant: (_db: unknown, _org: string, work: (client: unknown) => unknown) => work(tx),
}));
const haiku = 'claude-haiku-5-5';
const sonnet = 'claude-sonnet-5-5';
const opus = 'claude-opus-5-5';
const ctx = { org: { id: 'org' }, membership: { userId: 'user' } } as MembershipContext;
/** The plan defaults in @luaflow/billing ai-access.ts (overridable with AI_PLAN_TERMS). */
const TIERS: Record<BillingPlanId, HostedTier[]> = {
  FREE: ['lite'],
  CREATOR: ['lite', 'plus'],
  STUDIO: ['lite', 'plus', 'max'],
  STUDIO_PRO: ['lite', 'plus', 'max'],
};

function setup(plan: BillingPlanId, unrestricted = false, fail = false) {
  const model = (id: string): AgentModel => ({
    provider: 'anthropic',
    model: id,
    isMock: false,
    step: vi.fn(),
  });
  const preferred = model(opus);
  const service = new AgentsService(
    { membership: { findUnique: vi.fn().mockResolvedValue(null) } } as unknown as DatabaseClient,
    { record: vi.fn() } as unknown as AuditLogService,
    { assertAllowed: vi.fn() },
    {
      model: preferred,
      roster: new ModelRoster(preferred, [opus, sonnet, haiku], model),
      modelAccessForOrg: () =>
        fail
          ? Promise.reject(new Error('db down'))
          : Promise.resolve({ plan, tiers: TIERS[plan], unrestricted }),
      tools: [],
      scheduler: { scheduleRun: vi.fn() },
      drafts: { listDraftsByRun: vi.fn(), listDraftsByRuns: vi.fn() },
    },
  );
  return service;
}

describe('agent model selection by plan', () => {
  it.each([
    ['FREE', [haiku]],
    ['CREATOR', [sonnet, haiku]],
    ['STUDIO', [opus, sonnet, haiku]],
    ['STUDIO_PRO', [opus, sonnet, haiku]],
  ] as const)('filters the picker and default on %s', async (plan, ids) => {
    tx.memberPreference.findUnique.mockResolvedValue({ defaultModel: opus });
    const result = await setup(plan).models(ctx);
    expect(result.models.map((m) => m.id)).toEqual(ids);
    expect(result.defaultModel).toBe(ids[0]);
    expect(result.serverDefaultModel).toBe(ids[0]);
  });
  it('keeps every model for staff and beta-tester studios on Free', async () => {
    tx.memberPreference.findUnique.mockResolvedValue({ defaultModel: opus });
    const result = await setup('FREE', true).models(ctx);
    expect(result.models.map((m) => m.id)).toEqual([opus, sonnet, haiku]);
    expect(result.defaultModel).toBe(opus);
    expect(result.planNotice).toBeNull();
  });
  it('tells the member before a saved model or conversation switches', async () => {
    tx.memberPreference.findUnique.mockResolvedValue({ defaultModel: opus });
    tx.conversation.count.mockResolvedValueOnce(2);
    const { planNotice } = await setup('FREE').models(ctx);
    expect(planNotice).toContain('Your plan includes Claude Haiku 5.5');
    expect(planNotice).toContain('your saved default (Claude Opus 5.5)');
    expect(planNotice).toContain('2 of your conversations');
    expect(planNotice).toContain('scheduled agents');
  });
  it('fails loudly instead of assuming Free when the plan cannot be read', async () => {
    await expect(setup('STUDIO', false, true).models(ctx)).rejects.toMatchObject({
      code: 'provider_unavailable',
    });
  });
  it('rejects a disallowed explicit model before creating a conversation', async () => {
    tx.conversation.create.mockClear();
    await expect(
      setup('FREE').startConversation(ctx, { text: 'Hello', model: sonnet }, {}),
    ).rejects.toMatchObject({ code: 'plan_limit_reached' });
    expect(tx.conversation.create).not.toHaveBeenCalled();
  });
  it('keeps unknown models a validation error', async () => {
    await expect(
      setup('STUDIO').startConversation(ctx, { text: 'Hello', model: 'unconfigured' }, {}),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
  it.each(['saved conversation', 'scheduled agent'])(
    'rechecks the plan for a queued %s after downgrade',
    async (kind) => {
      tx.agentRun.findFirst.mockResolvedValue({
        id: 'run',
        actorId: 'user',
        trigger: 'QUESTION',
        conversationId: kind === 'saved conversation' ? 'conversation' : null,
      });
      tx.conversation.findFirst.mockResolvedValue({ model: opus, thinkingEffort: null });
      const resolve = vi.spyOn(ModelRoster.prototype, 'modelFor');
      await setup('FREE').executeRun('org', 'run', { lastAttempt: true });
      expect(resolve).toHaveBeenLastCalledWith(haiku);
      resolve.mockRestore();
    },
  );
});
