import { randomBytes, randomUUID } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  WEB_ORIGIN,
  call,
  createOrg,
  signup,
  startTestApp,
  type Client,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function experience(owner: Client, plan: 'FREE' | 'STUDIO' = 'STUDIO') {
  const orgId = await createOrg(t, owner);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
  expect(created.statusCode, created.body).toBe(201);
  const projectId = created.json<{ project: { id: string } }>().project.id;
  if (plan !== 'FREE') {
    await withTenant(t.db, orgId, (tx) =>
      tx.billingAccount.upsert({
        where: { orgId },
        update: { plan: plan, status: 'ACTIVE' },
        create: {
          orgId,
          plan: plan,
          status: 'ACTIVE',
          periodStart: new Date(),
          periodEnd: new Date(Date.now() + 30 * 86400000),
        },
      }),
    );
  }
  return { orgId, projectId, base: `/v1/orgs/${orgId}/projects/${projectId}/analytics` };
}

/** Two players on 2026-10-10, one purchase; written the way the ingest pipeline stores them. */
async function seed(orgId: string, projectId: string) {
  const players = [randomUUID().replace(/-/g, ''), randomUUID().replace(/-/g, '')];
  await withTenant(t.db, orgId, async (tx) => {
    await tx.analyticsSettings.create({
      data: {
        orgId,
        projectId,
        playerSalt: randomBytes(32),
        firstEventAt: new Date('2026-10-10T10:00:00Z'),
        lastEventAt: new Date('2026-10-10T11:00:00Z'),
      },
    });
    await tx.analyticsEvent.createMany({
      data: players.flatMap((playerKey, i) => [
        {
          id: uuidv7(),
          orgId,
          projectId,
          environment: 'LIVE' as const,
          eventKey: randomUUID(),
          category: 'session_start',
          name: 'Session',
          playerKey,
          occurredAt: new Date(`2026-10-10T1${i}:00:00Z`),
          platform: 'PC',
        },
        ...(i === 0
          ? [
              {
                id: uuidv7(),
                orgId,
                projectId,
                environment: 'LIVE' as const,
                eventKey: randomUUID(),
                category: 'purchase',
                name: 'GamePass:42',
                playerKey,
                value: 80,
                occurredAt: new Date('2026-10-10T10:30:00Z'),
              },
            ]
          : []),
      ]),
    });
  });
}

const query = { metric: 'sdk.active_users', from: '2026-10-10', to: '2026-10-11' };

