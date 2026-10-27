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
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

async function invite(owner: Client, orgId: string, invitee: Client, role: string) {
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, { email: invitee.email, role });
  const token = lastMailToken(t, 'invitation');
  const accepted = await call(t, invitee, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
}

interface Draft {
  id: string;
  kind: string;
  status: string;
  createdTasks: ({ number: number; title: string } | null)[];
}
interface Message {
  id: string;
  role: string;
  text: string;
  rewound: boolean;
  drafts: Draft[];
  run: {
    status: string;
    model: string | null;
    steps: { kind: string; toolName: string | null }[];
    sources: ({ ref: string; kind: string; label: string } | null)[] | null;
  } | null;
}
interface Conversation {
  id: string;
  answering: boolean;
  model: string | null;
  messages: Message[];
  checkpoints: { id: string; label: string; messageId: string }[];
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

async function seedRelease(owner: Client, orgId: string) {
  const release = (
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/releases`, {
      name: 'Halloween Update',
      targetDate: day(4),
    })
  ).json<{ release: { id: string } }>().release;
  for (const title of ['Haunted map lighting', 'Pumpkin launcher balance']) {
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title,
      status: 'TODO',
      releaseId: release.id,
    });
    expect(created.statusCode, created.body).toBe(201);
  }
  return release;
}

describe('AI workspace', () => {
  it('lists only configured models and rejects others', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const models = await call(t, owner, 'GET', `/v1/orgs/${orgId}/ai/models`);
    expect(models.statusCode).toBe(200);
    expect(models.json()).toMatchObject({
      provider: 'mock',
      defaultModel: 'demo',
      models: [{ id: 'demo', tier: 'demo', isDefault: true }],
    });

    const unknown = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'Hi',
      model: 'claude-opus-9-9',
    });
    expect(unknown.statusCode).toBe(400);

    const stranger = await signup(t);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/ai/models`)).statusCode).toBe(404);
  });

  it('cites only records the run read and proposes a plan that is accepted step by step', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const release = await seedRelease(owner, orgId);

    const started = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'Plan the rest of the Halloween update',
      model: 'demo',
    });
    expect(started.statusCode, started.body).toBe(202);
    const id = started.json<{ conversation: Conversation }>().conversation.id;
    const answered = await waitForAnswer(owner, orgId, id);
    expect(answered.model).toBe('demo');

    const reply = answered.messages[1]!;
    const run = answered.messages[0]!.run!;
    expect(run.status).toBe('SUCCEEDED');
    expect(run.steps.filter((step) => step.kind === 'TOOL').map((step) => step.toolName)).toEqual([
      'get_briefing',
      'list_tasks',
    ]);
    expect(run.sources?.[0]).toMatchObject({ ref: `release:${release.id}`, kind: 'release' });
    expect(run.sources?.slice(1).every((source) => source?.kind === 'task')).toBe(true);
    expect(reply.text).toContain('[1]');

    const plan = [...answered.messages[0]!.drafts, ...reply.drafts].find(
      (draft) => draft.kind === 'WORK_PLAN',
    )!;
    expect(plan.status).toBe('PENDING');

    const badStep = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${plan.id}/accept`,
      {
        steps: [9],
      },
    );
    expect(badStep.statusCode).toBe(400);

    const accepted = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${plan.id}/accept`,
      {
        steps: [1, 3],
      },
    );
    expect(accepted.statusCode, accepted.body).toBe(201);
    const created = accepted.json<{ draft: Draft }>().draft.createdTasks;
    expect(created.map((task) => (task ? 'task' : null))).toEqual(['task', null, 'task']);

    // Another studio cannot accept it.
    const stranger = await signup(t);
    const foreign = await call(
      t,
      stranger,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${plan.id}/accept`,
      {},
    );
    expect(foreign.statusCode).toBe(404);
  });

  it('marks a checkpoint and restores the conversation to it', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const colleague = await signup(t);
    await invite(owner, orgId, colleague, 'DEVELOPER');

    const started = await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations`, {
      text: 'What is overdue?',
    });
    const id = started.json<{ conversation: Conversation }>().conversation.id;
    const first = await waitForAnswer(owner, orgId, id);
    const base = `/v1/orgs/${orgId}/conversations/${id}/checkpoints`;

    const stale = await call(t, owner, 'POST', base, { messageId: first.messages[0]!.id });
    expect(stale.statusCode).toBe(400);
    const marked = await call(t, owner, 'POST', base, {
      messageId: first.messages[1]!.id,
      label: 'Before follow-up',
    });
    expect(marked.statusCode, marked.body).toBe(201);
    const checkpoint = marked.json<{ conversation: Conversation }>().conversation.checkpoints[0]!;
    expect(checkpoint.label).toBe('Before follow-up');

    // Checkpoints are as private as the conversation.
    expect((await call(t, colleague, 'POST', `${base}/${checkpoint.id}/restore`)).statusCode).toBe(
      404,
    );
    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    expect(
      (
        await call(
          t,
          stranger,
          'POST',
          `/v1/orgs/${strangerOrg}/conversations/${id}/checkpoints/${checkpoint.id}/restore`,
        )
      ).statusCode,
    ).toBe(404);

    await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations/${id}/messages`, {
      text: 'And who owns it?',
    });
    expect((await waitForAnswer(owner, orgId, id)).messages).toHaveLength(4);

    const restored = await call(t, owner, 'POST', `${base}/${checkpoint.id}/restore`);
    expect(restored.statusCode, restored.body).toBe(201);
    const after = restored.json<{ conversation: Conversation }>().conversation;
    expect(after.messages.map((message) => message.rewound)).toEqual([false, false, true, true]);

    // The next turn continues from the checkpoint, not from the rewound messages.
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations/${id}/messages`, {
      text: 'Start over: what ships first?',
    });
    const continued = await waitForAnswer(owner, orgId, id);
    expect(continued.messages.filter((message) => !message.rewound)).toHaveLength(4);

    const removed = await call(t, owner, 'DELETE', `${base}/${checkpoint.id}`);
    expect(removed.json<{ conversation: Conversation }>().conversation.checkpoints).toEqual([]);
  });
});
