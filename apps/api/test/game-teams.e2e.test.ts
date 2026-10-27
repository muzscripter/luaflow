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
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function join(owner: Client, orgId: string, role: string): Promise<Client> {
  const member = await signup(t);
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, { email: member.email, role });
  const accepted = await call(t, member, 'POST', '/v1/invitations/accept', {
    token: lastMailToken(t, 'invitation', member.email),
  });
  expect(accepted.statusCode, accepted.body).toBe(200);
  return member;
}

async function game(owner: Client, orgId: string, name: string): Promise<string> {
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name });
  expect(created.statusCode, created.body).toBe(201);
  return created.json<{ project: { id: string } }>().project.id;
}

describe('Game teams', () => {
  it('limits a member to their games everywhere', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const obby = await game(owner, orgId, 'Mega Obby');
    const tycoon = await game(owner, orgId, 'Jungle Tycoon');
    const dev = await join(owner, orgId, 'DEVELOPER');

    const hiddenTask = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'Tycoon secret',
      projectId: tycoon,
    });
    expect(hiddenTask.statusCode, hiddenTask.body).toBe(201);
    const hidden = hiddenTask.json<{ task: { id: string; number: number } }>().task;
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, { title: 'Obby fix', projectId: obby });
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, { title: 'Studio chore' });

    // Before any limit the developer sees both games.
    const before = await call(t, dev, 'GET', `/v1/orgs/${orgId}/projects`);
    expect(before.json<{ items: unknown[] }>().items).toHaveLength(2);

    // Only owners and admins set limits; agents and developers cannot.
    const denied = await call(t, dev, 'PUT', `/v1/orgs/${orgId}/game-access/${owner.userId}`, {
      limited: true,
      projectIds: [],
    });
    expect(denied.statusCode).toBe(403);
    const ownerLimit = await call(
      t,
      owner,
      'PUT',
      `/v1/orgs/${orgId}/game-access/${owner.userId}`,
      {
        limited: true,
        projectIds: [],
      },
    );
    expect(ownerLimit.statusCode).toBe(409);

    const set = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/game-access/${dev.userId}`, {
      limited: true,
      projectIds: [obby],
    });
    expect(set.statusCode, set.body).toBe(200);
    expect(set.json<{ access: { limited: boolean } }>().access.limited).toBe(true);

    const projects = await call(t, dev, 'GET', `/v1/orgs/${orgId}/projects`);
    expect(projects.json<{ items: { id: string }[] }>().items.map((p) => p.id)).toEqual([obby]);
    expect((await call(t, dev, 'GET', `/v1/orgs/${orgId}/projects/${tycoon}`)).statusCode).toBe(
      404,
    );
    expect((await call(t, dev, 'GET', `/v1/orgs/${orgId}/projects/${obby}`)).statusCode).toBe(200);
    expect(
      (await call(t, dev, 'GET', `/v1/orgs/${orgId}/projects/${tycoon}/analytics/metrics`))
        .statusCode,
    ).toBe(404);

    // Tasks: the hidden game's task is left out of lists and unreachable by id or number.
    const tasks = await call(t, dev, 'GET', `/v1/orgs/${orgId}/tasks`);
    expect(
      tasks
        .json<{ items: { title: string }[] }>()
        .items.map((task) => task.title)
        .sort(),
    ).toEqual(['Obby fix', 'Studio chore']);
    expect((await call(t, dev, 'GET', `/v1/orgs/${orgId}/tasks/${hidden.id}`)).statusCode).toBe(
      404,
    );
    expect(
      (await call(t, dev, 'GET', `/v1/orgs/${orgId}/tasks/by-number/${hidden.number}`)).statusCode,
    ).toBe(404);
    expect(
      (await call(t, dev, 'PATCH', `/v1/orgs/${orgId}/tasks/${hidden.id}`, { title: 'Mine now' }))
        .statusCode,
    ).toBe(404);
    // Naming the hidden game in a body or query is refused the same way.
    expect(
      (
        await call(t, dev, 'POST', `/v1/orgs/${orgId}/tasks`, {
          title: 'Sneak in',
          projectId: tycoon,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await call(t, dev, 'GET', `/v1/orgs/${orgId}/tasks?projectId=${tycoon}`)).statusCode,
    ).toBe(404);

    const found = await call(t, dev, 'GET', `/v1/orgs/${orgId}/search?q=Tycoon`);
    expect(found.json<{ results: unknown[] }>().results).toHaveLength(0);
    const ownerFound = await call(t, owner, 'GET', `/v1/orgs/${orgId}/search?q=Tycoon`);
    expect(ownerFound.json<{ results: unknown[] }>().results.length).toBeGreaterThan(0);

    // The game's team shows who can open it; the owner sees everyone's access.
    const team = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/${obby}/team`);
    expect(
      team
        .json<{ items: { userId: string; access: string }[] }>()
        .items.find((row) => row.userId === dev.userId)?.access,
    ).toBe('team');
    const tycoonTeam = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/${tycoon}/team`);
    expect(
      tycoonTeam
        .json<{ items: { userId: string }[] }>()
        .items.some((row) => row.userId === dev.userId),
    ).toBe(false);
    const mine = await call(t, dev, 'GET', `/v1/orgs/${orgId}/game-access`);
    expect(mine.json<{ items: { userId: string }[] }>().items).toHaveLength(1);
    const all = await call(t, owner, 'GET', `/v1/orgs/${orgId}/game-access`);
    expect(all.json<{ items: unknown[] }>().items).toHaveLength(2);

    // Adding the developer to the other game's team opens it.
    const added = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/projects/${tycoon}/team`, {
      userId: dev.userId,
      onTeam: true,
    });
    expect(added.statusCode, added.body).toBe(204);
    expect((await call(t, dev, 'GET', `/v1/orgs/${orgId}/tasks/${hidden.id}`)).statusCode).toBe(
      200,
    );

    // Lifting the limit gives every game back.
    await call(t, owner, 'PUT', `/v1/orgs/${orgId}/game-access/${dev.userId}`, {
      limited: false,
      projectIds: [],
    });
    const after = await call(t, dev, 'GET', `/v1/orgs/${orgId}/projects`);
    expect(after.json<{ items: unknown[] }>().items).toHaveLength(2);
  });

  it('keeps game teams inside their studio', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const obby = await game(owner, orgId, 'Ours');
    const dev = await join(owner, orgId, 'DEVELOPER');

    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    const theirs = await game(stranger, otherOrg, 'Theirs');

    // Another studio's admin cannot read or change this studio's teams.
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/game-access`)).statusCode).toBe(404);
    expect(
      (
        await call(t, stranger, 'PUT', `/v1/orgs/${orgId}/game-access/${dev.userId}`, {
          limited: true,
          projectIds: [],
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${orgId}/projects/${obby}/team`)).statusCode,
    ).toBe(404);
    // Nor put a member of this studio on a game from another studio.
    expect(
      (
        await call(t, owner, 'PUT', `/v1/orgs/${orgId}/game-access/${dev.userId}`, {
          limited: true,
          projectIds: [theirs],
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await call(t, owner, 'PUT', `/v1/orgs/${orgId}/game-access/${stranger.userId}`, {
          limited: true,
          projectIds: [],
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await call(t, owner, 'PUT', `/v1/orgs/${orgId}/game-access/${dev.userId}`, {
          limited: true,
          projectIds: [],
          extra: true,
        })
      ).statusCode,
    ).toBe(400);
  });
});
