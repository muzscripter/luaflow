import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const plugin = (
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  token: string | null,
  payload?: unknown,
  headers: Record<string, string> = {},
) =>
  t.http.inject({
    method,
    url,
    headers: {
      'user-agent': 'RobloxStudio/WinInet',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(payload !== undefined && !Buffer.isBuffer(payload)
        ? { 'content-type': 'application/json' }
        : {}),
      ...headers,
    },
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
  });

const SNAPSHOT = {
  placeName: 'Tycoon',
  scripts: [
    {
      path: 'ServerScriptService.Data',
      className: 'Script',
      source: `local DataStoreService = game:GetService("DataStoreService")
local store = DataStoreService:GetDataStore("Coins")
game.Players.PlayerAdded:Connect(function(player)
\tlocal ok, coins = pcall(function() return store:GetAsync(player.UserId) end)
end)
game.Players.PlayerRemoving:Connect(function(player)
\tpcall(function() store:SetAsync(player.UserId, 1) end)
end)
game:BindToClose(function() end)
`,
    },
    {
      path: 'StarterPlayer.StarterPlayerScripts.Ui',
      className: 'LocalScript',
      source: 'print("hi")',
    },
  ],
  instances: [{ path: 'ReplicatedStorage.Remotes.Buy', className: 'RemoteEvent' }],
};

