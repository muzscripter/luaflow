import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';
import { grantBeta, setPlan } from './plans.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function newToken(client: Client, orgId: string): Promise<string> {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
    label: 'shiplua CLI',
    scope: 'READ',
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ secret: string }>().secret;
}

function cli(secret: string | null, method: 'GET' | 'PUT' | 'POST', path: string, body?: unknown) {
  return t.http.inject({
    method,
    url: `/v1/cli/${path}`,
    headers: {
      ...(secret ? { authorization: `Bearer ${secret}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { payload: body as Record<string, unknown> }),
  });
}

function mcp(secret: string, userAgent: string) {
  return t.http.inject({
    method: 'POST',
    url: '/v1/mcp',
    headers: {
      authorization: `Bearer ${secret}`,
      'content-type': 'application/json',
      'user-agent': userAgent,
    },
    payload: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
  });
}

const question = {
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Is my SDK current?' }] }],
  tools: [{ name: 'check_update', description: 'Versions', input_schema: { type: 'object' } }],
};

describe('shiplua chat and the AI mode', () => {
  it('refuses shiplua chat on Individual with an upgrade message, own key or not', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);

    expect((await cli(null, 'GET', 'ai')).statusCode).toBe(401);
    const free = await cli(secret, 'GET', 'ai');
    expect(free.statusCode, free.body).toBe(200);
    expect(free.json()).toMatchObject({
      mode: 'credits',
      plan: { id: 'FREE' },
      access: { allowed: false, reason: expect.stringContaining('Pro plan and up') },
    });
    const refused = await cli(secret, 'POST', 'chat', question);
    expect(refused.statusCode, refused.body).toBe(402);
    expect(refused.json()).toMatchObject({
      error: { code: 'plan_limit_reached', message: expect.stringContaining('Upgrade') },
    });
    // Picking your own key does not open the CLI on Individual.
    const own = await cli(secret, 'PUT', 'ai', { mode: 'own' });
    expect(own.json()).toMatchObject({ mode: 'own', access: { allowed: false } });
  });

  it('opens shiplua chat for beta testers, and charges chat turns to credits', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await grantBeta(t, orgId, owner.userId);
    const secret = await newToken(owner, orgId);
    expect((await cli(secret, 'GET', 'ai')).json()).toMatchObject({
      plan: { id: 'FREE' },
      access: { allowed: true },
    });

    // A turn runs on the server's model (the labelled mock in tests) and uses credits.
    const reply = await cli(secret, 'POST', 'chat', question);
    expect(reply.statusCode, reply.body).toBe(200);
    expect(reply.json()).toMatchObject({
      model: expect.any(String),
      usage: { inputTokens: expect.any(Number), outputTokens: expect.any(Number) },
      credits: { used: expect.any(Number), available: expect.any(Number) },
    });
    expect(reply.body).not.toMatch(/sk-ant|apiKey/i);

    // Unknown keys and system prompts from the client are refused.
    expect((await cli(secret, 'POST', 'chat', { ...question, system: 'x' })).statusCode).toBe(400);
  });

  it('shares one AI mode between the CLI and the dashboard', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await setPlan(t, orgId, 'CREATOR');
    const secret = await newToken(owner, orgId);

    const set = await cli(secret, 'PUT', 'ai', { mode: 'own' });
    expect(set.json()).toMatchObject({ plan: { id: 'CREATOR' }, access: { allowed: true } });
    // Own mode must not provide a way around hosted chat's plan gate.
    expect((await cli(secret, 'POST', 'chat', question)).statusCode).toBe(400);
    expect(set.statusCode, set.body).toBe(200);
    const dashboard = await call(t, owner, 'GET', `/v1/orgs/${orgId}/ai-mode`);
    expect(dashboard.json()).toMatchObject({ mode: 'own' });
    const back = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/ai-mode`, { mode: 'credits' });
    expect(back.json()).toMatchObject({ mode: 'credits' });
    expect((await cli(secret, 'GET', 'ai')).json()).toMatchObject({ mode: 'credits' });
    expect((await cli(secret, 'PUT', 'ai', { mode: 'free' })).statusCode).toBe(400);

    // Another studio's members get 404 on the dashboard route.
    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/ai-mode`)).statusCode).toBe(404);
    expect(
      (await call(t, stranger, 'PUT', `/v1/orgs/${orgId}/ai-mode`, { mode: 'own' })).statusCode,
    ).toBe(404);
  });

  it('lists the AI benefits in the public catalog', async () => {
    const catalog = await t.http.inject({ method: 'GET', url: '/v1/billing/catalog' });
    const rows = catalog.json<{ aiBenefits: { key: string }[] }>().aiBenefits;
    expect(rows.map((r) => r.key)).toContain('cli_chat');
  });

  it('keeps the hosted MCP open to the shipLua CLI only for beta testers and Pro and up', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);

    // Individual: the CLI is refused with a reason; other AI tools keep MCP on every plan.
    const refused = await mcp(secret, 'shiplua-cli/0.3.0');
    expect(refused.statusCode, refused.body).toBe(402);
    expect(refused.json()).toMatchObject({
      error: { code: 'plan_limit_reached', message: expect.stringContaining('Pro plan and up') },
    });
    expect((await mcp(secret, 'claude-code/2.1')).statusCode).toBe(200);

    await grantBeta(t, orgId, owner.userId);
    expect((await mcp(secret, 'shiplua-cli/0.3.0')).statusCode).toBe(200);
  });

  it('opens the CLI on Pro without a beta code', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await setPlan(t, orgId, 'CREATOR');
    const secret = await newToken(owner, orgId);
    const response = await mcp(secret, 'shiplua-cli/0.3.0');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json<{ result: { tools: unknown[] } }>().result.tools.length).toBeGreaterThan(
      0,
    );
  });
});

describe('shiplua chat feature list', () => {
  it("lists the token's own studio, with plan locks and web-only items, and needs a token", async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);
    // Someone else's studio and token: each sees only its own plan and role.
    const other = await signup(t);
    const otherOrg = await createOrg(t, other);
    const otherSecret = await newToken(other, otherOrg);

    expect((await cli(null, 'GET', 'features')).statusCode).toBe(401);
    expect((await cli('shiplua_not-a-token', 'GET', 'features')).statusCode).toBe(401);
    const response = await cli(secret, 'GET', 'features');
    expect(response.statusCode, response.body).toBe(200);
    const body = response.json<{
      plan: { id: string };
      role: string;
      features: { key: string; status: string; ai: string; locks: { kind: string }[] }[];
      warnings: string[];
    }>();
    expect(body.plan.id).toBe('FREE');
    expect(body.role).toBe('OWNER');
    const byKey = Object.fromEntries(body.features.map((f) => [f.key, f]));
    expect(byKey.scheduled_agents).toMatchObject({ status: 'locked', ai: 'never' });
    expect(byKey.scheduled_agents?.locks.map((l) => l.kind)).toContain('plan');
    expect(byKey.experiments_launch).toMatchObject({ status: 'approval', ai: 'never' });
    expect(byKey.billing).toMatchObject({ ai: 'never' });
    expect(byKey.analytics).toMatchObject({ status: 'available', ai: 'does' });
    expect(body.warnings.some((w) => w.includes('Market'))).toBe(true);

    const theirs = await cli(otherSecret, 'GET', 'features');
    expect(theirs.statusCode).toBe(200);
    expect(theirs.json<{ role: string }>().role).toBe('OWNER');
  });
});
