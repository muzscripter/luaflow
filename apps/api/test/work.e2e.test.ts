import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, WEB_ORIGIN, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('Work API', () => {
  it('creates releases and tasks and serves the command center', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);

    const release = await call(t, owner, 'POST', `/v1/orgs/${orgId}/releases`, {
      name: 'Combat Update',
      targetDate: '2099-01-09',
    });
    expect(release.statusCode).toBe(201);
    const releaseId = release.json<{ release: { id: string } }>().release.id;

    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'Finish Yuta animations',
      releaseId,
      priority: 'HIGH',
      labels: ['animation'],
    });
    expect(created.statusCode).toBe(201);
    const task = created.json<{ task: { id: string; number: number } }>().task;
    expect(task.number).toBe(1);

    const bad = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, { title: '' });
    expect(bad.statusCode).toBe(400);
    const unknown = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'x',
      hidden: true,
    });
    expect(unknown.statusCode).toBe(400);

    const moved = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/tasks/${task.id}`, {
      status: 'IN_PROGRESS',
    });
    expect(moved.json<{ task: { status: string } }>().task.status).toBe('IN_PROGRESS');

    const comment = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks/${task.id}/comments`, {
      body: 'First pass is in the place file.',
    });
    expect(comment.statusCode).toBe(201);

    const byNumber = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks/by-number/1`);
    expect(byNumber.json<{ task: { comments: unknown[] } }>().task.comments).toHaveLength(1);

    const list = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks?status=IN_PROGRESS,TODO`);
    expect(list.json<{ items: unknown[] }>().items).toHaveLength(1);
    const badFilter = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks?status=LATER`);
    expect(badFilter.statusCode).toBe(400);

    const releases = await call(t, owner, 'GET', `/v1/orgs/${orgId}/releases`);
    expect(
      releases.json<{ items: { readiness: { total: number } }[] }>().items[0]?.readiness.total,
    ).toBe(1);

    const center = await call(t, owner, 'GET', `/v1/orgs/${orgId}/command-center?today=2026-10-26`);
    expect(center.statusCode).toBe(200);
    expect(center.json<{ counts: { open: number } }>().counts.open).toBe(1);

    const removed = await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/tasks/${task.id}`);
    expect(removed.statusCode).toBe(204);
  });

  it('keeps tasks inside their studio and needs a session', async () => {
    const a = await signup(t);
    const b = await signup(t);
    const orgA = await createOrg(t, a);
    const task = (await call(t, a, 'POST', `/v1/orgs/${orgA}/tasks`, { title: 'Private' })).json<{
      task: { id: string };
    }>().task;
    expect((await call(t, b, 'GET', `/v1/orgs/${orgA}/tasks/${task.id}`)).statusCode).toBe(404);
    const anonymous = await t.http.inject({
      method: 'GET',
      url: `/v1/orgs/${orgA}/tasks`,
      headers: { origin: WEB_ORIGIN },
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it('turns a finding into a task once', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Yugen' });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    const report = await t.http.inject({
      method: 'POST',
      url: `/v1/orgs/${orgId}/projects/${projectId}/audit-runs/upload?format=rbxlx&fileName=shop.rbxlx`,
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/octet-stream',
        cookie: owner.cookie,
        'x-csrf-token': owner.csrfToken,
      },
      payload: readFileSync(
        new URL('../../../packages/guardian/fixtures/broken-shop.rbxlx', import.meta.url),
      ),
    });
    const finding = report.json<{ findings: { id: string }[] }>().findings[0]!;
    const url = `/v1/orgs/${orgId}/projects/${projectId}/findings/${finding.id}/task`;
    const first = await call(t, owner, 'POST', url);
    expect(first.statusCode).toBe(201);
    const second = await call(t, owner, 'POST', url);
    expect(second.statusCode).toBe(200);
    expect(second.json<{ created: boolean }>().created).toBe(false);
  });
});
