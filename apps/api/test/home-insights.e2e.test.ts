import { withTenant } from '@luaflow/db';
import { HomeInsightsService } from '@luaflow/health';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Insights {
  day: string | null;
  cards: {
    id: string;
    key: string;
    title: string;
    helpful: boolean | null;
    source: string;
    facts: { valueText: string | null; change: number | null };
    evidencePath: string;
  }[];
}

const DAY_MS = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);

/** A studio with one game whose daily players fell by a fifth, and today's cards written. */
async function studioWithCards(owner: Client) {
  const orgId = await createOrg(t, owner);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
  const projectId = created.json<{ project: { id: string } }>().project.id;
  const start = Date.parse(`${today()}T00:00:00Z`) - 14 * DAY_MS;
  await withTenant(t.db, orgId, (tx) =>
    tx.metricObservation.createMany({
      data: Array.from({ length: 14 }, (_, i) => ({
        id: uuidv7(),
        orgId,
        projectId,
        metric: 'DailyActiveUsers',
        granularity: 'OneDay',
        breakdown: '',
        bucketTime: new Date(start + i * DAY_MS),
        value: i < 7 ? 1000 : 800,
        status: 'Valid',
        fetchedAt: new Date(),
      })),
    }),
  );
  // The worker's job, run here without a model: template words.
  const worker = new HomeInsightsService(
    t.db,
    { assertAllowed: () => Promise.reject(new Error('not used')) },
    { writer: null, dailyTokens: 0, maxOutputTokens: 0 },
  );
  expect(await worker.runDaily(orgId, today())).toMatchObject({ status: 'stored', cards: 1 });
  return { orgId, projectId };
}

describe("today's insights on Home", () => {
  it('lists, rates and dismisses the day’s cards', async () => {
    const owner = await signup(t);
    const { orgId, projectId } = await studioWithCards(owner);
    const base = `/v1/orgs/${orgId}/home-insights`;

    const listed = await call(t, owner, 'GET', base);
    expect(listed.statusCode, listed.body).toBe(200);
    const body = listed.json<Insights>();
    expect(body.day).toBe(today());
    expect(body.cards).toHaveLength(1);
    const card = body.cards[0]!;
    expect(card).toMatchObject({
      key: `metric:${projectId}:DailyActiveUsers`,
      source: 'template',
      title: 'Daily active users down this week',
      facts: { valueText: '800', change: -0.2 },
      evidencePath: `/experiences/${projectId}/engagement`,
    });

    const rated = await call(t, owner, 'PUT', `${base}/${card.id}/feedback`, { helpful: false });
    expect(rated.statusCode, rated.body).toBe(200);
    expect(
      (await call(t, owner, 'PUT', `${base}/${card.id}/feedback`, { helpful: 1 })).statusCode,
    ).toBe(400);
    expect(
      (await call(t, owner, 'PUT', `${base}/${card.id}/feedback`, { helpful: true, x: 1 }))
        .statusCode,
    ).toBe(400);
    expect((await call(t, owner, 'GET', base)).json<Insights>().cards[0]?.helpful).toBe(false);

    expect((await call(t, owner, 'POST', `${base}/${card.id}/dismiss`, {})).statusCode).toBe(204);
    expect((await call(t, owner, 'GET', base)).json<Insights>().cards).toEqual([]);
    expect((await call(t, null, 'GET', base)).statusCode).toBe(401);
  });

  it('answers an empty list before the first run', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const listed = await call(t, owner, 'GET', `/v1/orgs/${orgId}/home-insights`);
    expect(listed.json<Insights>()).toEqual({ day: null, cards: [] });
  });

  it('hides one studio’s cards from another (404)', async () => {
    const owner = await signup(t);
    const { orgId } = await studioWithCards(owner);
    const card = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/home-insights`)).json<Insights>()
      .cards[0]!;

    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/home-insights`)).statusCode).toBe(
      404,
    );
    for (const org of [orgId, strangerOrg]) {
      const base = `/v1/orgs/${org}/home-insights/${card.id}`;
      expect(
        (await call(t, stranger, 'PUT', `${base}/feedback`, { helpful: true })).statusCode,
        org,
      ).toBe(404);
      expect((await call(t, stranger, 'POST', `${base}/dismiss`, {})).statusCode, org).toBe(404);
    }
    const own = await call(t, stranger, 'GET', `/v1/orgs/${strangerOrg}/home-insights`);
    expect(own.json<Insights>().cards).toEqual([]);
    // The owner's card is untouched.
    const still = await call(t, owner, 'GET', `/v1/orgs/${orgId}/home-insights`);
    expect(still.json<Insights>().cards.map((c) => [c.id, c.helpful])).toEqual([[card.id, null]]);
  });
});
