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

const question = {
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Is my SDK current?' }] }],
  tools: [{ name: 'check_update', description: 'Versions', input_schema: { type: 'object' } }],
};

describe('shiplua chat and the AI mode', () => {
  it('allows metered Free and paid CLI chat, and charges turns to credits', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);

    expect((await cli(null, 'GET', 'ai')).statusCode).toBe(401);
    const free = await cli(secret, 'GET', 'ai');
    expect(free.statusCode, free.body).toBe(200);
    expect(free.json()).toMatchObject({
      mode: 'credits',
      plan: { id: 'FREE' },
      access: { allowed: true },
      credits: { hardCap: 500 },
    });
    const freeReply = await cli(secret, 'POST', 'chat', question);
    expect(freeReply.statusCode, freeReply.body).toBe(200);
    expect(free.json()).toMatchObject({
      hostedModel: 'claude-haiku-5-5',
      hostedModelName: 'shipLua Quick',
    });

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

  it('pauses only hosted AI at zero credits while games and analytics still work', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);
    // Consume the one-time setup grant path before exhausting the balance.
    const initial = await cli(secret, 'POST', 'chat', question);
    expect(initial.statusCode, initial.body).toBe(200);
    await withTenant(t.db, orgId, (tx) =>
      tx.creditBucket.updateMany({ where: { orgId }, data: { remaining: 0 } }),
    );
    expect((await cli(secret, 'GET', 'ai')).json()).toMatchObject({ credits: { available: 0 } });
    const blocked = await cli(secret, 'POST', 'chat', question);
    expect(blocked.statusCode, blocked.body).toBe(402);
    const game = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Still available',
    });
    expect(game.statusCode, game.body).toBe(201);
    const projectId = game.json<{ project: { id: string } }>().project.id;
    const metrics = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/metrics`,
    );
    expect(metrics.statusCode, metrics.body).toBe(200);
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
});
