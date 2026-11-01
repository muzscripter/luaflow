import type { AgentsService } from '@luaflow/agents';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AGENTS } from '../src/common/tokens.js';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';
import { grantBeta } from './plans.js';

// Scheduled Agents on a plan without shipLua AI, and runs refused for credits. Two servers: the
// real plan terms with metering off (only the plan gate applies), and Individual with a hosted
// model but no credits at all (only the credit hold applies).
let real: TestApp;
let broke: TestApp;
beforeAll(async () => {
  real = await startTestApp({ AI_PLAN_TERMS: '{}', AI_METERING: 'false' }, { jobs: null });
  broke = await startTestApp(
    { AI_PLAN_TERMS: '{"FREE":{"monthlyCredits":0,"setupCredits":0,"hostedTiers":["lite"]}}' },
    { jobs: null },
  );
});
afterAll(async () => {
  await real.close();
  await broke.close();
});

async function scheduledAgent(t: TestApp, owner: Client, orgId: string): Promise<string> {
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents`, {
    name: 'Morning watcher',
    template: 'STUDIO_WATCHER',
    instructions: '',
    reads: ['get_briefing'],
    canPropose: false,
    schedule: 'DAILY',
  });
  expect(created.statusCode, created.body).toBe(201);
  return created.json<{ agent: { id: string } }>().agent.id;
}

const runs = (t: TestApp, orgId: string) =>
  withTenant(t.db, orgId, (tx) => tx.agentRun.count({ where: { orgId } }));

describe('scheduled Agents without shipLua AI', () => {
  it('pauses them without claiming the period, and resumes them once the studio has AI', async () => {
    const owner = await signup(real);
    const orgId = await createOrg(real, owner);
    const agentId = await scheduledAgent(real, owner, orgId);
    const agents = real.app.get<AgentsService>(AGENTS);

    await agents.runDueSchedules();
    expect(await runs(real, orgId)).toBe(0);
    // Still on, still scheduled, period unclaimed: nothing to undo later.
    expect(
      await withTenant(real.db, orgId, (tx) =>
        tx.agent.findUniqueOrThrow({ where: { id: agentId } }),
      ),
    ).toMatchObject({ enabled: true, schedule: 'DAILY', lastRunAt: null });
    // The Agents page reads this to show the paused notice.
    const models = await call(real, owner, 'GET', `/v1/orgs/${orgId}/ai/models`);
    expect(models.json()).toMatchObject({ models: [] });

    // Beta access brings shipLua AI back; the agent runs on the next sweep.
    await grantBeta(real, orgId, owner.userId);
    await agents.runDueSchedules();
    expect(
      await withTenant(real.db, orgId, (tx) =>
        tx.agentRun.count({ where: { orgId, agentId, trigger: 'SCHEDULE' } }),
      ),
    ).toBe(1);
  });

  it('leaves no queued run behind when the credit hold refuses a scheduled run', async () => {
    const owner = await signup(broke);
    const orgId = await createOrg(broke, owner);
    await scheduledAgent(broke, owner, orgId);

    await broke.app.get<AgentsService>(AGENTS).runDueSchedules();
    expect(await runs(broke, orgId)).toBe(0);
  });
});
