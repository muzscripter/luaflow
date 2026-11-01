import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AgentsService } from '@luaflow/agents';
import { withTenant } from '@luaflow/db';
import { AGENTS } from '../src/common/tokens.js';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Team {
  agents: { id: string; name: string; starterRole: string | null; projectId: string | null }[];
  slots: { used: number; total: number };
}

async function proStudio(owner: Client): Promise<{ orgId: string; projectId: string }> {
  const orgId = await createOrg(t, owner);
  const now = new Date();
  await t.db.billingAccount.upsert({
    where: { orgId },
    create: {
      orgId,
      plan: 'CREATOR',
      status: 'ACTIVE',
      periodStart: now,
      periodEnd: new Date(now.getTime() + 30 * 86_400_000),
    },
    update: { plan: 'CREATOR', status: 'ACTIVE' },
  });
  const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby Rush' });
  expect(project.statusCode, project.body).toBe(201);
  return { orgId, projectId: project.json<{ project: { id: string } }>().project.id };
}

describe('Game Agents', () => {
  it('adds starter Agents inside the plan slots, once per role and game', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await proStudio(owner);
    const base = `/v1/orgs/${orgId}/agent-team`;
    const before = (await call(t, owner, 'GET', base)).json<Team>();
    expect(before.slots).toEqual({ used: 0, total: 4 });

    const added = await call(t, owner, 'POST', `${base}/starter`, {
      starterRole: 'stats_analyst',
      projectId,
    });
    expect(added.statusCode, added.body).toBe(201);
    expect(added.json<{ created: boolean }>().created).toBe(true);
    const again = await call(t, owner, 'POST', `${base}/starter`, {
      starterRole: 'stats_analyst',
      projectId,
    });
    expect(again.json<{ created: boolean }>().created).toBe(false);

    for (const role of ['structure_scout', 'retention', 'monetization']) {
      const made = await call(t, owner, 'POST', `${base}/starter`, {
        starterRole: role,
        projectId,
      });
      expect(made.statusCode, made.body).toBe(201);
    }
    const team = (await call(t, owner, 'GET', base)).json<Team>();
    expect(team.slots).toEqual({ used: 4, total: 4 });
    const stats = team.agents.find((agent) => agent.starterRole === 'stats_analyst')!;
    expect(stats).toMatchObject({ name: 'Stats analyst', projectId });

    // A second game finds every slot taken.
    const other = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Tycoon' });
    const full = await call(t, owner, 'POST', `${base}/starter`, {
      starterRole: 'retention',
      projectId: other.json<{ project: { id: string } }>().project.id,
    });
    expect(full.statusCode).toBe(402);

    const audit = await t.db.auditLog.findFirst({
      where: { orgId, action: 'agent.created', targetId: stats.id },
    });
    expect(audit).not.toBeNull();
  });

  it('gives Free no slots', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Free game',
    });
    const base = `/v1/orgs/${orgId}/agent-team`;
    expect((await call(t, owner, 'GET', base)).json<Team>().slots.total).toBe(0);
    const refused = await call(t, owner, 'POST', `${base}/starter`, {
      starterRole: 'retention',
      projectId: project.json<{ project: { id: string } }>().project.id,
    });
    expect(refused.statusCode).toBe(402);
  });

  it('shows the board and the daily plan, and keeps them inside the studio', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await proStudio(owner);
    await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-team`);
    const board = await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-team/board/${projectId}`);
    expect(board.statusCode, board.body).toBe(200);
    expect(board.json<{ items: unknown[]; plan: unknown }>()).toMatchObject({
      items: [],
      plan: null,
    });

    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${orgId}/agent-team/board/${projectId}`))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await call(t, stranger, 'POST', `/v1/orgs/${orgId}/agent-team/starter`, {
          starterRole: 'retention',
          projectId,
        })
      ).statusCode,
    ).toBe(404);
  });

  it('claims one nightly plan per game and day for Brain', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await proStudio(owner);
    await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-team`);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/agent-team/starter`, {
      starterRole: 'retention',
      projectId,
    });
    // The new Agent already ran today, so the sweep only starts Brain's plan.
    await withTenant(t.db, orgId, (tx) =>
      tx.agent.updateMany({
        where: { orgId, starterRole: 'retention' },
        data: { lastRunAt: new Date() },
      }),
    );
    const agents = t.app.get<AgentsService>(AGENTS);
    const night = new Date();
    night.setUTCHours(23, 0, 0, 0);
    await agents.runDueSchedules(night);
    await agents.runDueSchedules(night);
    const plans = await withTenant(t.db, orgId, (tx) =>
      tx.agentDailyPlan.findMany({ where: { orgId, projectId } }),
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]!.runId).not.toBeNull();
  });

  it('plans a game with no Agents yet while slots are free, so Brain can staff it', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await proStudio(owner);
    await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-team`);
    const agents = t.app.get<AgentsService>(AGENTS);
    const night = new Date();
    night.setUTCHours(23, 0, 0, 0);
    await agents.runDueSchedules(night);
    const plans = await withTenant(t.db, orgId, (tx) =>
      tx.agentDailyPlan.findMany({ where: { orgId, projectId } }),
    );
    expect(plans).toHaveLength(1);
    expect(plans[0]!.runId).not.toBeNull();
  });
});
