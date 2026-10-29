import { createHmac } from 'node:crypto';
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
  // Inline jobs, so discovery and the analytics read run inside the request's process.
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

const SECRET = 'a-webhook-secret-from-creator-hub';

async function invite(owner: Client, orgId: string, role: string) {
  const member = await signup(t);
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, { email: member.email, role });
  const token = lastMailToken(t, 'invitation');
  const accepted = await call(t, member, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
  return member;
}

/** An experience linked to the labelled mock Roblox connection, with analytics readable. */
async function connectedExperience(owner: Client, orgId: string) {
  const universeId = String(Math.floor(Math.random() * 1e9) + 1);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
    name: 'Tower Rush',
    robloxUniverseId: universeId,
  });
  const projectId = created.json<{ project: { id: string } }>().project.id;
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
    if (overview.json<{ availability: { state: string } }>().availability.state === 'ready') {
      return { projectId, universeId };
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('analytics never became readable');
}

interface Overview {
  availability: { state: string };
  isMock: boolean;
  metrics: {
    ref: string;
    metric: string;
    points: unknown[];
    recent: number | null;
    fetch: { outcome: string } | null;
  }[];
  benchmarks: { metric: string }[];
}

/** Waits for every metric to be read; benchmarks are read after the series, so wait for them too. */
async function refreshed(
  owner: Client,
  orgId: string,
  projectId: string,
  ready: (overview: Overview) => boolean = (overview) =>
    overview.metrics.every((metric) => metric.fetch),
): Promise<Overview> {
  const refresh = await call(t, owner, 'POST', `/v1/orgs/${orgId}/insights/refresh`, { projectId });
  expect(refresh.statusCode, refresh.body).toBe(202);
  for (let i = 0; i < 100; i++) {
    const overview = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/insights?projectId=${projectId}`)
    ).json<Overview>();
    if (ready(overview)) return overview;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('refresh never finished');
}

function signed(body: string, at = Math.floor(Date.now() / 1000), secret = SECRET) {
  const signature = createHmac('sha256', secret).update(`${at}.${body}`).digest('base64');
  return `t=${at},v1=${signature}`;
}

describe('insights API', () => {
  it('reads Roblox analytics into the cache and labels demo data', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const { projectId } = await connectedExperience(owner, orgId);

    const before = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/insights?projectId=${projectId}`)
    ).json<Overview>();
    expect(before.metrics.every((metric) => metric.points.length === 0)).toBe(true);

    const overview = await refreshed(
      owner,
      orgId,
      projectId,
      (o) => o.metrics.every((metric) => metric.fetch) && o.benchmarks.length > 0,
    );
    expect(overview.isMock).toBe(true);
    const dau = overview.metrics.find((metric) => metric.metric === 'DailyActiveUsers');
    expect(dau?.ref).toBe(`metric:${projectId}:DailyActiveUsers`);
    expect(dau?.points.length).toBeGreaterThan(14);
    expect(dau?.recent).not.toBeNull();
    expect(overview.benchmarks.length).toBeGreaterThan(0);

    // The acquisition mix is read after the series and benchmarks, so wait for it too.
    type Advice = {
      verdict: string;
      limits: string[];
      mix: { totalPlayers: number; groups: { group: string }[] } | null;
    };
    let advice: Advice | null = null;
    for (let i = 0; i < 100 && !advice?.mix; i++) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, 50));
      const readiness = await call(
        t,
        owner,
        'GET',
        `/v1/orgs/${orgId}/insights/ad-readiness?projectId=${projectId}`,
      );
      expect(readiness.statusCode, readiness.body).toBe(200);
      advice = readiness.json<Advice>();
    }
    // The demo adapter returns a mix led by Home recommendations.
    expect(advice?.mix?.groups[0]?.group).toBe('home');
    expect(advice?.verdict).toBe('lower_ad_spend');
    expect(advice?.limits.join(' ')).toMatch(/return on ad spend/i);
  });

  it('compares the week around a release without claiming a cause', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const { projectId } = await connectedExperience(owner, orgId);
    await refreshed(owner, orgId, projectId);
    const release = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/releases`, { name: 'Winter map', projectId })
    ).json<{ release: { id: string } }>().release;

    const unreleased = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/releases/${release.id}/impact`,
    );
    expect(unreleased.statusCode, unreleased.body).toBe(200);
    expect(unreleased.json<{ rows: unknown[] }>().rows).toEqual([]);

    await withTenant(t.db, orgId, (tx) =>
      tx.release.update({
        where: { id: release.id },
        data: { status: 'RELEASED', releasedAt: new Date(Date.now() - 9 * 86_400_000) },
      }),
    );
    const impact = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/releases/${release.id}/impact`)
    ).json<{ rows: { verdict: string; statement: string; daysBefore: number }[] }>();
    expect(impact.rows.length).toBeGreaterThan(0);
    const compared = impact.rows.filter((row) => row.verdict !== 'not_enough_data');
    expect(compared.length).toBeGreaterThan(0);
    for (const row of compared) expect(row.statement).toContain('not a cause');

    const signals = await call(t, owner, 'GET', `/v1/orgs/${orgId}/insights/signals`);
    expect(signals.statusCode, signals.body).toBe(200);
  });

  it('keeps campaign plans to what members entered and checks roles', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = project.json<{ project: { id: string } }>().project.id;

    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/campaign-plans`, {
      projectId,
      name: 'Sponsored test',
      budget: 50,
      spend: 40,
      clicks: 200,
      impressions: 10_000,
    });
    expect(created.statusCode, created.body).toBe(201);
    const plan = created.json<{
      plan: {
        id: string;
        derived: { costPerPlay: number | null; clickThroughRate: number | null };
      };
    }>().plan;
    // No plays were entered, so there is no cost per play to show.
    expect(plan.derived.costPerPlay).toBeNull();
    expect(plan.derived.clickThroughRate).toBeCloseTo(0.02);

    const updated = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/campaign-plans/${plan.id}`, {
      projectId,
      name: 'Sponsored test',
      spend: 40,
      plays: 80,
    });
    expect(
      updated.json<{ plan: { derived: { costPerPlay: number } } }>().plan.derived.costPerPlay,
    ).toBe(0.5);

    const bad = await call(t, owner, 'POST', `/v1/orgs/${orgId}/campaign-plans`, {
      projectId,
      name: 'Backwards',
      startsOn: '2026-11-10',
      endsOn: '2026-11-01',
    });
    expect(bad.statusCode).toBe(400);

    const viewer = await invite(owner, orgId, 'VIEWER');
    expect((await call(t, viewer, 'GET', `/v1/orgs/${orgId}/campaign-plans`)).statusCode).toBe(200);
    const denied = await call(t, viewer, 'POST', `/v1/orgs/${orgId}/campaign-plans`, {
      projectId,
      name: 'Nope',
    });
    expect(denied.statusCode).toBe(403);

    const removed = await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/campaign-plans/${plan.id}`);
    expect(removed.statusCode).toBe(204);
  });

  it('accepts only signed, fresh, first-time deliveries for the right experience', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const universeId = String(Math.floor(Math.random() * 1e9) + 1);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Kart',
      robloxUniverseId: universeId,
    });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    const settings = `/v1/orgs/${orgId}/projects/${projectId}/analytics-webhook`;

    expect((await call(t, owner, 'PUT', settings, { secret: 'short' })).statusCode).toBe(400);
    const saved = await call(t, owner, 'PUT', settings, { secret: SECRET });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.body).not.toContain(SECRET);
    const webhook = saved.json<{ webhook: { id: string; url: string } }>().webhook;
    const path = new URL(webhook.url).pathname;
    expect(path).toBe(`/v1/webhooks/roblox/${orgId}/${webhook.id}`);

    const deliver = (body: string, signature?: string) =>
      t.http.inject({
        method: 'POST',
        url: path,
        headers: {
          'content-type': 'application/json',
          ...(signature ? { 'roblox-signature': signature } : {}),
        },
        payload: body,
      });
    const body = JSON.stringify({
      NotificationId: 'n-1',
      EventType: 'AnalyticsAlert',
      EventTime: new Date().toISOString(),
      EventPayload: { UniverseId: Number(universeId), Metric: 'ClientCrashRate15m' },
    });

    expect((await deliver(body)).statusCode).toBe(401);
    expect(
      (await deliver(body, signed(body, undefined, 'the-wrong-secret-value'))).statusCode,
    ).toBe(401);
    expect(
      (await deliver(body, signed(body, Math.floor(Date.now() / 1000) - 3600))).statusCode,
    ).toBe(401);
    // A body changed after signing fails, even by whitespace.
    expect((await deliver(`${body} `, signed(body))).statusCode).toBe(401);

    expect((await deliver(body, signed(body))).statusCode).toBe(200);
    expect((await deliver(body, signed(body))).statusCode).toBe(200);
    const other = JSON.stringify({
      NotificationId: 'n-2',
      EventType: 'AnalyticsAlert',
      EventPayload: { UniverseId: 12345 },
    });
    expect((await deliver(other, signed(other))).statusCode).toBe(200);

    const after = (await call(t, owner, 'GET', settings)).json<{
      webhook: { recent: { outcome: string }[]; lastReceivedAt: string | null };
    }>().webhook;
    // The repeat of n-1 was not stored again.
    expect(after.recent.map((event) => event.outcome).sort()).toEqual([
      'recorded',
      'universe_mismatch',
    ]);
    expect(after.lastReceivedAt).not.toBeNull();

    const unknown = await t.http.inject({
      method: 'POST',
      url: `/v1/webhooks/roblox/${orgId}/${projectId}`,
      headers: { 'content-type': 'application/json', 'roblox-signature': signed(body) },
      payload: body,
    });
    expect(unknown.statusCode).toBe(401);

    const analyst = await invite(owner, orgId, 'ANALYST');
    expect((await call(t, analyst, 'GET', settings)).statusCode).toBe(200);
    expect((await call(t, analyst, 'PUT', settings, { secret: SECRET })).statusCode).toBe(403);
    expect((await call(t, owner, 'DELETE', settings)).statusCode).toBe(204);
    expect((await deliver(body, signed(body))).statusCode).toBe(401);
  });

  it('says per experience whether analytics can be read and what to do', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const { projectId } = await connectedExperience(owner, orgId);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'No universe yet' });
    const linked = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Not linked',
      robloxUniverseId: '42',
    });
    const linkedId = linked.json<{ project: { id: string } }>().project.id;

    const response = await call(t, owner, 'GET', `/v1/orgs/${orgId}/insights/access`);
    expect(response.statusCode, response.body).toBe(200);
    const rows = response.json<{
      items: {
        project: { id: string; name: string };
        state: string;
        owner: { kind: string } | null;
        approver: string;
        steps: string[];
        connection: { isMock: boolean } | null;
      }[];
    }>().items;
    const byId = (id: string) => rows.find((row) => row.project.id === id);
    expect(byId(projectId)).toMatchObject({
      state: 'connected',
      owner: { kind: 'user' },
      steps: [],
      connection: { isMock: true },
    });
    expect(byId(linkedId)).toMatchObject({ state: 'not_connected', owner: null });
    expect(byId(linkedId)?.steps.join(' ')).toMatch(/never asks for a Roblox password/);
    expect(rows.find((row) => row.project.name === 'No universe yet')?.state).toBe(
      'needs_universe',
    );
    expect(response.body).not.toMatch(/mock_(at|rt)_/);

    const stranger = await signup(t);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/insights/access`)).statusCode).toBe(
      404,
    );
  });

  it('suggests questions from fixed checks, such as a holiday with nothing planned', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Kart' });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    const url = `/v1/orgs/${orgId}/insights/suggestions?today=2026-10-27&projectId=${projectId}`;
    const before = await call(t, owner, 'GET', url);
    expect(before.statusCode, before.body).toBe(200);
    const items = before.json<{ items: { id: string; prompt: string }[] }>().items;
    expect(items[0]?.id).toBe('season:halloween:2026-10-31');
    expect(items[0]?.prompt).toContain('Kart');

    await call(t, owner, 'POST', `/v1/orgs/${orgId}/releases`, {
      name: 'Haunted Kart update',
      projectId,
    });
    const after = (await call(t, owner, 'GET', url)).json<{ items: { id: string }[] }>().items;
    expect(after.some((item) => item.id.startsWith('season:halloween'))).toBe(false);

    const stranger = await signup(t);
    expect((await call(t, stranger, 'GET', url)).statusCode).toBe(404);
  });

  it('stores one "Was this helpful?" answer per member and insight', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Mine' });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    const url = `/v1/orgs/${orgId}/insights/feedback`;
    const body = {
      insightId: `${projectId}:DailyActiveUsers`,
      projectId,
      metric: 'DailyActiveUsers',
    };

    const yes = await call(t, owner, 'PUT', url, { ...body, helpful: true });
    expect(yes.statusCode, yes.body).toBe(200);
    expect(yes.json()).toEqual({ helpful: true });
    const no = await call(t, owner, 'PUT', url, { ...body, helpful: false });
    expect(no.json()).toEqual({ helpful: false });
    const rows = await withTenant(t.db, orgId, (tx) =>
      tx.insightFeedback.findMany({ where: { orgId, insightKey: body.insightId } }),
    );
    expect(rows.map((r) => r.helpful)).toEqual([false]);

    expect(
      (await call(t, owner, 'PUT', url, { ...body, helpful: true, note: 'x' })).statusCode,
    ).toBe(400);
    expect(
      (await call(t, owner, 'PUT', url, { ...body, metric: 'Nope', helpful: true })).statusCode,
    ).toBe(400);
  });

  it('hides every insights route from other studios', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Mine' });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    const release = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/releases`, { name: 'Patch', projectId })
    ).json<{ release: { id: string } }>().release;
    const plan = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/campaign-plans`, { projectId, name: 'Plan' })
    ).json<{ plan: { id: string } }>().plan;

    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    const base = `/v1/orgs/${orgId}`;
    const routes: ['GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', string, unknown?][] = [
      ['GET', `${base}/insights?projectId=${projectId}`],
      ['POST', `${base}/insights/refresh`, { projectId }],
      ['GET', `${base}/insights/signals`],
      ['GET', `${base}/insights/ad-readiness?projectId=${projectId}`],
      ['GET', `${base}/releases/${release.id}/impact`],
      ['GET', `${base}/campaign-plans`],
      ['POST', `${base}/campaign-plans`, { projectId, name: 'x' }],
      ['PATCH', `${base}/campaign-plans/${plan.id}`, { projectId, name: 'x' }],
      ['DELETE', `${base}/campaign-plans/${plan.id}`],
      ['GET', `${base}/projects/${projectId}/analytics-webhook`],
      ['PUT', `${base}/projects/${projectId}/analytics-webhook`, { secret: SECRET }],
      ['DELETE', `${base}/projects/${projectId}/analytics-webhook`],
      [
        'PUT',
        `${base}/insights/feedback`,
        { insightId: 'x', projectId, metric: 'DailyActiveUsers', helpful: true },
      ],
    ];
    for (const [method, url, body] of routes) {
      const response = await call(t, stranger, method, url, body);
      expect(response.statusCode, `${method} ${url}`).toBe(404);
    }

    // The stranger's own studio cannot reach these records by id either.
    const own = `/v1/orgs/${strangerOrg}`;
    expect(
      (await call(t, stranger, 'GET', `${own}/releases/${release.id}/impact`)).statusCode,
    ).toBe(404);
    expect((await call(t, stranger, 'DELETE', `${own}/campaign-plans/${plan.id}`)).statusCode).toBe(
      404,
    );
    expect(
      (await call(t, stranger, 'GET', `${own}/insights?projectId=${projectId}`)).statusCode,
    ).toBe(404);
    const feedback = { insightId: 'x', projectId, metric: 'DailyActiveUsers', helpful: false };
    expect((await call(t, stranger, 'PUT', `${own}/insights/feedback`, feedback)).statusCode).toBe(
      404,
    );
    expect(
      (await call(t, stranger, 'POST', `${own}/campaign-plans`, { projectId, name: 'Theirs' }))
        .statusCode,
    ).toBe(400);
  });
});
