import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, lastMailToken, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function experience(t: TestApp, client: Awaited<ReturnType<typeof signup>>, orgId: string) {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
  return response.json<{ project: { id: string } }>().project.id;
}

describe('assistant API', () => {
  it('saves a profile, imports feedback and queues an answer', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await experience(t, owner, orgId);
    const base = `/v1/orgs/${orgId}/projects/${projectId}`;

    const profile = await call(t, owner, 'PUT', `${base}/profile`, {
      genre: 'Obby',
      audience: '',
      coreLoop: 'Jump, die, retry',
      goals: null,
      monetizationNotes: null,
      updateCadence: 'WEEKLY',
      nextUpdateAt: null,
    });
    expect(profile.statusCode).toBe(200);
    expect(profile.json<{ profile: { audience: null; genre: string } }>().profile).toMatchObject({
      genre: 'Obby',
      audience: null,
    });

    const imported = await call(t, owner, 'POST', `${base}/feedback`, {
      source: 'DISCORD',
      items: [{ body: 'Stage 7 is unfair' }, { body: 'stage 7 is UNFAIR' }],
    });
    expect(imported.json()).toEqual({ added: 1, duplicates: 1 });

    const settings = await call(t, owner, 'GET', `/v1/orgs/${orgId}/assistant/settings`);
    expect(settings.json<{ settings: { provider: string } }>().settings.provider).toBe('mock');

    const started = await call(t, owner, 'POST', `${base}/assistant/runs`, { task: 'UPDATE_PLAN' });
    expect(started.statusCode).toBe(202);
    const run = started.json<{ run: { id: string; isMock: boolean } }>().run;
    expect(run.isMock).toBe(true);
    expect(t.jobs.sent.some((job) => job.type === 'assistant.run')).toBe(true);

    const question = await call(t, owner, 'POST', `${base}/assistant/runs`, { task: 'QUESTION' });
    expect(question.statusCode).toBe(400);
  });

  it('keeps roles and workspaces apart', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await experience(t, owner, orgId);
    const base = `/v1/orgs/${orgId}/projects/${projectId}`;

    const viewer = await signup(t);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: viewer.email,
      role: 'VIEWER',
    });
    const token = lastMailToken(t, 'invitation');
    await call(t, viewer, 'POST', '/v1/invitations/accept', { token });
    expect((await call(t, viewer, 'GET', `${base}/feedback`)).statusCode).toBe(200);
    expect(
      (await call(t, viewer, 'POST', `${base}/assistant/runs`, { task: 'UPDATE_PLAN' })).statusCode,
    ).toBe(403);
    expect(
      (
        await call(t, viewer, 'PUT', `/v1/orgs/${orgId}/assistant/settings`, {
          enabled: false,
          shareFeedback: true,
          shareAuditFacts: true,
          monthlyRunLimit: 5,
          playerNoteStyle: null,
        })
      ).statusCode,
    ).toBe(403);

    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', `${base}/feedback`)).statusCode).toBe(404);
    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${otherOrg}/projects/${projectId}/feedback`))
        .statusCode,
    ).toBe(404);
  });
});
