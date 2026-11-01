import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  // A small allowance so the test reaches the limit quickly; production defaults are larger.
  t = await startTestApp({
    AI_PLAN_TERMS: '{"FREE":{"cliMessages":2,"monthlyCredits":200,"hostedTiers":["lite"]}}',
  });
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

function cli(secret: string, method: 'GET' | 'POST', path: string, body?: unknown) {
  return t.http.inject({
    method,
    url: `/v1/cli/${path}`,
    headers: {
      authorization: `Bearer ${secret}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { payload: body as Record<string, unknown> }),
  });
}

const typed = (text: string) => ({
  messages: [{ role: 'user', content: [{ type: 'text', text }] }],
  tools: [],
});
const toolStep = {
  messages: [
    { role: 'user', content: [{ type: 'text', text: 'Check my SDK' }] },
    {
      role: 'assistant',
      content: [{ type: 'tool_use', id: 't1', name: 'check_update', input: {} }],
    },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'current' }] },
  ],
  tools: [{ name: 'check_update', description: 'Versions', input_schema: { type: 'object' } }],
};

describe('shiplua chat message allowance', () => {
  it('counts typed messages, refuses with a one-line reason at the limit, and resets', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);

    const before = (await cli(secret, 'GET', 'ai')).json<{ messages: unknown }>();
    expect(before.messages).toMatchObject({ used: 0, limit: 2, resetsAt: expect.any(String) });

    const first = await cli(secret, 'POST', 'chat', typed('Hello'));
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ messages: { used: 1, limit: 2 } });

    // Tool results the server never asked for (no continuation token) count as a message, so
    // a made-up conversation can't run the hosted model for free. Real tool steps carry the
    // server's token and are covered by cli-chat-access.test.ts.
    const step = await cli(secret, 'POST', 'chat', toolStep);
    expect(step.statusCode, step.body).toBe(200);
    expect(step.json()).toMatchObject({ messages: { used: 2, limit: 2 } });
    const forged = await cli(secret, 'POST', 'chat', {
      ...toolStep,
      continuation: 'not-a-real-continuation-token',
    });
    expect(forged.statusCode).toBe(402);

    const refused = await cli(secret, 'POST', 'chat', typed('One more'));
    expect(refused.statusCode).toBe(402);
    const message = refused.json<{ error: { code: string; message: string } }>().error;
    expect(message.code).toBe('plan_limit_reached');
    expect(message.message).toMatch(/used all 2 hosted chat messages on Individual/);
    expect(message.message).toMatch(/reset on/);
    expect(message.message).toMatch(/\/pricing/);
    expect(message.message).toMatch(/shiplua ai use own/);
    // Everything else keeps working at the limit.
    expect((await cli(secret, 'GET', 'ai')).statusCode).toBe(200);

    // A new billing period starts the count again.
    await withTenant(t.db, orgId, (tx) =>
      tx.billingAccount.update({
        where: { orgId },
        data: {
          periodStart: new Date(Date.now() - 40 * 86_400_000),
          periodEnd: new Date(Date.now() - 10 * 86_400_000),
        },
      }),
    );
    const renewed = await cli(secret, 'POST', 'chat', typed('New month'));
    expect(renewed.statusCode, renewed.body).toBe(200);
    expect(renewed.json()).toMatchObject({ messages: { used: 1, limit: 2 } });
  });

  it('keeps the count per studio', async () => {
    const owner = await signup(t);
    const a = await createOrg(t, owner);
    const b = await createOrg(t, owner);
    const secretA = await newToken(owner, a);
    const secretB = await newToken(owner, b);
    expect((await cli(secretA, 'POST', 'chat', typed('A'))).statusCode).toBe(200);
    expect((await cli(secretA, 'POST', 'chat', typed('A2'))).statusCode).toBe(200);
    expect((await cli(secretA, 'POST', 'chat', typed('A3'))).statusCode).toBe(402);
    const other = await cli(secretB, 'GET', 'ai');
    expect(other.json()).toMatchObject({ messages: { used: 0, limit: 2 } });
  });
});
