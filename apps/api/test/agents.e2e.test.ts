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
  // No job transport: runs execute in-process with the demo model, so the loop can be observed.
  t = await startTestApp({}, { jobs: null });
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

interface Run {
  id: string;
  status: string;
  headline: string | null;
  conclusion: string | null;
  isMock: boolean;
  toolCalls: number;
  proposals: number;
  trigger: string;
  steps: { kind: string; toolName: string | null; decision: string | null }[];
  drafts: unknown[];
}

async function waitForRun(client: Client, orgId: string, runId: string): Promise<Run> {
  for (let i = 0; i < 100; i++) {
    const response = await call(t, client, 'GET', `/v1/orgs/${orgId}/agent-runs/${runId}`);
    expect(response.statusCode, response.body).toBe(200);
    const run = response.json<{ run: Run }>().run;
    if (run.status !== 'QUEUED' && run.status !== 'RUNNING') {
      return run;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('run never finished');
}

const agentBody = {
  name: 'Morning watcher',
  template: 'STUDIO_WATCHER',
  instructions: 'Keep it short.',
  reads: ['get_briefing', 'list_tasks'],
  canPropose: true,
  schedule: 'DAILY',
};

describe('agents API', () => {
  it('creates an agent, runs it with every step recorded, and answers a question', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);

    const listed = await call(t, owner, 'GET', `/v1/orgs/${orgId}/agents`);
    expect(listed.json()).toMatchObject({ items: [], provider: 'mock' });

    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents`, agentBody);
    expect(created.statusCode, created.body).toBe(201);
    const agent = created.json<{ agent: { id: string; enabled: boolean; lastRun: null } }>().agent;
    expect(agent).toMatchObject({ enabled: true, lastRun: null, pendingProposals: 0 });

    const started = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents/${agent.id}/runs`);
    expect(started.statusCode, started.body).toBe(202);
    const runId = started.json<{ run: { id: string; trigger: string } }>().run.id;
    const run = await waitForRun(owner, orgId, runId);
    expect(run).toMatchObject({
      status: 'SUCCEEDED',
      trigger: 'MANUAL',
      isMock: true,
      toolCalls: 2,
      proposals: 0,
      drafts: [],
    });
    expect(run.headline).toContain('Demo');
    expect(run.steps.map((s) => [s.kind, s.toolName, s.decision])).toEqual([
      ['MODEL', null, null],
      ['TOOL', 'get_briefing', 'ALLOWED'],
      ['MODEL', null, null],
      ['TOOL', 'list_tasks', 'ALLOWED'],
      ['MODEL', null, null],
    ]);

    const after = await call(t, owner, 'GET', `/v1/orgs/${orgId}/agents/${agent.id}`);
    expect(after.json<{ agent: { lastRun: { status: string } } }>().agent.lastRun).toMatchObject({
      status: 'SUCCEEDED',
    });

    const asked = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agent-runs`, {
      question: 'What needs my attention today?',
    });
    expect(asked.statusCode, asked.body).toBe(202);
    const answer = await waitForRun(owner, orgId, asked.json<{ run: { id: string } }>().run.id);
    expect(answer).toMatchObject({ status: 'SUCCEEDED', trigger: 'QUESTION', proposals: 0 });

    const runs = await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-runs?agentId=${agent.id}`);
    expect(runs.json<{ items: { id: string }[] }>().items.map((r) => r.id)).toEqual([runId]);

    const patched = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/agents/${agent.id}`, {
      enabled: false,
      schedule: 'NONE',
    });
    expect(patched.json<{ agent: { enabled: boolean } }>().agent.enabled).toBe(false);

    const removed = await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/agents/${agent.id}`);
    expect(removed.statusCode, removed.body).toBe(204);
    // Runs outlive their agent so history stays readable.
    const kept = await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-runs/${runId}`);
    expect(kept.json<{ run: { agent: null } }>().run.agent).toBeNull();
  });

  it('keeps roles and studios apart', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const developer = await signup(t);
    const viewer = await signup(t);
    await invite(owner, orgId, developer, 'DEVELOPER');
    await invite(owner, orgId, viewer, 'VIEWER');

    // Developers run agents but cannot create or schedule them; viewers only look.
    expect(
      (await call(t, developer, 'POST', `/v1/orgs/${orgId}/agents`, agentBody)).statusCode,
    ).toBe(403);
    expect((await call(t, viewer, 'GET', `/v1/orgs/${orgId}/agents`)).statusCode).toBe(200);
    expect(
      (await call(t, viewer, 'POST', `/v1/orgs/${orgId}/agent-runs`, { question: 'Anything?' }))
        .statusCode,
    ).toBe(403);

    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents`, agentBody);
    const agentId = created.json<{ agent: { id: string } }>().agent.id;
    const started = await call(t, developer, 'POST', `/v1/orgs/${orgId}/agents/${agentId}/runs`);
    expect(started.statusCode, started.body).toBe(202);
    const run = await waitForRun(developer, orgId, started.json<{ run: { id: string } }>().run.id);
    expect(run.status).toBe('SUCCEEDED');

    // Another studio sees none of it.
    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/agents`)).statusCode).toBe(404);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${otherOrg}/agent-runs/${run.id}`)).statusCode,
    ).toBe(404);

    // Bad input is refused before anything is saved.
    const bad = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agents`, {
      ...agentBody,
      reads: ['list_tasks', 'list_tasks'],
    });
    expect(bad.statusCode).toBe(400);
  });
});
