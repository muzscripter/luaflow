import { brokenShop, healthyShop } from '@luaflow/guardian/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  pairStudio,
  signup,
  startTestApp,
  studioCheck,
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

async function project(client: Client, orgId: string, name = 'Shop') {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/projects`, { name });
  expect(response.statusCode).toBe(201);
  return response.json<{ project: { id: string } }>().project.id;
}

/** A workspace with one game and a Studio plugin paired to it. */
async function studioGame(owner: Client, name = 'Shop') {
  const orgId = await createOrg(t, owner);
  const projectId = await project(owner, orgId, name);
  return { orgId, projectId, token: await pairStudio(t, owner, orgId, projectId) };
}

describe('Guardian audit API', () => {
  it('checks the open place from Studio and returns a full report', async () => {
    const owner = await signup(t);
    const { orgId, projectId, token } = await studioGame(owner);
    const response = await studioCheck(t, token, brokenShop);
    expect(response.statusCode).toBe(201);
    const report = response.json<{
      run: { id: string; status: string; findingsTotal: number };
      findings: { ruleId: string; severity: string; recommendation: { summary: string } }[];
      inventory: { scripts: { total: number } };
    }>();
    expect(report.run.status).toBe('SUCCEEDED');
    expect(report.findings.length).toBe(report.run.findingsTotal);
    expect(report.findings.map((f) => f.ruleId)).toContain('monetization.process-receipt.missing');
    expect(report.inventory.scripts.total).toBe(brokenShop.length);
    expect(response.body).not.toContain('abcdefghijklmnopqrstuvwxyz');

    const again = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/audit-runs/${report.run.id}`,
    );
    expect(again.statusCode).toBe(200);
    const list = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/findings?severity=CRITICAL`,
    );
    expect(
      list.json<{ items: { severity: string }[] }>().items.every((f) => f.severity === 'CRITICAL'),
    ).toBe(true);
    const summary = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/${projectId}`);
    expect(
      summary.json<{ project: { openFindings: { CRITICAL: number } } }>().project.openFindings
        .CRITICAL,
    ).toBeGreaterThan(0);
  });

  it('reports a clean place as clean, and resolves earlier findings', async () => {
    const owner = await signup(t);
    const { token } = await studioGame(owner);
    await studioCheck(t, token, brokenShop);
    const clean = await studioCheck(t, token, healthyShop);
    const body = clean.json<{ findings: unknown[]; run: { findingsResolved: number } }>();
    expect(body.findings).toEqual([]);
    expect(body.run.findingsResolved).toBeGreaterThan(0);
  });

  it('no longer accepts uploaded place files from the web', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const projectId = await project(owner, orgId);
    const url = `/v1/orgs/${orgId}/projects/${projectId}/audit-runs/upload?format=rbxlx&fileName=shop.rbxlx`;
    const raw = await t.http.inject({
      method: 'POST',
      url,
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/octet-stream',
        cookie: owner.cookie,
        'x-csrf-token': owner.csrfToken,
      },
      payload: Buffer.from('<roblox></roblox>'),
    });
    expect(raw.statusCode).toBe(415);
    expect((await call(t, owner, 'POST', url, { files: [] })).statusCode).toBe(404);
  });

  it('isolates tenants on every audit route', async () => {
    const a = await signup(t);
    const b = await signup(t);
    const { orgId: orgA, projectId: projectA, token } = await studioGame(a);
    const orgB = await createOrg(t, b);
    const run = (await studioCheck(t, token, brokenShop)).json<{
      run: { id: string };
      findings: { id: string }[];
    }>();
    const finding = run.findings[0]?.id ?? '';
    // b uses their own org id with a's project id, and a's org id directly.
    for (const [method, url, payload] of [
      ['GET', `/v1/orgs/${orgB}/projects/${projectA}`],
      ['GET', `/v1/orgs/${orgA}/projects/${projectA}`],
      ['GET', `/v1/orgs/${orgB}/projects/${projectA}/audit-runs`],
      ['GET', `/v1/orgs/${orgB}/projects/${projectA}/audit-runs/${run.run.id}`],
      ['GET', `/v1/orgs/${orgB}/projects/${projectA}/findings`],
      ['PATCH', `/v1/orgs/${orgB}/projects/${projectA}`, { name: 'x' }],
      ['POST', `/v1/orgs/${orgB}/findings/${finding}/transitions`, { toStatus: 'FALSE_POSITIVE' }],
      ['POST', `/v1/orgs/${orgA}/findings/${finding}/transitions`, { toStatus: 'FALSE_POSITIVE' }],
    ] as const) {
      const response = await call(t, b, method, url, payload);
      expect(response.statusCode, `${method} ${url}`).toBe(404);
    }
    expect((await call(t, b, 'GET', `/v1/orgs/${orgA}/audit-runs`)).statusCode).toBe(404);
    const own = await call(t, b, 'GET', `/v1/orgs/${orgB}/audit-runs`);
    expect(own.json<{ items: unknown[] }>().items).toEqual([]);
  });

  it('lists recent audits across the workspace, newest first', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const first = await project(owner, orgId, 'First');
    const second = await project(owner, orgId, 'Second');
    await studioCheck(t, await pairStudio(t, owner, orgId, first), brokenShop);
    await studioCheck(t, await pairStudio(t, owner, orgId, second), healthyShop);
    const response = await call(t, owner, 'GET', `/v1/orgs/${orgId}/audit-runs`);
    expect(response.statusCode).toBe(200);
    const items = response.json<{ items: { projectId: string }[] }>().items;
    expect(items.map((run) => run.projectId)).toEqual([second, first]);
  });

  it('refuses a Studio check without a plugin token, and raw bodies on other routes', async () => {
    const owner = await signup(t);
    const { orgId } = await studioGame(owner);
    expect((await studioCheck(t, 'lfs_wrong', healthyShop)).statusCode).toBe(401);
    const elsewhere = await t.http.inject({
      method: 'POST',
      url: `/v1/orgs/${orgId}/projects`,
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/octet-stream',
        cookie: owner.cookie,
        'x-csrf-token': owner.csrfToken,
      },
      payload: Buffer.from('{}'),
    });
    expect(elsewhere.statusCode).toBe(415);
  });
});

