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

async function newToken(client: Client, orgId: string, scope: 'READ' | 'DRAFT') {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
    label: 'Claude Code on my laptop',
    scope,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ secret: string; token: { id: string }; mcpUrl: string }>();
}

let rpcId = 0;
function mcp(secret: string | null, method: string, params?: unknown, origin?: string) {
  return t.http.inject({
    method: 'POST',
    url: '/v1/mcp',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(secret ? { authorization: `Bearer ${secret}` } : {}),
      ...(origin ? { origin } : {}),
    },
    payload: { jsonrpc: '2.0', id: ++rpcId, method, ...(params ? { params } : {}) },
  });
}

function toolCall(secret: string, name: string, args: Record<string, unknown> = {}) {
  return mcp(secret, 'tools/call', { name, arguments: args });
}

describe('MCP server', () => {
  it('serves an AI tool the studio, and only drafts tasks for a person to accept', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, { title: 'Fix the shop lag' });

    const { secret, mcpUrl } = await newToken(owner, orgId, 'DRAFT');
    expect(secret).toMatch(/^shiplua_/);
    expect(mcpUrl).toMatch(/\/v1\/mcp$/);

    const init = await mcp(secret, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'claude-code', version: '1' },
    });
    expect(init.statusCode, init.body).toBe(200);
    expect(init.json<{ result: { serverInfo: { name: string } } }>().result.serverInfo.name).toBe(
      'shiplua',
    );

    const notified = await t.http.inject({
      method: 'POST',
      url: '/v1/mcp',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
      payload: { jsonrpc: '2.0', method: 'notifications/initialized' },
    });
    expect(notified.statusCode).toBe(202);

    const tools = await mcp(secret, 'tools/list');
    const names = tools
      .json<{ result: { tools: { name: string }[] } }>()
      .result.tools.map((tool) => tool.name);
    expect(names).toContain('draft_task');

    const tasks = await toolCall(secret, 'list_tasks');
    const listed = tasks.json<{ result: { structuredContent: { items: { title: string }[] } } }>();
    expect(listed.result.structuredContent.items.map((task) => task.title)).toEqual([
      'Fix the shop lag',
    ]);

    const drafted = await toolCall(secret, 'draft_task', {
      title: 'Cap RemoteEvent calls per player',
      priority: 'HIGH',
    });
    const draft = drafted.json<{ result: { structuredContent: { id: string; status: string } } }>()
      .result.structuredContent;
    expect(draft.status).toBe('PENDING');

    // Nothing reaches the board until a person accepts.
    const before = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks`);
    expect(before.json<{ items: unknown[] }>().items).toHaveLength(1);

    const drafts = await call(t, owner, 'GET', `/v1/orgs/${orgId}/task-drafts`);
    expect(drafts.json<{ items: { id: string; source: string }[] }>().items).toEqual([
      expect.objectContaining({ id: draft.id, source: 'Claude Code on my laptop' }),
    ]);

    const accepted = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${draft.id}/accept`,
      {},
    );
    expect(accepted.statusCode, accepted.body).toBe(201);
    const task = accepted.json<{ task: { number: number; labels: string[] } }>().task;
    expect(task.labels).toEqual(['ai-draft']);

    const again = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${draft.id}/accept`,
      {},
    );
    expect(again.statusCode).toBe(404);

    const fetched = await toolCall(secret, 'get_task', { number: task.number });
    expect(fetched.json<{ result: { isError?: boolean } }>().result.isError).toBeUndefined();
  });

  it('refuses missing, revoked and foreign-origin requests, and keeps tokens personal', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const { secret, token } = await newToken(owner, orgId, 'READ');

    const anonymous = await mcp(null, 'tools/list');
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.headers['www-authenticate']).toMatch(/^Bearer/);

    const wrongOrigin = await mcp(secret, 'tools/list', undefined, 'https://evil.example');
    expect(wrongOrigin.statusCode).toBe(403);

    expect((await t.http.inject({ method: 'GET', url: '/v1/mcp' })).statusCode).toBe(405);

    // A read token can't draft, even by calling the tool by name.
    const draft = await toolCall(secret, 'draft_task', { title: 'Sneaky' });
    expect(draft.json<{ error: { code: number } }>().error.code).toBe(-32602);

    // A bearer token is not a session: it can't reach the website routes.
    const viaBearer = await t.http.inject({
      method: 'GET',
      url: `/v1/orgs/${orgId}/agent-tokens`,
      headers: { authorization: `Bearer ${secret}` },
    });
    expect(viaBearer.statusCode).toBe(401);

    // Another member sees only their own tokens and can't revoke the owner's.
    const dev = await signup(t);
    await invite(owner, orgId, dev, 'DEVELOPER');
    const devList = await call(t, dev, 'GET', `/v1/orgs/${orgId}/agent-tokens`);
    expect(devList.json<{ items: unknown[] }>().items).toEqual([]);
    const devRevoke = await call(t, dev, 'DELETE', `/v1/orgs/${orgId}/agent-tokens/${token.id}`);
    expect(devRevoke.statusCode).toBe(404);

    // A viewer can't mint a drafting token.
    const viewer = await signup(t);
    await invite(owner, orgId, viewer, 'VIEWER');
    const viewerDraft = await call(t, viewer, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
      label: 'Cursor',
      scope: 'DRAFT',
    });
    expect(viewerDraft.statusCode).toBe(403);

    const revoked = await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/agent-tokens/${token.id}`);
    expect(revoked.statusCode).toBe(204);
    expect((await mcp(secret, 'tools/list')).statusCode).toBe(401);
  });
});
