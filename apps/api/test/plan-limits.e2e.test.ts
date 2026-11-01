import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  // The plan defaults: Free 1 game and 1 studio; Pro (CREATOR) 5 games across 3 studios.
  // Funnels and A/B tests: Free 1 per studio; Pro 5 per game (2 here, to keep the test short).
  t = await startTestApp({
    PLAN_LIMITS_OVERRIDE: '',
    PLAN_FEATURE_LIMITS: '{"CREATOR":{"funnels":{"max":2,"per":"game"}}}',
  });
});
afterAll(async () => {
  await t.close();
});

describe('plan limits on games and studios', () => {
  it('lets a Free account add one game and one studio, then asks to upgrade', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const first = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'One' });
    expect(first.statusCode).toBe(201);
    const second = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Two' });
    expect(second.statusCode).toBe(402);
    expect(second.json()).toMatchObject({
      error: {
        code: 'plan_limit_reached',
        message: 'Upgrade to add more games. Your Individual plan includes 1 game.',
      },
    });
    const studio = await call(t, owner, 'POST', '/v1/orgs', {
      name: 'Second studio',
      slug: `second-${Date.now()}`,
    });
    expect(studio.json()).toMatchObject({
      error: {
        code: 'plan_limit_reached',
        message: expect.stringContaining('Upgrade to add more studios'),
      },
    });
  });

  it('lets a Pro account add five games across its studios', async () => {
    const owner = await signup(t);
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
    for (const name of ['A', 'B', 'C', 'D', 'E']) {
      const added = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name });
      expect(added.statusCode).toBe(201);
    }
    const sixth = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'F' });
    expect(sixth.json()).toMatchObject({
      error: { message: 'Upgrade to add more games. Your Pro plan includes 5 games.' },
    });
  });
});

const funnel = (name: string) => ({
  kind: 'FUNNEL',
  name,
  definition: {
    steps: [
      { category: 'funnel', name: 'Tutorial:Start' },
      { category: 'funnel', name: 'Tutorial:Finish' },
    ],
  },
  visibility: 'STUDIO',
});
const test = (key: string) => ({
  key,
  name: `Test ${key}`,
  primaryMetric: 'd1_retention',
  variants: [
    { key: 'control', name: 'Control', isControl: true, allocation: 50, value: 10 },
    { key: 'short', name: 'Short', isControl: false, allocation: 50, value: 5 },
  ],
});

async function freeStudioWithGame() {
  const owner = await signup(t);
  const orgId = await createOrg(t, owner);
  const game = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Game' });
  expect(game.statusCode, game.body).toBe(201);
  const projectId = game.json<{ project: { id: string } }>().project.id;
  return { owner, orgId, projectId, base: `/v1/orgs/${orgId}/projects/${projectId}` };
}

describe('plan limits on funnels and A/B tests', () => {
  it('lets Free save one funnel and one A/B test, then asks to upgrade in one line', async () => {
    const { owner, base } = await freeStudioWithGame();
    const one = await call(t, owner, 'POST', `${base}/analytics/saved`, funnel('One'));
    expect(one.statusCode, one.body).toBe(201);
    const second = await call(t, owner, 'POST', `${base}/analytics/saved`, funnel('Two'));
    expect(second.statusCode).toBe(402);
    expect(second.json()).toMatchObject({
      error: {
        code: 'plan_limit_reached',
        message: expect.stringMatching(
          /^You've used your 1 funnel on Individual\. Upgrade to Pro for 2 funnels per game/,
        ),
      },
    });

    const firstTest = await call(t, owner, 'POST', `${base}/experiments`, test('TutorialA'));
    expect(firstTest.statusCode, firstTest.body).toBe(201);
    const another = await call(t, owner, 'POST', `${base}/experiments`, test('TutorialB'));
    expect(another.statusCode).toBe(402);
    expect(another.json<{ error: { message: string } }>().error.message).toMatch(
      /^You've used your 1 A\/B test on Individual\. Tests drafted in Studio count too; AI suggestions count only once you accept one\. Upgrade to Pro for 5 A\/B tests per game/,
    );

    // Everything else keeps working: other saved analyses, reading what exists.
    const chart = await call(t, owner, 'POST', `${base}/analytics/saved`, {
      ...funnel('Not a funnel'),
      kind: 'QUERY',
      definition: { metric: 'sdk.active_users', from: '2026-10-01', to: '2026-10-07' },
    });
    expect([201, 400]).toContain(chart.statusCode);
    expect(chart.statusCode).not.toBe(402);
    expect((await call(t, owner, 'GET', `${base}/experiments`)).statusCode).toBe(200);
  });

  it('counts Pro funnels per game', async () => {
    const owner = await signup(t);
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
    const games = [];
    for (const name of ['A', 'B']) {
      const game = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name });
      games.push(
        `/v1/orgs/${orgId}/projects/${game.json<{ project: { id: string } }>().project.id}`,
      );
    }
    const [a, b] = games as [string, string];
    for (const name of ['1', '2']) {
      expect((await call(t, owner, 'POST', `${a}/analytics/saved`, funnel(name))).statusCode).toBe(
        201,
      );
    }
    expect((await call(t, owner, 'POST', `${a}/analytics/saved`, funnel('3'))).statusCode).toBe(
      402,
    );
    // Another game has its own room.
    expect((await call(t, owner, 'POST', `${b}/analytics/saved`, funnel('1'))).statusCode).toBe(
      201,
    );
  });
});
