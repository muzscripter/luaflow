import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({
    AI_PLAN_TERMS:
      '{"FREE":{"cliChat":true,"cliMessages":1,"monthlyCredits":200,"hostedTiers":["lite"]}}',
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

const stream = (secret: string, text: string) =>
  t.http.inject({
    method: 'POST',
    url: '/v1/cli/chat/stream',
    headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    payload: { messages: [{ role: 'user', content: [{ type: 'text', text }] }], tools: [] },
  });

describe('shiplua chat streaming', () => {
  it('answers a turn without text as plain JSON, counted like cli/chat', async () => {
    // The demo model answers with a tool call only, so nothing is streamed and the reply is the
    // same JSON as cli/chat. Text streaming itself is covered by anthropic-model.test.ts.
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const secret = await newToken(owner, orgId);

    const first = await stream(secret, 'Hello');
    expect(first.statusCode, first.body).toBe(200);
    expect(first.headers['content-type']).toMatch(/application\/json/);
    expect(first.json()).toMatchObject({
      messages: { used: 1, limit: 1 },
      content: expect.any(Array),
    });

    // Refusals happen before any byte, so they keep their status and JSON body.
    const refused = await stream(secret, 'Again');
    expect(refused.statusCode).toBe(402);
    expect(refused.json<{ error: { code: string } }>().error.code).toBe('plan_limit_reached');
  });

  it('turns down a request without a valid token', async () => {
    const response = await stream('shiplua_not-a-token', 'Hi');
    expect(response.statusCode).toBe(401);
  });
});
