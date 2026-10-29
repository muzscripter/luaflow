import { randomUUID } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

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
  it('keeps the CLI to beta testers and Pro, and charges chat turns to credits', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);

    expect((await cli(null, 'GET', 'ai')).statusCode).toBe(401);
    const free = await cli(secret, 'GET', 'ai');
    expect(free.statusCode, free.body).toBe(200);
    expect(free.json()).toMatchObject({
      mode: 'credits',
      plan: { id: 'FREE' },
      access: { allowed: false },
      credits: { hardCap: 500 },
    });
    const refused = await cli(secret, 'POST', 'chat', question);
    expect(refused.statusCode, refused.body).toBe(402);

    // Pro: the CLI opens and a turn runs on the server's model (the labelled mock in tests).
    await withTenant(t.db, orgId, (tx) =>
      tx.billingAccount.update({ where: { orgId }, data: { plan: 'CREATOR', status: 'ACTIVE' } }),
    );
    expect((await cli(secret, 'GET', 'ai')).json()).toMatchObject({ access: { allowed: true } });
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
    const secret = await newToken(owner, orgId);

    const set = await cli(secret, 'PUT', 'ai', { mode: 'own' });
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

    // Free: the CLI is refused with a reason; other AI tools keep MCP on every plan.
    const refused = await mcp(secret, 'shiplua-cli/0.2.0');
    expect(refused.statusCode, refused.body).toBe(402);
    expect(refused.json()).toMatchObject({
      error: { code: 'plan_limit_reached', message: expect.stringContaining('Pro plan and up') },
    });
    expect((await mcp(secret, 'claude-code/2.1')).statusCode).toBe(200);

    // A beta tester gets the CLI on Free.
    const code = await t.db.betaCode.create({
      data: {
        id: randomUUID(),
        codeHash: randomUUID(),
        prefix: 'BETA-CLI',
        label: 'cli gate',
        credits: 0,
        maxUses: 1,
        createdById: owner.userId,
      },
    });
    await withTenant(t.db, orgId, (tx) =>
      tx.betaRedemption.create({
        data: { id: randomUUID(), codeId: code.id, orgId, userId: owner.userId },
      }),
    );
    expect((await mcp(secret, 'shiplua-cli/0.2.0')).statusCode).toBe(200);
  });

  it('opens the CLI on Pro without a beta code', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);
    await withTenant(t.db, orgId, (tx) =>
      tx.billingAccount.upsert({
        where: { orgId },
        create: {
          orgId,
          plan: 'CREATOR',
          status: 'ACTIVE',
          periodStart: new Date(),
          periodEnd: new Date(Date.now() + 30 * 86_400_000),
        },
        update: { plan: 'CREATOR', status: 'ACTIVE' },
      }),
    );
    const response = await mcp(secret, 'shiplua-cli/0.2.0');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json<{ result: { tools: unknown[] } }>().result.tools.length).toBeGreaterThan(
      0,
    );
  });
});
