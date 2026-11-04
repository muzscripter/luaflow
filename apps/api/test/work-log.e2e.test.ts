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

interface Item {
  id: string;
  text: string;
  done: boolean;
  taskId: string | null;
  taskNumber: number | null;
}
interface Session {
  id: string;
  title: string;
  goal: string | null;
  source: string;
  status: string;
  project: { id: string; name: string } | null;
  notes: { text: string }[];
  remaining: Item[];
}

async function token(owner: Client, orgId: string, scope: 'DRAFT' | 'READ' = 'DRAFT') {
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
    label: 'Claude Code on my laptop',
    scope,
  });
  expect(created.statusCode, created.body).toBe(201);
  return created.json<{ secret: string }>().secret;
}

function tool(secret: string, name: string, args: Record<string, unknown>) {
  return t.http
    .inject({
      method: 'POST',
      url: '/v1/mcp',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${secret}`,
      },
      payload: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    })
    .then((response) => {
      const body = response.json<{
        result?: { structuredContent?: Record<string, unknown>; isError?: boolean };
        error?: { message: string };
      }>();
      return body;
    });
}

const tasksOf = async (owner: Client, orgId: string) =>
  (await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks`)).json<{
    items: { title: string; projectId: string | null }[];
  }>().items;

describe('Work log', () => {
  it('lets an agent keep its owner’s log, and only a click turns what is left into tasks', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' })
    ).json<{ project: { id: string } }>().project;
    const secret = await token(owner, orgId);

    const started = await tool(secret, 'start_work', {
      title: 'Add a daily reward',
      goal: 'Players get coins once a day',
      projectId: project.id,
      targetUpdate: 'Halloween update',
      remaining: ['Write the DataStore schema', 'Build the reward UI'],
    });
    const session = started.result!.structuredContent as unknown as Session & { url: string };
    expect(session.project?.name).toBe('Obby');
    expect(session.remaining.map((item) => item.id)).toEqual(['1', '2']);
    expect(session.url).toMatch(/\/work-log$/);

    const updated = await tool(secret, 'update_work', {
      sessionId: session.id,
      note: 'Schema done, saving with UpdateAsync',
      completed: ['1'],
      addRemaining: ['Test with two players', 'Build the reward UI'],
      status: 'paused',
    });
    const after = updated.result!.structuredContent as unknown as Session;
    expect(after.status).toBe('paused');
    expect(after.notes).toHaveLength(1);
    // A repeat of an open item is not added twice.
    expect(after.remaining.map((item) => `${item.id}:${item.done}`)).toEqual([
      '1:true',
      '2:false',
      '3:false',
    ]);
    // Nothing became a task on its own.
    expect(await tasksOf(owner, orgId)).toHaveLength(0);

    const listed = await tool(secret, 'list_work', {});
    expect((listed.result!.structuredContent as { items: { open: number }[] }).items[0]?.open).toBe(
      2,
    );

    // The owner turns what is left into tasks with one click.
    const made = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/work-sessions/${session.id}/tasks`,
      {},
    );
    expect(made.statusCode, made.body).toBe(200);
    const result = made.json<{ created: number; session: Session }>();
    expect(result.created).toBe(2);
    expect(result.session.remaining.filter((item) => item.taskNumber !== null)).toHaveLength(2);
    const tasks = await tasksOf(owner, orgId);
    expect(tasks.map((task) => task.title).sort()).toEqual([
      'Build the reward UI',
      'Test with two players',
    ]);
    expect(tasks.every((task) => task.projectId === project.id)).toBe(true);
    // Clicking again makes nothing new.
    const again = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/work-sessions/${session.id}/tasks`,
      {},
    );
    expect(again.json<{ created: number }>().created).toBe(0);

    // Archived work drops out of the list and the agent can't write to it.
    const archived = await call(
      t,
      owner,
      'PATCH',
      `/v1/orgs/${orgId}/work-sessions/${session.id}`,
      {
        status: 'archived',
      },
    );
    expect(archived.statusCode).toBe(200);
    const list = await call(t, owner, 'GET', `/v1/orgs/${orgId}/work-sessions`);
    expect(list.json<{ items: unknown[]; autoTasks: boolean }>()).toMatchObject({
      items: [],
      autoTasks: false,
    });
    const refused = await tool(secret, 'update_work', { sessionId: session.id, note: 'more' });
    expect(refused.result?.isError).toBe(true);
  });

  it('with "Always allow" on, new items become tasks right away', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await token(owner, orgId);
    const saved = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/work-log/settings`, {
      autoTasks: true,
    });
    expect(saved.json()).toEqual({ autoTasks: true });

    const started = await tool(secret, 'start_work', {
      title: 'Fix the shop',
      remaining: ['Price check'],
    });
    const session = started.result!.structuredContent as unknown as Session;
    expect(session.remaining[0]?.taskNumber).not.toBeNull();
    await tool(secret, 'update_work', { sessionId: session.id, addRemaining: ['Receipt log'] });
    expect((await tasksOf(owner, orgId)).map((task) => task.title).sort()).toEqual([
      'Price check',
      'Receipt log',
    ]);
  });

  it('keeps each person’s log to themselves and read tokens out', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await token(owner, orgId);
    const session = (await tool(secret, 'start_work', { title: 'Private work' })).result!
      .structuredContent as unknown as Session;

    // A read-only token can't keep a log.
    const reader = await token(owner, orgId, 'READ');
    const denied = await tool(reader, 'start_work', { title: 'Nope' });
    expect(denied.error?.message).toMatch(/drafting token/);

    // Another studio gets 404.
    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    const foreign = await call(
      t,
      stranger,
      'GET',
      `/v1/orgs/${otherOrg}/work-sessions/${session.id}`,
    );
    expect(foreign.statusCode).toBe(404);
    const foreignTasks = await call(
      t,
      stranger,
      'POST',
      `/v1/orgs/${otherOrg}/work-sessions/${session.id}/tasks`,
      {},
    );
    expect(foreignTasks.statusCode).toBe(404);
    const crossOrg = await call(t, stranger, 'GET', `/v1/orgs/${orgId}/work-sessions`);
    expect(crossOrg.statusCode).toBe(404);
  });

  it('hands a funnel request from the website to the person’s AI tool', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' })
    ).json<{ project: { id: string } }>().project;

    const sent = await call(t, owner, 'POST', `/v1/orgs/${orgId}/work-sessions/funnel-requests`, {
      projectId: project.id,
      description: 'Players finish the tutorial, open the shop, then buy something',
    });
    expect(sent.statusCode, sent.body).toBe(201);
    const request = sent.json<{ session: Session }>().session;
    expect(request).toMatchObject({
      title: 'Set up a funnel',
      source: 'shipLua website',
      status: 'active',
      notes: [],
      project: { id: project.id, name: 'Obby' },
    });
    expect(request.goal).toContain('open the shop, then buy something');
    expect(request.remaining).toHaveLength(5);

    // The tool finds it in the log, says it started and ticks off the first step.
    const secret = await token(owner, orgId);
    const listed = await tool(secret, 'list_work', {});
    const items = (listed.result!.structuredContent as { items: { id: string; source: string }[] })
      .items;
    expect(items.find((item) => item.id === request.id)?.source).toBe('shipLua website');
    await tool(secret, 'update_work', {
      sessionId: request.id,
      note: 'Found the tutorial and shop scripts',
      completed: ['1'],
    });
    const progress = (
      await call(t, owner, 'GET', `/v1/orgs/${orgId}/work-sessions/${request.id}`)
    ).json<{ session: Session }>().session;
    expect(progress.source).toBe('Claude Code on my laptop');
    expect(progress.notes.map((note) => note.text)).toEqual([
      'Found the tutorial and shop scripts',
    ]);
    expect(progress.remaining[0]?.done).toBe(true);

    // Unknown keys, short text and another studio's game are refused.
    const extra = await call(t, owner, 'POST', `/v1/orgs/${orgId}/work-sessions/funnel-requests`, {
      projectId: project.id,
      description: 'Tutorial then shop',
      run: 'now',
    });
    expect(extra.statusCode).toBe(400);
    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    const foreignGame = await call(
      t,
      stranger,
      'POST',
      `/v1/orgs/${otherOrg}/work-sessions/funnel-requests`,
      { projectId: project.id, description: 'Tutorial then shop' },
    );
    expect(foreignGame.statusCode).toBe(400);
    // A non-member gets 404, and never sees the request.
    const crossOrg = await call(
      t,
      stranger,
      'POST',
      `/v1/orgs/${orgId}/work-sessions/funnel-requests`,
      { projectId: project.id, description: 'Tutorial then shop' },
    );
    expect(crossOrg.statusCode).toBe(404);
    const peek = await call(t, stranger, 'GET', `/v1/orgs/${orgId}/work-sessions/${request.id}`);
    expect(peek.statusCode).toBe(404);
  });

  it('keeps funnel requests to members who can write tasks', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' })
    ).json<{ project: { id: string } }>().project;
    const viewer = await signup(t);
    const invited = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: viewer.email,
      role: 'VIEWER',
    });
    expect(invited.statusCode, invited.body).toBe(201);
    const accepted = await call(t, viewer, 'POST', '/v1/invitations/accept', {
      token: lastMailToken(t, 'invitation'),
    });
    expect(accepted.statusCode, accepted.body).toBe(200);
    const denied = await call(
      t,
      viewer,
      'POST',
      `/v1/orgs/${orgId}/work-sessions/funnel-requests`,
      {
        projectId: project.id,
        description: 'Tutorial then shop',
      },
    );
    expect(denied.statusCode).toBe(403);
  });
});
