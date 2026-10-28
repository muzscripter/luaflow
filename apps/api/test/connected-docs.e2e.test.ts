import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

type Client = Awaited<ReturnType<typeof signup>>;
interface DocLink {
  id: string;
  title: string;
  kind: string;
}
interface Conversation {
  id: string;
  answering: boolean;
  messages: { role: string; docs: DocLink[]; attachments: DocLink[] }[];
}

async function waitForAnswer(client: Client, orgId: string, id: string): Promise<Conversation> {
  for (let i = 0; i < 100; i++) {
    const response = await call(t, client, 'GET', `/v1/orgs/${orgId}/conversations/${id}`);
    expect(response.statusCode, response.body).toBe(200);
    const conversation = response.json<{ conversation: Conversation }>().conversation;
    if (!conversation.answering) return conversation;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('no answer');
}

describe('connected docs', () => {
  it('writes a doc from a prompt, links it to an update and shows it in the conversation', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const release = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/releases`, { name: 'Winter Update' })
    ).json<{ release: { id: string } }>().release;

    const started = await call(t, owner, 'POST', `/v1/orgs/${orgId}/docs/generate`, {
      prompt: 'Write the spec for the Winter Update',
      summary: 'Snow map, sled race, two new pets.',
      kind: 'SPEC',
      releaseId: release.id,
    });
    expect(started.statusCode, started.body).toBe(202);
    const { conversationId } = started.json<{ conversationId: string }>();
    const answered = await waitForAnswer(owner, orgId, conversationId);
    const saved = answered.messages.flatMap((message) => message.docs);
    expect(saved).toHaveLength(1);

    const doc = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs/${saved[0]!.id}`)).json<{
      doc: { fromAi: boolean; conversation: { id: string } | null; release: { id: string } | null };
    }>().doc;
    expect(doc.fromAi).toBe(true);
    expect(doc.conversation?.id).toBe(conversationId);
    expect(doc.release?.id).toBe(release.id);

    // The member links it to the update; the update's docs list shows it.
    const linked = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/docs/${saved[0]!.id}`, {
      releaseId: release.id,
    });
    expect(linked.statusCode, linked.body).toBe(200);
    const listed = await call(t, owner, 'GET', `/v1/orgs/${orgId}/docs?releaseId=${release.id}`);
    expect(listed.json<{ items: DocLink[] }>().items.map((item) => item.id)).toEqual([
      saved[0]!.id,
    ]);

    // Attaching the doc to a new message shows it on that message.
    const asked = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'What is left in this spec?',
      docIds: [saved[0]!.id],
    });
    expect(asked.statusCode, asked.body).toBe(202);
    const id = asked.json<{ conversation: { id: string } }>().conversation.id;
    const withDoc = await waitForAnswer(owner, orgId, id);
    expect(withDoc.messages[0]?.attachments.map((item) => item.id)).toEqual([saved[0]!.id]);
  });

  it('keeps docs, generation and plan settings inside the studio', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    const doc = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/docs`, {
        kind: 'NOTES',
        title: 'Private notes',
        body: 'Only for this studio.',
      })
    ).json<{ doc: { id: string } }>().doc;

    expect(
      (
        await call(t, stranger, 'POST', `/v1/orgs/${orgId}/docs/generate`, {
          prompt: 'Write a report',
        })
      ).statusCode,
    ).toBe(404);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/plan-settings`)).statusCode).toBe(
      404,
    );
    expect(
      (
        await call(t, stranger, 'PUT', `/v1/orgs/${orgId}/plan-settings`, {
          docs: false,
          assign: 'NONE',
          autoAccept: true,
        })
      ).statusCode,
    ).toBe(404);
    // A doc from another studio cannot be attached.
    const foreign = await call(t, stranger, 'POST', `/v1/orgs/${otherOrg}/conversations`, {
      text: 'Summarise this',
      docIds: [doc.id],
    });
    // Same answer as for a doc that does not exist.
    expect(foreign.statusCode).toBe(400);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${otherOrg}/docs?releaseId=${doc.id}`)).json<{
        items: unknown[];
      }>().items,
    ).toEqual([]);
  });

  it('saves plan settings per member and rejects unknown keys', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const initial = await call(t, owner, 'GET', `/v1/orgs/${orgId}/plan-settings`);
    expect(initial.json()).toEqual({ docs: true, assign: 'SUGGEST', autoAccept: false });
    const saved = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/plan-settings`, {
      docs: false,
      assign: 'NONE',
      autoAccept: true,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toEqual({ docs: false, assign: 'NONE', autoAccept: true });
    const bad = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/plan-settings`, {
      docs: true,
      assign: 'SUGGEST',
      autoAccept: false,
      extra: 1,
    });
    expect(bad.statusCode).toBe(400);
  });
});
