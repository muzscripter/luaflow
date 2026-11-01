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
    placeName: 'Sword Sim',
    scripts: [
      {
        path: 'ServerScriptService.Combat',
        className: 'Script',
        source:
          'remotes.SwingSword.OnServerEvent:Connect(function(player)\n\tdamage(player)\nend)\n',
      },
      {
        path: 'ServerScriptService.Shop',
        className: 'Script',
        source:
          'local MarketplaceService = game:GetService("MarketplaceService")\nMarketplaceService.ProcessReceipt = function(receiptInfo)\n\treturn Enum.ProductPurchaseDecision.PurchaseGranted\nend\n',
      },
    ],
    instances: [],
  }),
);

async function setup(): Promise<{
  owner: Client;
  orgId: string;
  projectId: string;
  token: string;
}> {
  const owner = await signup(t);
  const orgId = await createOrg(t, owner);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Sword Sim' });
  const projectId = created.json<{ project: { id: string } }>().project.id;
  return { owner, orgId, projectId, token: await pair(owner, orgId, projectId) };
}

/** Pairs a Studio plugin for this member and game; returns its bearer token. */
async function pair(member: Client, orgId: string, projectId: string): Promise<string> {
  const started = await t.http.inject({
    method: 'POST',
    url: '/v1/studio/pairings',
    headers: { 'content-type': 'application/json' },
    payload: { placeName: 'Sword Sim' },
  });
  const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
  await call(t, member, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
    userCode,
    projectId,
  });
  const claim = await t.http.inject({
    method: 'POST',
    url: '/v1/studio/pairings/claim',
    headers: { 'content-type': 'application/json' },
    payload: { deviceCode },
  });
  return claim.json<{ token: string }>().token;
}

