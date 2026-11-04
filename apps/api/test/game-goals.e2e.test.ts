import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Goal {
  id: string;
  metric: string;
  target: number;
  deadline: string;
}

const future = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe('game goals', () => {
  it('sets, lists and removes a goal, and refuses bad input', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Goal Rush',
    });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const base = `/v1/orgs/${orgId}/projects/${projectId}/goals`;

    const goal = await call(t, owner, 'POST', base, {
      metric: 'ForwardD1Retention',
      target: 0.25,
      deadline: future(60),
    });
    expect(goal.statusCode, goal.body).toBe(201);
    expect(goal.json<Goal>()).toMatchObject({ metric: 'ForwardD1Retention', target: 0.25 });

    const listed = (await call(t, owner, 'GET', base)).json<{ items: Goal[] }>().items;
    expect(listed.map((g) => g.id)).toEqual([goal.json<Goal>().id]);

    expect(
      (await call(t, owner, 'POST', base, { metric: 'Nope', target: 1, deadline: future(5) }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await call(t, owner, 'POST', base, {
          metric: 'DailyActiveUsers',
          target: 1,
          deadline: '2020-01-01',
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await call(t, owner, 'POST', base, {
          metric: 'DailyActiveUsers',
          target: 1,
          deadline: future(5),
          extra: true,
        })
      ).statusCode,
    ).toBe(400);

    const id = goal.json<Goal>().id;
    expect((await call(t, owner, 'DELETE', `${base}/${id}`)).statusCode).toBe(204);
    expect((await call(t, owner, 'DELETE', `${base}/${id}`)).statusCode).toBe(404);
  });

  it('hides a game’s goals from other studios', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const goal = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects/${projectId}/goals`, {
      metric: 'DailyActiveUsers',
      target: 500,
      deadline: future(30),
    });
    const id = goal.json<Goal>().id;

    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    for (const org of [orgId, strangerOrg]) {
      const base = `/v1/orgs/${org}/projects/${projectId}/goals`;
      expect((await call(t, stranger, 'GET', base)).statusCode, org).toBe(404);
      expect((await call(t, stranger, 'DELETE', `${base}/${id}`)).statusCode, org).toBe(404);
      expect(
        (
          await call(t, stranger, 'POST', base, {
            metric: 'DailyActiveUsers',
            target: 1,
            deadline: future(10),
          })
        ).statusCode,
        org,
      ).toBe(404);
    }
  });
});
