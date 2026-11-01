import type { AgentsService } from '@luaflow/agents';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AGENTS } from '../src/common/tokens.js';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';
import { grantBeta, setPlan } from './plans.js';

// The real plan terms (no AI_PLAN_TERMS): Individual has no shipLua-hosted AI.
let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({ AI_PLAN_TERMS: '' }, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

const UPGRADE = 'Individual doesn’t include shipLua-hosted AI';

function expectUpgrade(response: { statusCode: number; body: string; json: <T>() => T }) {
  expect(response.statusCode, response.body).toBe(402);
  expect(response.json()).toMatchObject({
    error: { code: 'plan_limit_reached', message: expect.stringContaining(UPGRADE) },
  });
  expect(response.body).toContain('your own AI');
}

const runs = (orgId: string) =>
  withTenant(t.db, orgId, (tx) => tx.agentRun.count({ where: { orgId } }));

describe('Individual without shipLua-hosted AI', () => {
  it('says so in the AI status, and refuses the assistant, chats and Agent runs', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);

    const status = await call(t, owner, 'GET', `/v1/orgs/${orgId}/ai-mode`);
    expect(status.statusCode, status.body).toBe(200);
    expect(status.json()).toMatchObject({
      plan: { id: 'FREE', name: 'Individual' },
      hostedAi: { allowed: false, reason: expect.stringContaining(UPGRADE) },
      credits: { available: 0 },
    });

    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    expectUpgrade(
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects/${projectId}/assistant/runs`, {
        task: 'UPDATE_PLAN',
      }),
    );
    expectUpgrade(
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
        text: 'Plan the update',
        model: 'demo',
      }),
    );

    // Agents can still be set up; they just don't run, and a refused run leaves no row behind.
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents`, {
      name: 'Watcher',
      template: 'STUDIO_WATCHER',
      instructions: '',
      reads: ['get_briefing'],
      canPropose: false,
      schedule: 'NONE',
    });
    expect(created.statusCode, created.body).toBe(201);
    const agentId = created.json<{ agent: { id: string } }>().agent.id;
    expectUpgrade(await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents/${agentId}/runs`));
    expect(await runs(orgId)).toBe(0);
  });

  it('pauses scheduled Agents without claiming their period, and resumes them after an upgrade', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents`, {
      name: 'Morning watcher',
      template: 'STUDIO_WATCHER',
      instructions: '',
      reads: ['get_briefing'],
      canPropose: false,
      schedule: 'DAILY',
    });
    expect(created.statusCode, created.body).toBe(201);
    const agentId = created.json<{ agent: { id: string } }>().agent.id;
    const agents = t.app.get<AgentsService>(AGENTS);

    await agents.runDueSchedules();
    expect(await runs(orgId)).toBe(0);
    const paused = await withTenant(t.db, orgId, (tx) =>
      tx.agent.findUniqueOrThrow({ where: { id: agentId } }),
    );
    // Still on, still scheduled, period unclaimed: nothing to undo after an upgrade.
    expect(paused).toMatchObject({ enabled: true, schedule: 'DAILY', lastRunAt: null });

    await setPlan(t, orgId, 'CREATOR');
    await agents.runDueSchedules();
    expect(
      await withTenant(t.db, orgId, (tx) =>
        tx.agentRun.count({ where: { orgId, trigger: 'SCHEDULE' } }),
      ),
    ).toBe(1);
  });

  it('keeps hosted AI for beta testers on Individual', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await grantBeta(t, orgId, owner.userId);
    const status = await call(t, owner, 'GET', `/v1/orgs/${orgId}/ai-mode`);
    expect(status.json()).toMatchObject({
      plan: { id: 'FREE' },
      hostedAi: { allowed: true, reason: null },
      access: { allowed: true },
    });
  });
});
