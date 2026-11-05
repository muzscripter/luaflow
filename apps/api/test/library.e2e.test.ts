import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Item {
  kind: string;
  id: string;
  title: string;
  pinned: boolean;
}

describe('library, search, scheduled and preferences', () => {
  it('pins and remembers experiences per member, and keeps other studios out', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Pumpkin Obby',
    });
    expect(created.statusCode, created.body).toBe(201);
    const projectId = created.json<{ project: { id: string } }>().project.id;

    const empty = await call(t, owner, 'GET', `/v1/orgs/${orgId}/library`);
    expect(empty.statusCode, empty.body).toBe(200);
    expect(empty.json()).toEqual({ pinned: [], recent: [] });

    const opened = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/library/experiences/${projectId}/open`,
    );
    expect(opened.statusCode, opened.body).toBe(204);
    let library = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/library`)).json<{
      pinned: Item[];
      recent: Item[];
    }>();
    expect(library.recent).toMatchObject([{ kind: 'experience', id: projectId, pinned: false }]);

    const pinned = await call(
      t,
      owner,
      'PATCH',
      `/v1/orgs/${orgId}/library/experiences/${projectId}`,
      {
        pinned: true,
      },
    );
    expect(pinned.statusCode, pinned.body).toBe(204);
    library = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/library`)).json();
    expect(library.pinned).toMatchObject([{ kind: 'experience', title: 'Pumpkin Obby' }]);
    expect(library.recent).toEqual([]);

    // Another studio's owner cannot see or mark it.
    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/library`)).statusCode).toBe(404);
    const foreign = await call(
      t,
      stranger,
      'POST',
      `/v1/orgs/${strangerOrg}/library/experiences/${projectId}/open`,
    );
    expect(foreign.statusCode).toBe(404);
  });

  it('searches what the member can read', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Haunted Tycoon' });
    const task = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'Fix haunted door spawn',
      status: 'TODO',
    });
    expect(task.statusCode, task.body).toBe(201);

    const found = await call(t, owner, 'GET', `/v1/orgs/${orgId}/search?q=haunted`);
    expect(found.statusCode, found.body).toBe(200);
    const kinds = found.json<{ results: { kind: string }[] }>().results.map((r) => r.kind);
    expect(kinds).toEqual(['experience', 'task']);

    expect((await call(t, owner, 'GET', `/v1/orgs/${orgId}/search?q=`)).statusCode).toBe(400);
    const stranger = await signup(t);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/search?q=haunted`)).statusCode).toBe(
      404,
    );
  });

  it('lists scheduled agents with their next run', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    for (const schedule of ['DAILY', 'NONE']) {
      const agent = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents`, {
        name: `Watcher ${schedule}`,
        template: 'STUDIO_WATCHER',
        instructions: 'Keep it short.',
        reads: ['get_briefing'],
        canPropose: false,
        schedule,
      });
      expect(agent.statusCode, agent.body).toBe(201);
    }
    const scheduled = await call(t, owner, 'GET', `/v1/orgs/${orgId}/scheduled`);
    expect(scheduled.statusCode, scheduled.body).toBe(200);
    const body = scheduled.json<{
      items: { name: string; schedule: string; nextRunAt: string | null }[];
      checkEveryMinutes: number;
    }>();
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ name: 'Watcher DAILY', schedule: 'DAILY' });
    expect(body.items[0]!.nextRunAt).not.toBeNull();
    expect(body.checkEveryMinutes).toBe(5);
  });

  it('saves preferences, checks the model against the allow-list, and applies the default', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const initial = await call(t, owner, 'GET', `/v1/orgs/${orgId}/me/preferences`);
    expect(initial.statusCode, initial.body).toBe(200);
    expect(initial.json()).toMatchObject({
      preferences: {
        defaultModel: null,
        notifications: { approvals: true, weeklyDigest: false },
        emailDelivery: 'off',
      },
    });

    const unknown = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      defaultModel: 'claude-opus-9-9',
    });
    expect(unknown.statusCode).toBe(400);
    const extra = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      notifications: { sms: true },
    });
    expect(extra.statusCode).toBe(400);

    const saved = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      defaultModel: 'demo',
      notifications: { weeklyDigest: true },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({
      preferences: { defaultModel: 'demo', notifications: { approvals: true, weeklyDigest: true } },
    });
    const models = await call(t, owner, 'GET', `/v1/orgs/${orgId}/ai/models`);
    expect(models.json()).toMatchObject({ defaultModel: 'demo', serverDefaultModel: 'demo' });

    // Preferences belong to one member in one studio.
    const stranger = await signup(t);
    expect(
      (await call(t, stranger, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, { defaultModel: null }))
        .statusCode,
    ).toBe(404);
  });

  it('edits the member profile, studio title and their agent', async () => {
    // Usernames are unique across runs on the same database.
    const suffix = Math.random().toString(36).slice(2, 10);
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Tower Run' })
    ).json<{ project: { id: string } }>().project;

    const profile = await call(t, owner, 'PATCH', '/v1/auth/profile', {
      displayName: 'Muz Lead',
      username: `Muz.${suffix}`,
    });
    expect(profile.statusCode, profile.body).toBe(200);
    expect(profile.json()).toMatchObject({
      user: { displayName: 'Muz Lead', username: `muz.${suffix}` },
    });
    const other = await signup(t);
    const taken = await call(t, other, 'PATCH', '/v1/auth/profile', { username: `muz.${suffix}` });
    expect(taken.statusCode).toBe(409);
    expect(
      (await call(t, other, 'PATCH', '/v1/auth/profile', { username: 'a b' })).statusCode,
    ).toBe(400);

    const title = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/membership`, {
      title: 'Director',
    });
    expect(title.statusCode, title.body).toBe(200);
    const members = await call(t, owner, 'GET', `/v1/orgs/${orgId}/members`);
    expect(members.json()).toMatchObject({
      items: [{ title: 'Director', username: `muz.${suffix}` }],
    });
    expect(
      (await call(t, other, 'PATCH', `/v1/orgs/${orgId}/me/membership`, { title: 'Owner' }))
        .statusCode,
    ).toBe(404);

    const agent = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      agent: {
        name: 'Scout',
        instructions: 'Answer in bullet points.',
        tone: 'SCIENTIST',
        projectId: project.id,
      },
    });
    expect(agent.statusCode, agent.body).toBe(200);
    expect(agent.json()).toMatchObject({
      preferences: {
        agent: { name: 'Scout', tone: 'SCIENTIST', project: { id: project.id, name: 'Tower Run' } },
      },
    });
    const oldStyle = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      agent: { tone: 'CONCISE' },
    });
    expect(oldStyle.statusCode, oldStyle.body).toBe(200);
    expect(oldStyle.json()).toMatchObject({ preferences: { agent: { tone: 'PROFESSIONAL' } } });
    const oldDetailed = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      agent: { tone: 'DETAILED' },
    });
    expect(oldDetailed.json()).toMatchObject({ preferences: { agent: { tone: 'LEARNING' } } });
    const unknownStyle = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      agent: { tone: 'SHOUTING' },
    });
    expect(unknownStyle.statusCode).toBe(400);
    const otherOrg = await createOrg(t, other);
    const foreign = (
      await call(t, other, 'POST', `/v1/orgs/${otherOrg}/projects`, { name: 'Theirs' })
    ).json<{ project: { id: string } }>().project;
    const crossTenant = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/me/preferences`, {
      agent: { projectId: foreign.id },
    });
    expect(crossTenant.statusCode).toBe(404);
  });
});
