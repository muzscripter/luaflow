import { withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

// The real default: Individual (Free) gets no shipLua-hosted AI. Other suites give Free the old
// allowance through AI_PLAN_TERMS; this one clears that override.
let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({ AI_PLAN_TERMS: '{}' });
});
afterAll(async () => {
  await t.close();
});

describe('Individual (Free) has no shipLua AI', () => {
  it('refuses the plan assistant and hides AI review, and the pricing table says own key only', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;

    const run = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/projects/${projectId}/assistant/runs`,
      {
        task: 'UPDATE_PLAN',
      },
    );
    expect(run.statusCode, run.body).toBe(402);
    expect(run.body).toContain('Your plan has no shipLua AI');
    expect(t.jobs.sent.some((job) => job.type === 'assistant.run')).toBe(false);

    const review = await call(t, owner, 'GET', `/v1/orgs/${orgId}/ai-review`);
    expect(review.json()).toMatchObject({ available: false, freeAudit: { remaining: 0 } });

    const catalog = await t.http.inject({ method: 'GET', url: '/v1/billing/catalog' });
    const rows = catalog.json<{ aiBenefits: { key: string; values: Record<string, string> }[] }>()
      .aiBenefits;
    const free = (key: string) => rows.find((row) => row.key === key)?.values.FREE;
    expect(free('hosted_models')).toBe('Your own key only');
    expect(free('hosted_ai')).toBe('—');
    expect(free('own_ai')).toBe('Included');
  });

  it('refuses AI fix suggestions from Studio', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    const started = await t.http.inject({
      method: 'POST',
      url: '/v1/studio/pairings',
      headers: { 'content-type': 'application/json' },
      payload: { placeName: 'Obby' },
    });
    const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
      userCode,
      projectId,
    });
    const claim = await t.http.inject({
      method: 'POST',
      url: '/v1/studio/pairings/claim',
      headers: { 'content-type': 'application/json' },
      payload: { deviceCode },
    });
    const token = claim.json<{ token: string }>().token;
    await withTenant(t.db, orgId, (tx) =>
      tx.healthReport.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          status: 'SUCCEEDED',
          isMock: true,
          alerts: [
            {
              check: 'crash-rate-rising',
              severity: 'high',
              title: 'Client crash rate is rising',
              detail: 'Crashes per 15 minutes rose from 0.4% to 1.1%.',
              advice: 'Look at what changed in the last update.',
            },
          ],
          charts: [],
          finishedAt: new Date(),
        },
      }),
    );
    const headers = { 'user-agent': 'RobloxStudio/WinInet', authorization: `Bearer ${token}` };
    const signals = await t.http.inject({ method: 'GET', url: '/v1/studio/fix-signals', headers });
    const signalId = signals.json<{ items: { id: string }[] }>().items[0]?.id ?? '';
    const snapshot = Buffer.from(
      JSON.stringify({
        placeName: 'Obby',
        scripts: [
          { path: 'ServerScriptService.Hello', className: 'Script', source: 'print("hi")' },
        ],
        instances: [],
      }),
    );
    const asked = await t.http.inject({
      method: 'POST',
      url: `/v1/studio/fixes?signalId=${encodeURIComponent(signalId)}`,
      headers: { ...headers, 'content-type': 'application/octet-stream' },
      payload: snapshot,
    });
    expect(asked.statusCode, asked.body).toBe(402);
    expect(asked.body).toContain('Your plan has no shipLua AI');
    expect(t.jobs.sent.some((job) => job.type === 'fix.run')).toBe(false);
  });
});
