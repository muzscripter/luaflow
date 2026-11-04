import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Layout {
  homePins: { kind: string; projectId?: string; metric?: string }[];
  familiarity: string | null;
  familiarityAsked: boolean;
  density: string;
  range: string | null;
}

describe('member layout', () => {
  it('keeps one member’s pins, familiarity, density and range', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Pin Rush',
    });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const url = `/v1/orgs/${orgId}/me/layout`;

    const first = (await call(t, owner, 'GET', url)).json<{ layout: Layout }>().layout;
    expect(first).toEqual({
      homePins: [],
      familiarity: null,
      familiarityAsked: false,
      density: 'roomy',
      range: null,
    });

    const pin = { kind: 'metric', projectId, metric: 'DailyActiveUsers' };
    const saved = await call(t, owner, 'PATCH', url, {
      homePins: [pin, pin],
      familiarity: 'pro',
      density: 'compact',
      range: '7d',
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json<{ layout: Layout }>().layout).toEqual({
      homePins: [pin],
      familiarity: 'pro',
      familiarityAsked: true,
      density: 'compact',
      range: '7d',
    });

    const skipped = await call(t, owner, 'PATCH', url, { familiarity: null });
    expect(skipped.json<{ layout: Layout }>().layout).toMatchObject({
      familiarity: null,
      familiarityAsked: true,
    });

    expect((await call(t, owner, 'PATCH', url, {})).statusCode).toBe(400);
    expect((await call(t, owner, 'PATCH', url, { density: 'tiny' })).statusCode).toBe(400);
  });

  it('refuses a pin on another studio’s game and keeps layouts per studio', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;

    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/me/layout`)).statusCode).toBe(404);
    const foreign = await call(t, stranger, 'PATCH', `/v1/orgs/${strangerOrg}/me/layout`, {
      homePins: [{ kind: 'metric', projectId, metric: 'DailyActiveUsers' }],
    });
    expect(foreign.statusCode).toBe(404);
  });
});