describe('funnel setup from Studio', () => {
  it('plans from the open place, saves the dashboard funnel once and reports waiting', async () => {
    const { owner, orgId, projectId, token } = await setup();

    const planned = await plugin(
      'POST',
      '/v1/studio/funnel-setup/plan?published=0',
      token,
      SNAPSHOT,
      { 'content-type': 'application/octet-stream' },
    );
    expect(planned.statusCode).toBe(200);
    const { plan } = planned.json<{
      plan: {
        steps: { key: string; placements: { scriptPath: string }[] }[];
        sdk: { state: string };
        purchaseFix: { edits: { text: string }[] } | null;
        warnings: { code: string }[];
        routes: { route: string; recommended: boolean }[];
      };
    }>();
    expect(plan.steps.map((s) => s.key)).toEqual([
      'join',
      'core_action',
      'first_reward',
      'first_purchase',
      'd1_return',
    ]);
    expect(plan.steps[1]?.placements[0]?.scriptPath).toBe('ServerScriptService.Combat');
    expect(plan.sdk.state).toBe('missing');
    expect(plan.purchaseFix?.edits.at(-1)?.text).toContain('TrackDeveloperProduct(receiptInfo)');
    expect(plan.warnings.map((w) => w.code)).toEqual(
      expect.arrayContaining(['sdk_missing', 'unpublished', 'purchase_untracked']),
    );
    expect(plan.routes[0]).toMatchObject({ route: 'studio_plugin', recommended: true });

    const steps = [{ key: 'join' }, { key: 'core_action', label: 'Swings a sword' }];
    const first = await plugin('POST', '/v1/studio/funnel-setup/funnel', token, { steps });
    expect(first.statusCode).toBe(200);
    const saved = first.json<{ analysisId: string; created: boolean; dashboardUrl: string }>();
    expect(saved.created).toBe(true);
    expect(saved.dashboardUrl).toContain(`/experiences/${projectId}/funnels`);
    const again = await plugin('POST', '/v1/studio/funnel-setup/funnel', token, { steps });
    expect(again.json<{ analysisId: string; created: boolean }>()).toMatchObject({
      analysisId: saved.analysisId,
      created: false,
    });

    // The member sees it on the dashboard straight away.
    const list = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/analytics/saved`,
    );
    const items = list.json<{ items: { id: string; kind: string; definition: unknown }[] }>().items;
    expect(items.filter((item) => item.kind === 'FUNNEL')).toEqual([
      expect.objectContaining({
        id: saved.analysisId,
        definition: expect.objectContaining({
          steps: [
            expect.objectContaining({ name: 'Journey:Join' }),
            expect.objectContaining({ name: 'Journey:CoreAction', label: 'Swings a sword' }),
          ],
        }),
      }),
    ]);

    const status = await plugin('GET', '/v1/studio/funnel-setup/status', token);
    expect(status.statusCode).toBe(200);
    expect(status.json<{ state: string; message: string }>()).toMatchObject({
      state: 'waiting',
      message: expect.stringContaining('Waiting for first events'),
    });
  });

  it('guides the open game: SDK next, funnels done once saved, connect for an unknown game', async () => {
    const { token } = await setup();
    const before = await plugin('GET', '/v1/studio/setup-guide', token);
    expect(before.statusCode).toBe(200);
    const guide = before.json<{ current: string; steps: { key: string; status: string }[] }>();
    expect(guide.current).toBe('sdk');
    expect(guide.steps.map((step) => step.status)).toEqual([
      'done',
      'done',
      'todo',
      'todo',
      'todo',
    ]);

    await plugin('POST', '/v1/studio/funnel-setup/funnel', token, {
      steps: [{ key: 'join' }, { key: 'core_action' }],
    });
    const after = await plugin('GET', '/v1/studio/setup-guide', token);
    expect(after.json<{ steps: { key: string; status: string }[] }>().steps[3]).toMatchObject({
      key: 'funnels',
      status: 'done',
    });

    const unknown = await plugin('GET', '/v1/studio/setup-guide?universeId=987654321', token);
    expect(unknown.json<{ current: string; projectId: string | null }>()).toMatchObject({
      current: 'connect',
      projectId: null,
    });
    const bad = await plugin('GET', '/v1/studio/setup-guide?universeId=abc', token);
    expect(bad.statusCode).toBe(400);
  });

  it('refuses unknown steps, extra keys and a missing token', async () => {
    const { token } = await setup();
    const bad = await plugin('POST', '/v1/studio/funnel-setup/funnel', token, {
      steps: [{ key: 'join' }, { key: 'nope' }],
    });
    expect(bad.statusCode).toBe(400);
    const extra = await plugin('POST', '/v1/studio/funnel-setup/funnel', token, {
      steps: [{ key: 'join' }, { key: 'd1_return' }],
      projectId: '0190a000-0000-7000-8000-000000000001',
    });
    expect(extra.statusCode).toBe(400);
    const anonymous = await t.http.inject({ method: 'GET', url: '/v1/studio/funnel-setup/status' });
    expect(anonymous.statusCode).toBe(401);
  });

  it('drafts an A/B test from Studio that waits for a person to start it', async () => {
    const { token, projectId } = await setup();
    const created = await plugin('POST', '/v1/studio/experiments', token, {
      key: 'StartingCoins',
      name: 'More starting coins',
      primaryMetric: 'd1_retention',
      variants: [
        { key: 'control', name: 'Control', isControl: true, allocation: 50, value: 100 },
        { key: 'more', name: 'More', isControl: false, allocation: 50, value: 250 },
      ],
    });
    expect(created.statusCode).toBe(201);
    const body = created.json<{ experiment: { status: string }; dashboardUrl: string }>();
    expect(body.experiment.status).toBe('DRAFT');
    expect(body.dashboardUrl).toContain(`/experiences/${projectId}/experiments/`);
    const list = await plugin('GET', '/v1/studio/experiments', token);
    expect(list.json<{ items: { key: string }[] }>().items.map((item) => item.key)).toEqual([
      'StartingCoins',
    ]);
    const activity = await plugin('POST', '/v1/studio/activity', token, {
      kind: 'changes_applied',
      count: 3,
    });
    expect(activity.statusCode).toBe(204);
  });
});

describe('A/B tests from Studio', () => {
  const TEST = {
    key: 'StartingCoins',
    name: 'More starting coins',
    primaryMetric: 'd1_retention',
    variants: [
      { key: 'control', name: 'Control', isControl: true, allocation: 50, value: 100 },
      { key: 'more', name: 'More', isControl: false, allocation: 50, value: 250 },
    ],
  };

  it('shows results and lets someone with release rights start and stop a test', async () => {
    const { token } = await setup();
    const created = await plugin('POST', '/v1/studio/experiments', token, TEST);
    const id = created.json<{ experiment: { id: string } }>().experiment.id;

    const results = await plugin('GET', `/v1/studio/experiments/${id}/results`, token);
    expect(results.statusCode, results.body).toBe(200);
    expect(results.json()).toMatchObject({ experimentId: id, primaryMetric: 'd1_retention' });

    const started = await plugin('POST', `/v1/studio/experiments/${id}/transition`, token, {
      action: 'start',
    });
    expect(started.statusCode, started.body).toBe(200);
    expect(started.json<{ experiment: { status: string } }>().experiment.status).toBe('RUNNING');
    const again = await plugin('POST', `/v1/studio/experiments/${id}/transition`, token, {
      action: 'start',
    });
    expect(again.statusCode).toBe(409);
    const stopped = await plugin('POST', `/v1/studio/experiments/${id}/transition`, token, {
      action: 'stop',
    });
    expect(stopped.json<{ experiment: { status: string } }>().experiment.status).toBe('COMPLETED');

    // Archiving and cancelling stay on the website; unknown tests are not found.
    const archive = await plugin('POST', `/v1/studio/experiments/${id}/transition`, token, {
      action: 'archive',
    });
    expect(archive.statusCode).toBe(400);
    const unknown = await plugin(
      'GET',
      '/v1/studio/experiments/0190a000-0000-7000-8000-000000000001/results',
      token,
    );
    expect(unknown.statusCode).toBe(404);
  });

  it("hides another studio's test: results and start/stop are not found", async () => {
    const a = await setup();
    const b = await setup();
    const created = await plugin('POST', '/v1/studio/experiments', a.token, TEST);
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json<{ experiment: { id: string } }>().experiment.id;

    const results = await plugin('GET', `/v1/studio/experiments/${id}/results`, b.token);
    expect(results.statusCode).toBe(404);
    const start = await plugin('POST', `/v1/studio/experiments/${id}/transition`, b.token, {
      action: 'start',
    });
    expect(start.statusCode).toBe(404);

    // The owner's own test is untouched: still a draft they can start.
    const own = await plugin('POST', `/v1/studio/experiments/${id}/transition`, a.token, {
      action: 'start',
    });
    expect(own.json<{ experiment: { status: string } }>().experiment.status).toBe('RUNNING');
  });

  it('refuses to start a test for a member without release rights', async () => {
    const { owner, orgId, projectId } = await setup();
    const developer = await signup(t);
    const invited = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: developer.email,
      role: 'DEVELOPER',
    });
    expect(invited.statusCode, invited.body).toBe(201);
    const accept = await call(t, developer, 'POST', '/v1/invitations/accept', {
      token: lastMailToken(t, 'invitation'),
    });
    expect(accept.statusCode).toBe(200);
    const token = await pair(developer, orgId, projectId);
    const created = await plugin('POST', '/v1/studio/experiments', token, TEST);
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json<{ experiment: { id: string } }>().experiment.id;
    const start = await plugin('POST', `/v1/studio/experiments/${id}/transition`, token, {
      action: 'start',
    });
    expect(start.statusCode).toBe(403);
  });
});

describe('live dashboard stream', () => {
  it('tells an open dashboard when Studio finished a check', async () => {
    const { owner, orgId, projectId, token } = await setup();
    const address = await t.http.listen({ port: 0, host: '127.0.0.1' });
    const controller = new AbortController();
    const response = await fetch(`${address}/v1/orgs/${orgId}/projects/${projectId}/live`, {
      headers: { cookie: owner.cookie },
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const readUntil = async (needle: string) => {
      while (!text.includes(needle)) {
        const chunk = await reader?.read();
        if (!chunk || chunk.done) break;
        text += decoder.decode(chunk.value);
      }
    };
    await readUntil('retry: 5000');
    const checked = await plugin('POST', '/v1/studio/audits', token, SNAPSHOT, {
      'content-type': 'application/octet-stream',
    });
    expect(checked.statusCode).toBe(201);
    await readUntil('event: update');
    expect(text).toContain('"kind":"check"');
    controller.abort();
  });

  it('is not found for a game in another studio, and needs a session', async () => {
    const { projectId } = await setup();
    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    const other = await call(
      t,
      stranger,
      'GET',
      `/v1/orgs/${strangerOrg}/projects/${projectId}/live`,
    );
    expect(other.statusCode).toBe(404);
    const anonymous = await t.http.inject({
      method: 'GET',
      url: `/v1/orgs/${strangerOrg}/projects/${projectId}/live`,
    });
    expect(anonymous.statusCode).toBe(401);
  });
});