describe('Studio plugin API', () => {
  it('signs in with a code, audits the open place and asks the assistant', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Tycoon' });
    const projectId = created.json<{ project: { id: string } }>().project.id;

    const started = await plugin('POST', '/v1/studio/pairings', null, { placeName: 'Tycoon' });
    expect(started.statusCode).toBe(201);
    const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
    expect(
      (await plugin('POST', '/v1/studio/pairings/claim', null, { deviceCode })).json(),
    ).toEqual({ status: 'pending' });

    // The code can be typed with or without the dash, in any case.
    const lookup = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/studio/pairings/${userCode.replace('-', '').toLowerCase()}`,
    );
    expect(lookup.statusCode).toBe(200);
    // Approving needs the session and its CSRF token.
    const noCsrf = await t.http.inject({
      method: 'POST',
      url: `/v1/orgs/${orgId}/studio/pairings/approve`,
      headers: { cookie: owner.cookie, 'content-type': 'application/json' },
      payload: { userCode, projectId },
    });
    expect(noCsrf.statusCode).toBe(403);
    const approved = await call(t, owner, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
      userCode,
      projectId,
    });
    expect(approved.statusCode).toBe(204);

    const claim = await plugin('POST', '/v1/studio/pairings/claim', null, { deviceCode });
    const body = claim.json<{
      status: string;
      token: string;
      link: { project: { name: string } };
    }>();
    expect(body.status).toBe('approved');
    expect(body.link.project.name).toBe('Tycoon');
    const token = body.token;

    expect((await plugin('GET', '/v1/studio/me', null)).statusCode).toBe(401);
    expect((await plugin('GET', '/v1/studio/me', 'lfs_wrong')).statusCode).toBe(401);
    const me = await plugin('GET', '/v1/studio/me', token);
    expect(me.json<{ link: { role: string } }>().link.role).toBe('OWNER');

    const audit = await plugin(
      'POST',
      '/v1/studio/audits',
      token,
      gzipSync(Buffer.from(JSON.stringify(SNAPSHOT))),
      { 'content-type': 'application/octet-stream', 'content-encoding': 'gzip' },
    );
    expect(audit.statusCode).toBe(201);
    const report = audit.json<{
      findings: { ruleId: string }[];
      run: { source: { kind: string } | null };
    }>();
    expect(report.findings.map((f) => f.ruleId).sort()).toEqual([
      'reliability.datastore-setasync-player-data',
      'reliability.no-session-locking',
    ]);
    expect(report.run.source?.kind).toBe('STUDIO_PLUGIN');

    const findings = await plugin('GET', '/v1/studio/findings', token);
    expect(findings.json<{ items: unknown[] }>().items).toHaveLength(2);

    const asked = await plugin('POST', '/v1/studio/assistant/runs', token, {
      task: 'QUESTION',
      question: 'What should the next update be?',
    });
    expect(asked.statusCode).toBe(202);
    const runId = asked.json<{ run: { id: string } }>().run.id;
    const answer = await plugin('GET', `/v1/studio/assistant/runs/${runId}`, token);
    expect(answer.statusCode).toBe(200);

    const unreported = await call(t, owner, 'GET', `/v1/orgs/${orgId}/studio/tokens`);
    expect(unreported.json<{ items: { pluginVersion: string | null }[] }>().items[0]).toMatchObject(
      { pluginVersion: null },
    );
    // A malformed version is ignored; a well-formed one is stored and listed with the latest.
    await plugin('GET', '/v1/studio/me', token, undefined, { 'x-shiplua-plugin': '<script>' });
    await plugin('GET', '/v1/studio/me', token, undefined, { 'x-shiplua-plugin': '0.8.3' });
    const listed = await call(t, owner, 'GET', `/v1/orgs/${orgId}/studio/tokens`);
    const tokens = listed.json<{
      items: {
        id: string;
        label: string;
        pluginVersion: string | null;
        latestPluginVersion: string;
      }[];
    }>().items;
    expect(tokens.map((x) => x.label)).toEqual(['Tycoon']);
    expect(tokens[0]?.pluginVersion).toBe('0.8.3');
    expect(tokens[0]?.latestPluginVersion).toMatch(/^\d+\.\d+\.\d+$/);
    // Another workspace's owner cannot see this workspace's Studios.
    const outsider = await signup(t);
    await createOrg(t, outsider);
    expect((await call(t, outsider, 'GET', `/v1/orgs/${orgId}/studio/tokens`)).statusCode).toBe(
      404,
    );
    // The listing never contains the secret.
    expect(listed.body).not.toContain(token);

    const revoked = await call(
      t,
      owner,
      'DELETE',
      `/v1/orgs/${orgId}/studio/tokens/${tokens[0]?.id}`,
    );
    expect(revoked.statusCode).toBe(204);
    expect((await plugin('GET', '/v1/studio/me', token)).statusCode).toBe(401);
  });

  it('a session cookie alone cannot use plugin routes, and the plugin can sign itself out', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    expect((await call(t, owner, 'GET', '/v1/studio/me')).statusCode).toBe(401);

    const started = await plugin('POST', '/v1/studio/pairings', null, {});
    const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
      userCode,
      projectId,
    });
    const { token } = (
      await plugin('POST', '/v1/studio/pairings/claim', null, { deviceCode })
    ).json<{
      token: string;
    }>();
    expect((await plugin('DELETE', '/v1/studio/me', token)).statusCode).toBe(204);
    expect((await plugin('GET', '/v1/studio/me', token)).statusCode).toBe(401);
  });

  it('asks "Is this you?" for a nearby sign-in, only inside the workspace', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const stranger = await signup(t);
    await createOrg(t, stranger);
    const { userCode } = (
      await plugin('POST', '/v1/studio/pairings', null, { placeName: 'Nearby Place' })
    ).json<{ userCode: string }>();

    const nearby = await call(t, owner, 'GET', `/v1/orgs/${orgId}/studio/nearby-pairings`);
    expect(nearby.statusCode).toBe(200);
    expect(
      nearby.json<{ items: { userCode: string }[] }>().items.map((item) => item.userCode),
    ).toContain(userCode);

    expect(
      (await call(t, stranger, 'GET', `/v1/orgs/${orgId}/studio/nearby-pairings`)).statusCode,
    ).toBe(404);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}/projects/addable`)).statusCode).toBe(
      404,
    );
    expect(
      (
        await call(t, stranger, 'PATCH', `/v1/orgs/${orgId}/studio/preferences`, {
          autoSwitch: false,
        })
      ).statusCode,
    ).toBe(404);
    const prefs = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/studio/preferences`, {
      autoSwitch: false,
    });
    expect(prefs.json()).toEqual({ preferences: { autoSwitch: false } });
    const addable = await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects/addable`);
    expect(addable.statusCode).toBe(200);
    expect(addable.json<{ items: unknown[] }>().items).toEqual([]);
  });
});
