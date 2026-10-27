import { withTenant } from '@luaflow/db';
import type { FixService } from '@luaflow/review';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIXES } from '../src/common/tokens.js';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const plugin = (
  method: 'GET' | 'POST',
  url: string,
  token: string,
  payload?: unknown,
  headers: Record<string, string> = {},
) =>
  t.http.inject({
    method,
    url,
    headers: {
      'user-agent': 'RobloxStudio/WinInet',
      authorization: `Bearer ${token}`,
      ...(payload !== undefined && !Buffer.isBuffer(payload)
        ? { 'content-type': 'application/json' }
        : {}),
      ...headers,
    },
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
  });

const SNAPSHOT = Buffer.from(
  JSON.stringify({
    placeName: 'Obby',
    scripts: [
      {
        path: 'StarterPlayer.StarterPlayerScripts.Spinner',
        className: 'LocalScript',
        source:
          'local RunService = game:GetService("RunService")\nwhile true do\n\tlocal part = Instance.new("Part")\n\tpart.Parent = workspace\nend\n',
      },
      { path: 'ServerScriptService.Hello', className: 'Script', source: 'print("hi")' },
    ],
    instances: [],
  }),
);

/** An experience with a Studio signed in to it and a stored health report with one alert. */
async function setup(): Promise<{
  owner: Client;
  orgId: string;
  projectId: string;
  token: string;
}> {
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
  return { owner, orgId, projectId, token };
}

describe('AI fix suggestions from Studio', () => {
  it('suggests edits for a measured problem and records what the person decided', async () => {
    const { token } = await setup();
    const signals = await plugin('GET', '/v1/studio/fix-signals', token);
    expect(signals.statusCode).toBe(200);
    const { items, available } = signals.json<{
      available: boolean;
      items: { id: string; focus: string; isMock: boolean }[];
    }>();
    expect(available).toBe(true);
    expect(items).toEqual([
      expect.objectContaining({ source: 'health', focus: 'client_crash', isMock: true }),
    ]);
    const signalId = items[0]?.id ?? '';

    const unknown = await plugin('POST', '/v1/studio/fixes?signalId=health:x:y', token, SNAPSHOT, {
      'content-type': 'application/octet-stream',
    });
    expect(unknown.statusCode).toBe(404);

    const asked = await plugin(
      'POST',
      `/v1/studio/fixes?signalId=${encodeURIComponent(signalId)}`,
      token,
      SNAPSHOT,
      { 'content-type': 'application/octet-stream' },
    );
    expect(asked.statusCode).toBe(202);
    const fix = asked.json<{ fix: { id: string; status: string; scriptCount: number } }>().fix;
    expect(fix).toMatchObject({ status: 'QUEUED', scriptCount: 1 });
    expect(t.jobs.sent.some((job) => job.type === 'fix.run')).toBe(true);

    const orgId = (await plugin('GET', '/v1/studio/me', token)).json<{
      link: { org: { id: string } };
    }>().link.org.id;
    await t.app.get<FixService>(FIXES).execute(orgId, fix.id, { lastAttempt: true });

    const done = await plugin('GET', `/v1/studio/fixes/${fix.id}`, token);
    const result = done.json<{
      fix: {
        status: string;
        isMock: boolean;
        proposals: { index: number; scriptPath: string; line: number; find: string }[];
      };
    }>().fix;
    expect(result.status).toBe('SUCCEEDED');
    expect(result.isMock).toBe(true);
    expect(result.proposals).toEqual([
      expect.objectContaining({
        index: 0,
        scriptPath: 'StarterPlayer.StarterPlayerScripts.Spinner',
        line: 2,
        find: 'while true do',
      }),
    ]);
    // The source is erased once the run ends.
    const row = await withTenant(t.db, orgId, (tx) =>
      tx.fixSuggestion.findFirst({ where: { id: fix.id } }),
    );
    expect(row?.sealedSource).toBeNull();

    const decide = (decision: string) =>
      plugin('POST', `/v1/studio/fixes/${fix.id}/proposals/0/decision`, token, { decision });
    const applied = await decide('applied');
    expect(applied.statusCode).toBe(200);
    expect(applied.json()).toMatchObject({ fix: { proposals: [{ decision: 'applied' }] } });
    expect((await decide('applied')).statusCode).toBe(200);
    expect((await decide('dismissed')).statusCode).toBe(409);
    expect((await decide('merged')).statusCode).toBe(400);
    expect(
      (
        await plugin('POST', `/v1/studio/fixes/${fix.id}/proposals/5/decision`, token, {
          decision: 'applied',
        })
      ).statusCode,
    ).toBe(404);
  });

  it('never shows one studio the fix suggestions of another', async () => {
    const first = await setup();
    const second = await setup();
    const signalId = (await plugin('GET', '/v1/studio/fix-signals', first.token)).json<{
      items: { id: string }[];
    }>().items[0]?.id;
    const asked = await plugin(
      'POST',
      `/v1/studio/fixes?signalId=${encodeURIComponent(signalId ?? '')}`,
      first.token,
      SNAPSHOT,
      { 'content-type': 'application/octet-stream' },
    );
    const fixId = asked.json<{ fix: { id: string } }>().fix.id;
    expect((await plugin('GET', `/v1/studio/fixes/${fixId}`, second.token)).statusCode).toBe(404);
    expect(
      (
        await plugin('POST', `/v1/studio/fixes/${fixId}/proposals/0/decision`, second.token, {
          decision: 'applied',
        })
      ).statusCode,
    ).toBe(404);
    // Another studio's problem cannot be named either.
    const crossSignal = await plugin(
      'POST',
      `/v1/studio/fixes?signalId=${encodeURIComponent(signalId ?? '')}`,
      second.token,
      SNAPSHOT,
      { 'content-type': 'application/octet-stream' },
    );
    expect(crossSignal.statusCode).toBe(404);
  });
});
