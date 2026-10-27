import { randomUUID } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  signup,
  startTestApp,
  type Client,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Check {
  project: { id: string };
  stage: string;
  measured: { metric: string; ref: string; bar: { source: string } | null }[];
  ideas: { entry: string; topic: string }[];
  answers: Record<string, string>;
  suggestions: { itemId: string; answer: string; evidence: string; source: string }[];
  placeScannedAt: string | null;
  unanswered: string[];
  skipped: number;
  note: string;
}

async function invite(owner: Client, orgId: string, role: string) {
  const member = await signup(t);
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, { email: member.email, role });
  const token = lastMailToken(t, 'invitation');
  const accepted = await call(t, member, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
  return member;
}

async function experience(owner: Client, orgId: string, universeId?: string) {
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
    name: 'Garden Rush',
    ...(universeId ? { robloxUniverseId: universeId } : {}),
  });
  expect(created.statusCode, created.body).toBe(201);
  return created.json<{ project: { id: string } }>().project.id;
}

/** Links the labelled mock Roblox connection and waits for every metric to be read. */
async function withDemoAnalytics(owner: Client, orgId: string, projectId: string) {
  const orgs = await call(t, owner, 'GET', '/v1/orgs');
  const slug =
    orgs
      .json<{ items: { org: { id: string; slug: string } }[] }>()
      .items.find((item) => item.org.id === orgId)?.org.slug ?? '';
  const start = await call(t, owner, 'POST', `/v1/orgs/${orgId}/connections/roblox/oauth/start`, {
    projectId,
    returnTo: `/app/${slug}/integrations`,
  });
  expect(start.statusCode, start.body).toBe(200);
  const url = new URL(start.json<{ authorizationUrl: string }>().authorizationUrl);
  await t.http.inject({
    method: 'GET',
    url: `${url.pathname}${url.search}`,
    headers: { cookie: owner.cookie },
  });
  for (let i = 0; i < 100; i++) {
    const overview = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/insights?projectId=${projectId}`,
    );
    if (overview.json<{ availability: { state: string } }>().availability.state === 'ready') break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/insights/refresh`, { projectId });
  for (let i = 0; i < 100; i++) {
    const overview = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/insights?projectId=${projectId}`,
    );
    if (overview.json<{ metrics: { fetch: unknown }[] }>().metrics.every((m) => m.fetch)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('refresh never finished');
}

describe('playbook API', () => {
  it('starts with no data and records answers that decide which ideas fit', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await experience(owner, orgId);
    const base = `/v1/orgs/${orgId}/projects/${projectId}/playbook`;

    const first = await call(t, owner, 'GET', base);
    expect(first.statusCode, first.body).toBe(200);
    const check = first.json<Check>();
    expect(check.stage).toBe('collect_data');
    expect(check.measured).toEqual([]);
    expect(check.unanswered).toContain('random-items');
    expect(check.note).toMatch(/not data about your game/);

    const answer = (itemId: string, value: string | null) =>
      call(t, owner, 'PUT', `${base}/answers`, { itemId, answer: value });
    expect((await answer('random-items', 'NO')).statusCode).toBe(200);
    expect((await answer('first-reward-30s', 'NO')).statusCode).toBe(200);
    const after = (await answer('weekly-updates', 'NOT_A_FIT')).json<Check>();
    expect(after.answers).toEqual({
      'random-items': 'NO',
      'first-reward-30s': 'NO',
      'weekly-updates': 'NOT_A_FIT',
    });
    expect(after.unanswered).not.toContain('pity-counter');
    expect(after.unanswered).not.toContain('weekly-updates');
    expect(after.skipped).toBeGreaterThanOrEqual(4);
    expect(after.ideas.map((idea) => idea.entry)).toContain('reciprocity');
    expect(after.ideas.map((idea) => idea.entry)).not.toContain('pity-systems');

    const cleared = (await answer('first-reward-30s', null)).json<Check>();
    expect(cleared.answers['first-reward-30s']).toBeUndefined();

    expect((await answer('not-a-real-question', 'YES')).statusCode).toBe(400);
    expect((await answer('Random Items', 'YES')).statusCode).toBe(400);
    const extra = await call(t, owner, 'PUT', `${base}/answers`, {
      itemId: 'random-items',
      answer: 'YES',
      note: 'x',
    });
    expect(extra.statusCode).toBe(400);
  });

  it('compares stored demo analytics with the bars and cites them', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await experience(owner, orgId, String(Math.floor(Math.random() * 1e9) + 1));
    await withDemoAnalytics(owner, orgId, projectId);
    const check = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/${projectId}/playbook`)
    ).json<Check>();
    expect(check.stage).not.toBe('collect_data');
    const d1 = check.measured.find((m) => m.metric === 'ForwardD1Retention');
    expect(d1?.ref).toBe(`metric:${projectId}:ForwardD1Retention`);
    expect(d1?.bar).not.toBeNull();
  });

  it('lets viewers read but not answer', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await experience(owner, orgId);
    const viewer = await invite(owner, orgId, 'VIEWER');
    const base = `/v1/orgs/${orgId}/projects/${projectId}/playbook`;
    expect((await call(t, viewer, 'GET', base)).statusCode).toBe(200);
    const denied = await call(t, viewer, 'PUT', `${base}/answers`, {
      itemId: 'random-items',
      answer: 'YES',
    });
    expect(denied.statusCode).toBe(403);
  });

  it('hides the playbook check from other studios', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await experience(owner, orgId);
    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    const routes = [
      `/v1/orgs/${orgId}/projects/${projectId}/playbook`,
      // Their own studio with our game id.
      `/v1/orgs/${strangerOrg}/projects/${projectId}/playbook`,
    ];
    for (const url of routes) {
      expect((await call(t, stranger, 'GET', url)).statusCode, url).toBe(404);
      const put = await call(t, stranger, 'PUT', `${url}/answers`, {
        itemId: 'random-items',
        answer: 'YES',
      });
      expect(put.statusCode, url).toBe(404);
      const dismiss = await call(t, stranger, 'DELETE', `${url}/suggestions/random-items`);
      expect(dismiss.statusCode, url).toBe(404);
    }
    const check = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/${projectId}/playbook`)
    ).json<Check>();
    expect(check.answers).toEqual({});
  });

  it('suggests answers from the place scan and the AI, which count only once accepted', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await experience(owner, orgId);
    const base = `/v1/orgs/${orgId}/projects/${projectId}/playbook`;
    const empty = (await call(t, owner, 'GET', base)).json<Check>();
    expect(empty.suggestions).toEqual([]);
    expect(empty.placeScannedAt).toBeNull();

    // A finished scan of the place, and an answer the AI's tool suggested.
    await withTenant(t.db, orgId, async (tx) => {
      await tx.auditRun.create({
        data: {
          id: randomUUID(),
          orgId,
          projectId,
          trigger: 'MANUAL',
          status: 'SUCCEEDED',
          ruleSetVersion: 'test',
          finishedAt: new Date(),
          inventory: {
            playbook: [
              { itemId: 'sells-items', evidence: 'Calls PromptGamePassPurchase in Shop line 2' },
              { itemId: 'random-items', evidence: 'Rolls with random next to "Egg"' },
            ],
          },
        },
      });
      await tx.playbookSuggestion.create({
        data: {
          orgId,
          projectId,
          itemId: 'random-items',
          answer: 'NO',
          evidence: 'The member said there are no eggs',
          createdById: owner.userId,
        },
      });
    });
    const suggested = (await call(t, owner, 'GET', base)).json<Check>();
    expect(suggested.placeScannedAt).not.toBeNull();
    expect(suggested.answers).toEqual({});
    expect(suggested.suggestions.map((s) => [s.itemId, s.answer, s.source])).toEqual([
      ['random-items', 'NO', 'AI'],
      ['sells-items', 'YES', 'PLACE'],
    ]);

    // Accepting is answering; it settles the question and the suggestion goes.
    await call(t, owner, 'PUT', `${base}/answers`, { itemId: 'sells-items', answer: 'YES' });
    const dismissed = await call(t, owner, 'DELETE', `${base}/suggestions/random-items`);
    expect(dismissed.statusCode, dismissed.body).toBe(200);
    const after = dismissed.json<Check>();
    expect(after.answers).toEqual({ 'sells-items': 'YES' });
    // With the AI's suggestion dismissed, what the scan saw shows again.
    expect(after.suggestions.map((s) => [s.itemId, s.source])).toEqual([['random-items', 'PLACE']]);
  });
});