describe('analytics query API', () => {
  it('refuses history outside the Free window with an upgrade message', async () => {
    const owner = await signup(t);
    const { base } = await experience(owner, 'FREE');
    const result = await call(t, owner, 'POST', `${base}/query`, query);
    expect(result.statusCode).toBe(402);
    expect(result.json()).toMatchObject({
      error: { code: 'plan_limit_reached', message: expect.stringContaining('Upgrade to use') },
    });
  });

  it('allows the default fourteen completed UTC days on Free', async () => {
    const owner = await signup(t);
    const { base } = await experience(owner, 'FREE');
    const date = new Date();
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - 14);
    const from = date.toISOString().slice(0, 10);
    date.setUTCDate(date.getUTCDate() + 13);
    const result = await call(t, owner, 'POST', `${base}/query`, {
      ...query,
      from,
      to: date.toISOString().slice(0, 10),
    });
    expect(result.statusCode, result.body).toBe(200);
  });

  it('needs a session', async () => {
    const owner = await signup(t);
    const { base } = await experience(owner);
    const anonymous = await t.http.inject({ method: 'GET', url: `${base}/metrics` });
    expect(anonymous.statusCode).toBe(401);
    const unsafe = await t.http.inject({
      method: 'POST',
      url: `${base}/query`,
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json', cookie: owner.cookie },
      payload: query,
    });
    expect(unsafe.statusCode).toBe(403);
  });

  it('answers queries, products, saved items, dashboards and anomalies for members', async () => {
    const owner = await signup(t);
    const { orgId, projectId, base } = await experience(owner);
    await seed(orgId, projectId);

    const metrics = await call(t, owner, 'GET', `${base}/metrics`);
    expect(metrics.statusCode).toBe(200);
    expect(metrics.json<{ items: { id: string }[] }>().items.map((m) => m.id)).toContain(
      'DailyActiveUsers',
    );

    const result = await call(t, owner, 'POST', `${base}/query`, query);
    expect(result.statusCode, result.body).toBe(200);
    const body = result.json<{
      series: { points: { value: number }[]; total: number }[];
      meta: { source: string; emptyReason: string | null };
    }>();
    expect(body.series[0]?.points.map((p) => p.value)).toEqual([2, 0]);
    expect(body.meta).toMatchObject({ source: 'sdk', emptyReason: null });

    const invalid = await call(t, owner, 'POST', `${base}/query`, { ...query, sql: 'DROP' });
    expect(invalid.statusCode).toBe(400);

    const products = await call(t, owner, 'GET', `${base}/products?from=2026-10-10&to=2026-10-11`);
    expect(products.statusCode, products.body).toBe(200);
    expect(products.json<{ totals: { robux: number } }>().totals.robux).toBe(80);

    const realtime = await call(t, owner, 'GET', `${base}/realtime?environment=TEST`);
    expect(realtime.statusCode, realtime.body).toBe(200);
    expect(realtime.json<{ environment: string }>().environment).toBe('TEST');

    const funnel = await call(t, owner, 'POST', `${base}/funnels/query`, {
      from: '2026-10-10',
      to: '2026-10-11',
      definition: {
        steps: [
          { category: 'session_start', name: 'Session' },
          { category: 'purchase', name: 'GamePass:*' },
        ],
      },
    });
    expect(funnel.statusCode, funnel.body).toBe(200);
    expect(
      funnel
        .json<{ groups: { steps: { users: number }[] }[] }>()
        .groups[0]?.steps.map((s) => s.users),
    ).toEqual([2, 1]);

    const saved = await call(t, owner, 'POST', `${base}/saved`, {
      kind: 'QUERY',
      name: 'DAU',
      definition: query,
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const analysisId = saved.json<{ analysis: { id: string } }>().analysis.id;
    const listed = await call(t, owner, 'GET', `${base}/saved`);
    expect(listed.json<{ items: { id: string }[] }>().items.map((i) => i.id)).toEqual([analysisId]);
    expect((await call(t, owner, 'DELETE', `${base}/saved/${analysisId}`)).statusCode).toBe(204);

    const dashboards = await call(t, owner, 'GET', `${base}/dashboards`);
    expect(dashboards.statusCode).toBe(200);
    const builtIn = dashboards.json<{ items: { id: string; predefined: boolean }[] }>().items;
    expect(builtIn.filter((d) => d.predefined)).toHaveLength(4);
    const readOnly = await call(t, owner, 'PUT', `${base}/dashboards/${builtIn[0]?.id}`, {
      name: 'Mine',
      widgets: [],
    });
    expect(readOnly.statusCode).toBe(409);

    const anomalies = await call(t, owner, 'GET', `${base}/anomalies?status=OPEN`);
    expect(anomalies.statusCode).toBe(200);
    expect(anomalies.json<{ items: unknown[] }>().items).toEqual([]);
  });

  it('filters SDK metrics to a segment', async () => {
    const owner = await signup(t);
    const { orgId, projectId, base } = await experience(owner);
    await seed(orgId, projectId);
    const keys = await withTenant(t.db, orgId, async (tx) => {
      const rows = await tx.analyticsEvent.findMany({
        where: { orgId, projectId, category: 'session_start' },
        select: { playerKey: true },
      });
      const payer = await tx.analyticsEvent.findFirstOrThrow({
        where: { orgId, projectId, category: 'purchase' },
        select: { playerKey: true },
      });
      await tx.analyticsPlayer.createMany({
        data: rows.map((r) => ({
          orgId,
          projectId,
          playerKey: r.playerKey!,
          firstSeenAt: new Date('2026-10-10T10:00:00Z'),
          lastSeenAt: new Date(),
          robuxSpent: r.playerKey === payer.playerKey ? 80 : 0,
          purchases: r.playerKey === payer.playerKey ? 1 : 0,
        })),
      });
      return rows.length;
    });
    expect(keys).toBe(2);
    const segment = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/projects/${projectId}/segments`,
      {
        name: 'Payers',
        definition: {
          type: 'group',
          op: 'and',
          conditions: [{ type: 'condition', field: 'is_payer', operator: 'eq', value: true }],
        },
      },
    );
    expect(segment.statusCode, segment.body).toBe(201);
    const segmentId = segment.json<{ segment: { id: string } }>().segment.id;
    const filtered = await call(t, owner, 'POST', `${base}/query`, { ...query, segmentId });
    expect(filtered.statusCode, filtered.body).toBe(200);
    expect(
      filtered
        .json<{ series: { points: { value: number }[] }[] }>()
        .series[0]?.points.map((p) => p.value),
    ).toEqual([1, 0]);
    const unknown = await call(t, owner, 'POST', `${base}/query`, {
      ...query,
      segmentId: uuidv7(),
    });
    expect(unknown.statusCode).toBe(404);

    // The update planner's timing: seeded data is weeks old, so no hours, a labelled default.
    const timing = await call(t, owner, 'GET', `${base}/update-timing`);
    expect(timing.statusCode, timing.body).toBe(200);
    const plan = timing.json<{
      projectId: string;
      confidence: string;
      recommended: { reason: string } | null;
      notes: string[];
    }>();
    expect(plan.projectId).toBe(projectId);
    expect(plan.confidence).toBe('none');
    expect(plan.recommended?.reason).toBeTruthy();
    expect(plan.notes.join(' ')).toContain('ages');
  });

  it('returns 404 to other studios, even for their own org with this experience', async () => {
    const owner = await signup(t);
    const { orgId, projectId, base } = await experience(owner);
    await seed(orgId, projectId);

    const outsider = await signup(t);
    const otherOrg = await createOrg(t, outsider);
    expect((await call(t, outsider, 'GET', `${base}/metrics`)).statusCode).toBe(404);
    expect((await call(t, outsider, 'POST', `${base}/query`, query)).statusCode).toBe(404);
    const crossed = `/v1/orgs/${otherOrg}/projects/${projectId}/analytics`;
    expect((await call(t, outsider, 'POST', `${crossed}/query`, query)).statusCode).toBe(404);
    expect((await call(t, outsider, 'GET', `${crossed}/dashboards`)).statusCode).toBe(404);
    expect((await call(t, outsider, 'GET', `${base}/update-timing`)).statusCode).toBe(404);
    expect((await call(t, outsider, 'GET', `${crossed}/update-timing`)).statusCode).toBe(404);
    expect(
      (await call(t, outsider, 'GET', `${crossed}/products?from=2026-10-10&to=2026-10-11`))
        .statusCode,
    ).toBe(404);
    expect(
      (await call(t, outsider, 'PATCH', `${crossed}/anomalies/${uuidv7()}`, { status: 'RESOLVED' }))
        .statusCode,
    ).toBe(404);
  });
});