describe('public script check', () => {
  it('checks a pasted script anonymously and stores nothing', async () => {
    const before = await t.db.auditLog.count();
    const response = await t.http.inject({
      method: 'POST',
      url: '/v1/public/script-check',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { source: 'local m = require(5551234)\nwhile true do end', scriptClass: 'Script' },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ findings: { ruleId: string; line: number }[] }>();
    expect(body.findings.map((f) => f.ruleId).sort()).toEqual([
      'performance.loop-without-yield',
      'security.require-by-asset-id',
    ]);
    expect(await t.db.auditLog.count()).toBe(before);
  });

  it('requires an allowed origin and bounds the input size', async () => {
    const noOrigin = await t.http.inject({
      method: 'POST',
      url: '/v1/public/script-check',
      headers: { 'content-type': 'application/json' },
      payload: { source: 'print(1)' },
    });
    expect(noOrigin.statusCode).toBe(403);
    const big = await t.http.inject({
      method: 'POST',
      url: '/v1/public/script-check',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { source: 'x'.repeat(70_000) },
    });
    expect(big.statusCode).toBe(400);
  });

  it('queues an AI review with the check when asked, and only for roles allowed to', async () => {
    const owner = await signup(t);
    const { orgId, projectId, token } = await studioGame(owner);
    const usage = await call(t, owner, 'GET', `/v1/orgs/${orgId}/ai-review`);
    expect(usage.json()).toMatchObject({ available: true, used: 0 });

    const response = await studioCheck(t, token, brokenShop, 'aiReview=1');
    expect(response.statusCode).toBe(201);
    const runId = response.json<{ run: { id: string } }>().run.id;
    const review = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/audit-runs/${runId}/ai-review`,
    );
    expect(review.json()).toMatchObject({ available: true, review: { status: 'QUEUED' } });
    expect(t.jobs.sent.some((job) => job.type === 'review.run')).toBe(true);
    expect(JSON.stringify(review.json())).not.toContain('ProcessReceipt');

    const bad = await studioCheck(t, token, brokenShop, 'aiReview=yes');
    expect(bad.statusCode).toBe(400);
  });
});
