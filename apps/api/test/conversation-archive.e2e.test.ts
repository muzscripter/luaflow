import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Summary {
  id: string;
  pinned: boolean;
  archivedAt: string | null;
}

const list = async (client: Client, orgId: string, view?: 'archived') =>
  (
    await call(t, client, 'GET', `/v1/orgs/${orgId}/conversations${view ? `?view=${view}` : ''}`)
  ).json<{ items: Summary[] }>().items;

describe('archived conversations', () => {
  it('leaves the main list, keeps its messages and comes back when written in', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const started = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'What happened this week?',
    });
    expect(started.statusCode, started.body).toBe(202);
    const id = started.json<{ conversation: { id: string } }>().conversation.id;
    const base = `/v1/orgs/${orgId}/conversations/${id}`;

    await call(t, owner, 'PATCH', base, { pinned: true });
    const archived = await call(t, owner, 'PATCH', base, { archived: true });
    expect(archived.statusCode, archived.body).toBe(200);
    const archivedBody = archived.json<{ conversation: Summary }>().conversation;
    expect(archivedBody.pinned).toBe(false);
    expect(archivedBody.archivedAt).not.toBeNull();
    expect((await list(owner, orgId)).map((c) => c.id)).not.toContain(id);
    expect((await list(owner, orgId, 'archived')).map((c) => c.id)).toEqual([id]);
    expect((await call(t, owner, 'GET', base)).statusCode).toBe(200);

    const restored = await call(t, owner, 'PATCH', base, { archived: false });
    expect(restored.json<{ conversation: Summary }>().conversation.archivedAt).toBeNull();
    expect((await list(owner, orgId)).map((c) => c.id)).toContain(id);

    const stranger = await signup(t);
    expect((await call(t, stranger, 'PATCH', base, { archived: true })).statusCode).toBe(404);
  });
});
