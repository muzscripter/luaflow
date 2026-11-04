import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AgentsService } from '@luaflow/agents';
import { withTenant } from '@luaflow/db';
import { AGENTS } from '../src/common/tokens.js';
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

interface TeamAgent {
  id: string;
  name: string;
  kind: string;
  isPrimary: boolean;
  conversationId: string | null;
  working: boolean;
  preview: { text: string; from: string } | null;
}
interface Team {
  agents: TeamAgent[];
  stopped: { byYou: boolean } | null;
  canManage: boolean;
}
interface Message {
  role: string;
  text: string;
  sender: { agentId: string | null; name: string } | null;
  run: { id: string; status: string; errorMessage: string | null } | null;
}

const READS = ['list_tasks', 'get_briefing'];

/** Runs execute in the background in tests (no job queue); poll until the check passes. */
async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const value = await read();
    if (done(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('timed out waiting for the run');
}

describe('Agents page', () => {
  it('starts with Brain, creates and renames Agents, and lets one message another', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const base = `/v1/orgs/${orgId}/agent-team`;

    const first = await call(t, owner, 'GET', base);
    expect(first.statusCode, first.body).toBe(200);
    const team = first.json<Team>();
    expect(team.canManage).toBe(true);
    expect(team.agents).toHaveLength(1);
    const brain = team.agents[0]!;
    expect(brain).toMatchObject({ name: 'Brain', kind: 'COORDINATOR', isPrimary: true });
    // Opening the page again does not add a second Brain.
    expect((await call(t, owner, 'GET', base)).json<Team>().agents).toHaveLength(1);

    const created = await call(t, owner, 'POST', `${base}/agents`, {
      name: 'Retention Agent',
      kind: 'SPECIALIST',
      role: 'Finds why new players leave',
      instructions: '',
      reads: READS,
    });
    expect(created.statusCode, created.body).toBe(201);
    const retentionId = created.json<{ id: string }>().id;
    const renamed = await call(t, owner, 'PATCH', `${base}/agents/${retentionId}`, {
      name: 'Tutorial Agent',
    });
    expect(renamed.statusCode, renamed.body).toBe(204);
    const audit = await t.db.auditLog.findFirst({
      where: { orgId, action: 'agent.renamed', targetId: retentionId },
    });
    expect(audit).not.toBeNull();

    // The member asks Brain; Brain (mock model) hands the ask to the teammate.
    const opened = await call(t, owner, 'POST', `${base}/agents/${brain.id}/chat`);
    expect(opened.statusCode, opened.body).toBe(201);
    const chatId = opened.json<{ conversationId: string }>().conversationId;
    // One chat per member and Agent.
    expect(
      (await call(t, owner, 'POST', `${base}/agents/${brain.id}/chat`)).json<{
        conversationId: string;
      }>().conversationId,
    ).toBe(chatId);
    const sent = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/conversations/${chatId}/messages`,
      {
        text: 'Ask the team why players leave after the tutorial',
      },
    );
    expect(sent.statusCode, sent.body).toBe(202);
    // Brain's message and the teammate's run are written together, so the preview first shows
    // Brain's line while the teammate works, then the teammate's reply. Wait for the reply to
    // finish instead of catching whichever line is newest at that moment.
    const after = await eventually(
      async () => (await call(t, owner, 'GET', base)).json<Team>(),
      (value) => {
        const agent = value.agents.find((item) => item.id === retentionId);
        return Boolean(agent?.preview) && agent?.working === false;
      },
    );
    const tutorial = after.agents.find((agent) => agent.id === retentionId)!;
    expect(tutorial.name).toBe('Tutorial Agent');
    expect(tutorial.conversationId).not.toBeNull();
    const received = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations/${tutorial.conversationId}`)
    ).json<{ conversation: { messages: Message[] } }>().conversation.messages;
    expect(received[0]).toMatchObject({
      role: 'USER',
      sender: { agentId: brain.id, name: 'Brain' },
    });
    // The teammate answered Brain in that chat, so the newest line is its own.
    expect(received.at(-1)).toMatchObject({ role: 'ASSISTANT' });
    expect(tutorial.preview?.from).toBe('Tutorial Agent');

    // Agent chats stay off the general chat list.
    const general = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations`)).json<{
      items: { id: string }[];
    }>().items;
    expect(general.map((item) => item.id)).not.toContain(chatId);

    // Another studio can't see or open these Agents.
    const stranger = await signup(t);
    expect((await call(t, stranger, 'GET', base)).statusCode).toBe(404);
    expect((await call(t, stranger, 'POST', `${base}/agents/${brain.id}/chat`)).statusCode).toBe(
      404,
    );
  });

  it('stops every Agent and turns them back on', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const base = `/v1/orgs/${orgId}/agent-team`;
    const brain = (await call(t, owner, 'GET', base)).json<Team>().agents[0]!;
    const chatId = (await call(t, owner, 'POST', `${base}/agents/${brain.id}/chat`)).json<{
      conversationId: string;
    }>().conversationId;
    const queued = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/conversations/${chatId}/messages`,
      {
        text: 'What changed this week?',
      },
    );
    expect(queued.statusCode, queued.body).toBe(202);

    expect((await call(t, owner, 'POST', `${base}/stop`)).statusCode).toBe(204);
    const stopped = (await call(t, owner, 'GET', base)).json<Team>();
    expect(stopped.stopped).toMatchObject({ byYou: true });
    const messages = await eventually(
      async () =>
        (await call(t, owner, 'GET', `/v1/orgs/${orgId}/conversations/${chatId}`)).json<{
          conversation: { messages: Message[] };
        }>().conversation.messages,
      (value) => value.at(-1)!.run?.status === 'FAILED',
    );
    expect(messages.at(-1)!.run!.errorMessage).toMatch(/Stopped by you/);

    const refused = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/conversations/${chatId}/messages`,
      {
        text: 'And now?',
      },
    );
    expect(refused.statusCode).toBe(409);

    expect((await call(t, owner, 'POST', `${base}/resume`)).statusCode).toBe(204);
    expect((await call(t, owner, 'GET', base)).json<Team>().stopped).toBeNull();
  });

  it('keeps every route inside the studio and stop to managers', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const base = `/v1/orgs/${orgId}/agent-team`;
    const brain = (await call(t, owner, 'GET', base)).json<Team>().agents[0]!;
    const body = { name: 'Spy', kind: 'SPECIALIST', instructions: '', reads: READS };

    const stranger = await signup(t);
    expect((await call(t, stranger, 'POST', `${base}/agents`, body)).statusCode).toBe(404);
    expect(
      (await call(t, stranger, 'PATCH', `${base}/agents/${brain.id}`, { name: 'Mine' })).statusCode,
    ).toBe(404);
    expect((await call(t, stranger, 'POST', `${base}/stop`)).statusCode).toBe(404);
    expect((await call(t, stranger, 'POST', `${base}/resume`)).statusCode).toBe(404);

    // A manager of another studio can't reach this studio's Agent through their own studio.
    const otherOrg = await createOrg(t, stranger);
    const otherBase = `/v1/orgs/${otherOrg}/agent-team`;
    expect(
      (await call(t, stranger, 'PATCH', `${otherBase}/agents/${brain.id}`, { name: 'Mine' }))
        .statusCode,
    ).toBe(404);
    expect(
      (await call(t, stranger, 'POST', `${otherBase}/agents/${brain.id}/chat`)).statusCode,
    ).toBe(404);

    const viewer = await signup(t);
    await invite(owner, orgId, viewer, 'VIEWER');
    const team = (await call(t, viewer, 'GET', base)).json<Team>();
    expect(team.canManage).toBe(false);
    expect((await call(t, viewer, 'POST', `${base}/stop`)).statusCode).toBe(403);
    expect((await call(t, viewer, 'POST', `${base}/agents`, body)).statusCode).toBe(403);
  });

  it('skips a stopped studio in the schedule sweep and still runs the next one', async () => {
    const scheduled = {
      name: 'Morning watcher',
      template: 'STUDIO_WATCHER',
      instructions: '',
      reads: READS,
      canPropose: false,
      schedule: 'DAILY',
    };
    const first = await signup(t);
    const stoppedOrg = await createOrg(t, first);
    const second = await signup(t);
    const runningOrg = await createOrg(t, second);
    for (const [client, orgId] of [
      [first, stoppedOrg],
      [second, runningOrg],
    ] as const) {
      const created = await call(t, client, 'POST', `/v1/orgs/${orgId}/agents`, scheduled);
      expect(created.statusCode, created.body).toBe(201);
    }
    expect(
      (await call(t, first, 'POST', `/v1/orgs/${stoppedOrg}/agent-team/stop`)).statusCode,
    ).toBe(204);

    await t.app.get<AgentsService>(AGENTS).runDueSchedules();
    // The test client is the app role, so tenant rows are read inside withTenant.
    const scheduledRuns = (orgId: string) =>
      withTenant(t.db, orgId, (tx) => tx.agentRun.count({ where: { orgId, trigger: 'SCHEDULE' } }));
    expect(await scheduledRuns(stoppedOrg)).toBe(0);
    expect(await scheduledRuns(runningOrg)).toBe(1);
  });
});

async function invite(owner: Client, orgId: string, invitee: Client, role: string) {
  const response = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
    email: invitee.email,
    role,
  });
  expect(response.statusCode, response.body).toBe(201);
  const token = lastMailToken(t, 'invitation');
  const accepted = await call(t, invitee, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
}
