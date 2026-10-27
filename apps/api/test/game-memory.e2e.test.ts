import { randomUUID } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Memory {
  id: string;
  kind: string;
  text: string;
  status: string;
  fromAi: boolean;
}

describe('game memory', () => {
  it('keeps a member’s memory at once and lets them keep or dismiss the AI’s', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Garden Rush',
    });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const base = `/v1/orgs/${orgId}/projects/${projectId}/memory`;

    const mine = await call(t, owner, 'POST', base, {
      kind: 'TRIED',
      text: 'A 99 Robux starter pack in May sold poorly',
    });
    expect(mine.statusCode, mine.body).toBe(201);
    expect(mine.json<Memory>()).toMatchObject({ status: 'KEPT', fromAi: false });

    // What the AI's remember tool writes: a suggestion tied to its run.
    const suggestion = await withTenant(t.db, orgId, (tx) =>
      tx.gameMemory.create({
        data: {
          id: randomUUID(),
          orgId,
          projectId,
          kind: 'AVOID',
          text: 'No paid loot boxes',
          status: 'SUGGESTED',
          createdById: owner.userId,
          agentRunId: randomUUID(),
        },
      }),
    );
    const listed = (await call(t, owner, 'GET', base)).json<{ items: Memory[] }>().items;
    expect(listed.map((item) => item.status).sort()).toEqual(['KEPT', 'SUGGESTED']);
    expect(listed.find((item) => item.id === suggestion.id)?.fromAi).toBe(true);

    const kept = await call(t, owner, 'PATCH', `${base}/${suggestion.id}`, { status: 'KEPT' });
    expect(kept.json<Memory>().status).toBe('KEPT');
    expect((await call(t, owner, 'DELETE', `${base}/${suggestion.id}`)).statusCode).toBe(204);
    expect((await call(t, owner, 'DELETE', `${base}/${suggestion.id}`)).statusCode).toBe(404);

    expect((await call(t, owner, 'POST', base, { kind: 'NOTE', text: 'x' })).statusCode).toBe(400);
    expect(
      (await call(t, owner, 'POST', base, { kind: 'FACT', text: 'Fine', extra: 1 })).statusCode,
    ).toBe(400);
  });

  it('hides a game’s memory from other studios', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const memory = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects/${projectId}/memory`, {
      kind: 'FACT',
      text: 'Most players are on phones',
    });
    const id = memory.json<Memory>().id;

    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    for (const org of [orgId, strangerOrg]) {
      const base = `/v1/orgs/${org}/projects/${projectId}/memory`;
      expect((await call(t, stranger, 'GET', base)).statusCode, org).toBe(404);
      expect((await call(t, stranger, 'DELETE', `${base}/${id}`)).statusCode, org).toBe(404);
      expect(
        (await call(t, stranger, 'POST', base, { kind: 'FACT', text: 'Injected' })).statusCode,
        org,
      ).toBe(404);
    }
  });
});
