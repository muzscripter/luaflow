import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  signup,
  startTestApp,
  WEB_ORIGIN,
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

async function draftingToken(client: Client, orgId: string) {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
    label: 'Claude Code on my laptop',
    scope: 'DRAFT',
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ secret: string }>().secret;
}

let rpcId = 0;
function mcp(secret: string, method: string, params?: unknown) {
  return t.http.inject({
    method: 'POST',
    url: '/v1/mcp',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${secret}`,
    },
    payload: { jsonrpc: '2.0', id: ++rpcId, method, ...(params ? { params } : {}) },
  });
}

async function propose(secret: string, title: string): Promise<string> {
  const response = await mcp(secret, 'tools/call', { name: 'draft_task', arguments: { title } });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ result: { structuredContent: { id: string } } }>().result.structuredContent
    .id;
}

interface Approvals {
  awaiting: { draft: { id: string; status: string }; requires: string[]; risk: string }[];
  done: { draft: { id: string; status: string } }[];
}

describe('Approvals inbox', () => {
  it('keeps what an agent proposes waiting until a person approves it', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await draftingToken(owner, orgId);
    const draftId = await propose(secret, 'Cap RemoteEvent calls per player');

    const listed = await call(t, owner, 'GET', `/v1/orgs/${orgId}/approvals`);
    expect(listed.statusCode, listed.body).toBe(200);
    const body = listed.json<Approvals>();
    expect(body.awaiting).toEqual([
      expect.objectContaining({
        draft: expect.objectContaining({ id: draftId, status: 'PENDING' }),
        requires: ['agent.approval.decide.development', 'task.write'],
        risk: 'write',
      }),
    ]);

    // The agent's own credential cannot reach the approval routes.
    for (const action of ['accept', 'dismiss']) {
      const attempt = await t.http.inject({
        method: 'POST',
        url: `/v1/orgs/${orgId}/task-drafts/${draftId}/${action}`,
        headers: {
          origin: WEB_ORIGIN,
          'content-type': 'application/json',
          authorization: `Bearer ${secret}`,
        },
        payload: {},
      });
      expect(attempt.statusCode).toBe(401);
    }
    // And no MCP tool approves anything.
    const tools = await mcp(secret, 'tools/list');
    const names = tools
      .json<{ result: { tools: { name: string }[] } }>()
      .result.tools.map((tool) => tool.name);
    expect(names.filter((name) => /accept|approve|dismiss|decide/.test(name))).toEqual([]);
    const sneaky = await mcp(secret, 'tools/call', {
      name: 'accept_task_draft',
      arguments: { draftId },
    });
    expect(sneaky.json<{ error?: { message: string } }>().error?.message).toMatch(/Unknown tool/);
    const tasks = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks`);
    expect(tasks.json<{ items: unknown[] }>().items).toHaveLength(0);

    // A person approves; the audit row is written with it.
    const accepted = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${draftId}/accept`,
      {},
    );
    expect(accepted.statusCode, accepted.body).toBe(201);
    const after = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/approvals`)).json<Approvals>();
    expect(after.awaiting).toEqual([]);
    expect(after.done).toEqual([
      expect.objectContaining({
        draft: expect.objectContaining({ id: draftId, status: 'ACCEPTED' }),
      }),
    ]);

    const trail = await call(t, owner, 'GET', `/v1/orgs/${orgId}/approvals/${draftId}/trail`);
    expect(trail.statusCode, trail.body).toBe(200);
    expect(
      trail.json<{ items: { event: string; actor: string; via: string | null }[] }>().items,
    ).toEqual([
      expect.objectContaining({ event: 'proposed', actor: 'E2E User', via: 'mcp' }),
      expect.objectContaining({ event: 'approved', actor: 'E2E User', via: null }),
    ]);
    const rows = await t.db.auditLog.findMany({
      where: { orgId, targetType: 'task_draft', targetId: draftId, action: 'task_draft.accepted' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorType: 'USER', actorUserId: owner.userId });
  });

  it('records a rejection, and lets only roles that may decide do it', async () => {
    const owner = await signup(t);
    const viewer = await signup(t);
    const orgId = await createOrg(t, owner);
    await invite(owner, orgId, viewer, 'VIEWER');
    const secret = await draftingToken(owner, orgId);
    const draftId = await propose(secret, 'Add a daily login reward');

    const seen = await call(t, viewer, 'GET', `/v1/orgs/${orgId}/approvals`);
    expect(seen.statusCode).toBe(200);
    expect(seen.json<Approvals>().awaiting.map((item) => item.draft.id)).toEqual([draftId]);
    for (const action of ['accept', 'dismiss']) {
      const denied = await call(
        t,
        viewer,
        'POST',
        `/v1/orgs/${orgId}/task-drafts/${draftId}/${action}`,
        action === 'accept' ? {} : undefined,
      );
      expect(denied.statusCode).toBe(403);
    }

    const rejected = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${draftId}/dismiss`,
    );
    expect(rejected.statusCode).toBe(204);
    const trail = await call(t, viewer, 'GET', `/v1/orgs/${orgId}/approvals/${draftId}/trail`);
    expect(trail.json<{ items: { event: string }[] }>().items.map((item) => item.event)).toEqual([
      'proposed',
      'rejected',
    ]);
    const done = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/approvals`)).json<Approvals>();
    expect(done.done[0]?.draft).toMatchObject({ id: draftId, status: 'DISMISSED' });
  });

  it('hides another studio’s approvals and trails (404)', async () => {
    const owner = await signup(t);
    const outsider = await signup(t);
    const orgId = await createOrg(t, owner);
    const otherOrg = await createOrg(t, outsider);
    const draftId = await propose(await draftingToken(owner, orgId), 'Fix the shop lag');

    expect((await call(t, outsider, 'GET', `/v1/orgs/${orgId}/approvals`)).statusCode).toBe(404);
    expect(
      (await call(t, outsider, 'GET', `/v1/orgs/${orgId}/approvals/${draftId}/trail`)).statusCode,
    ).toBe(404);
    // Through the outsider's own studio, the draft id leads nowhere either.
    expect(
      (await call(t, outsider, 'GET', `/v1/orgs/${otherOrg}/approvals/${draftId}/trail`))
        .statusCode,
    ).toBe(404);
    const own = (
      await call(t, outsider, 'GET', `/v1/orgs/${otherOrg}/approvals`)
    ).json<Approvals>();
    expect(own.awaiting).toEqual([]);
    for (const action of ['accept', 'dismiss']) {
      const attempt = await call(
        t,
        outsider,
        'POST',
        `/v1/orgs/${otherOrg}/task-drafts/${draftId}/${action}`,
        action === 'accept' ? {} : undefined,
      );
      expect(attempt.statusCode).toBe(404);
    }
  });
});
