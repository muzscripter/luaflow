import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

describe('member contributions', () => {
  it('counts what a member made this year and hides it from other studios', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    for (const title of ['Fix the shop', 'Ship the event']) {
      const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, { title });
      expect(created.statusCode, created.body).toBe(201);
    }

    const mine = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/members/${owner.userId}/contributions`,
    );
    expect(mine.statusCode, mine.body).toBe(200);
    const body = mine.json<{
      total: number;
      days: { day: string; count: number }[];
      byKind: Record<string, number>;
      currentStreak: number;
    }>();
    expect(body.byKind.task_created).toBe(2);
    expect(body.total).toBe(2);
    expect(body.days).toHaveLength(365);
    expect(body.days.at(-1)?.count).toBe(2);
    expect(body.currentStreak).toBe(1);

    const milestones = await call(t, owner, 'GET', `/v1/orgs/${orgId}/milestones`);
    expect(milestones.statusCode).toBe(200);
    expect(milestones.json()).toEqual({ games: [] });

    const outsider = await signup(t);
    const otherOrg = await createOrg(t, outsider);
    expect(
      (await call(t, outsider, 'GET', `/v1/orgs/${orgId}/members/${owner.userId}/contributions`))
        .statusCode,
    ).toBe(404);
    expect((await call(t, outsider, 'GET', `/v1/orgs/${orgId}/milestones`)).statusCode).toBe(404);
    // A real user who is not in the studio is not found either.
    expect(
      (await call(t, outsider, 'GET', `/v1/orgs/${otherOrg}/members/${owner.userId}/contributions`))
        .statusCode,
    ).toBe(404);
  });
});
