import { withTenant } from '@luaflow/db';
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

async function newToken(client: Client, orgId: string, scope: 'READ' | 'DRAFT') {
  const response = await call(t, client, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
    label: 'Claude Code on my laptop',
    scope,
  });
  expect(response.statusCode, response.body).toBe(201);
  return response.json<{ secret: string; token: { id: string }; mcpUrl: string }>();
}

let rpcId = 0;
function mcp(secret: string | null, method: string, params?: unknown, origin?: string) {
  return t.http.inject({
    method: 'POST',
    url: '/v1/mcp',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(secret ? { authorization: `Bearer ${secret}` } : {}),
      ...(origin ? { origin } : {}),
    },
    payload: { jsonrpc: '2.0', id: ++rpcId, method, ...(params ? { params } : {}) },
  });
}

function toolCall(secret: string, name: string, args: Record<string, unknown> = {}) {
  return mcp(secret, 'tools/call', { name, arguments: args });
}

describe('MCP server', () => {
  it('serves an AI tool the studio, and only drafts tasks for a person to accept', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, { title: 'Fix the shop lag' });

    const { secret, mcpUrl } = await newToken(owner, orgId, 'DRAFT');
    expect(secret).toMatch(/^shiplua_/);
    expect(mcpUrl).toMatch(/\/v1\/mcp$/);

    const init = await mcp(secret, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'claude-code', version: '1' },
    });
    expect(init.statusCode, init.body).toBe(200);
    expect(init.json<{ result: { serverInfo: { name: string } } }>().result.serverInfo.name).toBe(
      'shiplua',
    );

    const notified = await t.http.inject({
      method: 'POST',
      url: '/v1/mcp',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
      payload: { jsonrpc: '2.0', method: 'notifications/initialized' },
    });
    expect(notified.statusCode).toBe(202);

    const tools = await mcp(secret, 'tools/list');
    const names = tools
      .json<{ result: { tools: { name: string }[] } }>()
      .result.tools.map((tool) => tool.name);
    expect(names).toContain('draft_task');

    const tasks = await toolCall(secret, 'list_tasks');
    const listed = tasks.json<{ result: { structuredContent: { items: { title: string }[] } } }>();
    expect(listed.result.structuredContent.items.map((task) => task.title)).toEqual([
      'Fix the shop lag',
    ]);

    const drafted = await toolCall(secret, 'draft_task', {
      title: 'Cap RemoteEvent calls per player',
      priority: 'HIGH',
    });
    const draft = drafted.json<{ result: { structuredContent: { id: string; status: string } } }>()
      .result.structuredContent;
    expect(draft.status).toBe('PENDING');

    // Nothing reaches the board until a person accepts.
    const before = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks`);
    expect(before.json<{ items: unknown[] }>().items).toHaveLength(1);

    const drafts = await call(t, owner, 'GET', `/v1/orgs/${orgId}/task-drafts`);
    expect(drafts.json<{ items: { id: string; source: string }[] }>().items).toEqual([
      expect.objectContaining({ id: draft.id, source: 'Claude Code on my laptop' }),
    ]);

    const accepted = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${draft.id}/accept`,
      {},
    );
    expect(accepted.statusCode, accepted.body).toBe(201);
    const task = accepted.json<{ task: { number: number; labels: string[] } }>().task;
    expect(task.labels).toEqual(['ai-draft']);

    const again = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${draft.id}/accept`,
      {},
    );
    expect(again.statusCode).toBe(404);

    const fetched = await toolCall(secret, 'get_task', { number: task.number });
    expect(fetched.json<{ result: { isError?: boolean } }>().result.isError).toBeUndefined();
  });

  it('answers analytics queries and proposes experiments only as drafts', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const projectId = created.json<{ project: { id: string } }>().project.id;
    await withTenant(t.db, orgId, (tx) =>
      tx.billingAccount.upsert({
        where: { orgId },
        update: { plan: 'STUDIO', status: 'ACTIVE' },
        create: {
          orgId,
          plan: 'STUDIO',
          status: 'ACTIVE',
          periodStart: new Date(),
          periodEnd: new Date(Date.now() + 30 * 86400000),
        },
      }),
    );
    const read = await newToken(owner, orgId, 'READ');
    const drafting = await newToken(owner, orgId, 'DRAFT');

    const queried = await toolCall(read.secret, 'query_analytics', {
      projectId,
      query: { metric: 'sdk.active_users', from: '2026-10-01', to: '2026-10-07' },
    });
    const result = queried.json<{
      result: { isError?: boolean; structuredContent: { meta: { source: string } } };
    }>().result;
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent.meta.source).toBe('sdk');

    const proposal = {
      projectId,
      experiment: {
        key: 'tutorial_length',
        name: 'Shorter tutorial',
        hypothesis: 'Fewer steps keep more new players to day 1.',
        primaryMetric: 'd1_retention',
        variants: [
          { key: 'control', name: 'Current', isControl: true, allocation: 50, value: 8 },
          { key: 'short', name: 'Five steps', isControl: false, allocation: 50, value: 5 },
        ],
      },
      playbookRef: 'playbook:first-sixty-seconds',
    };
    const readTools = (await mcp(read.secret, 'tools/list'))
      .json<{ result: { tools: { name: string }[] } }>()
      .result.tools.map((tool) => tool.name);
    expect(readTools).toContain('get_experiment_results');
    expect(readTools).toContain('plan_experiment');
    expect(readTools).not.toContain('propose_experiment');
    const sized = await toolCall(read.secret, 'plan_experiment', {
      projectId,
      plan: { primaryMetric: 'd1_retention', plannedMde: 0.1 },
    });
    expect(
      sized.json<{ result: { structuredContent: { estimatedDays: number | null } } }>().result
        .structuredContent,
    ).toMatchObject({ estimatedDays: null });
    const unknownIdea = await toolCall(drafting.secret, 'propose_experiment', {
      ...proposal,
      playbookRef: 'playbook:not-a-real-idea',
    });
    expect(unknownIdea.json<{ result: { isError?: boolean } }>().result.isError).toBe(true);
    const drafted = await toolCall(drafting.secret, 'propose_experiment', proposal);
    const experiment = drafted.json<{
      result: {
        structuredContent: {
          status: string;
          proposedBy: string;
          proposalPending: boolean;
          playbookRef: string | null;
        };
      };
    }>().result.structuredContent;
    expect(experiment).toMatchObject({
      status: 'DRAFT',
      proposedBy: 'Claude Code on my laptop',
      proposalPending: true,
      playbookRef: 'first-sixty-seconds',
    });

    const listed = await toolCall(read.secret, 'list_experiments', { projectId });
    expect(
      listed.json<{ result: { structuredContent: { items: { key: string }[] } } }>().result
        .structuredContent.items,
    ).toEqual([expect.objectContaining({ key: 'tutorial_length' })]);
  });

  it('refuses missing, revoked and foreign-origin requests, and keeps tokens personal', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const { secret, token } = await newToken(owner, orgId, 'READ');

    const anonymous = await mcp(null, 'tools/list');
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.headers['www-authenticate']).toMatch(/^Bearer/);

    const wrongOrigin = await mcp(secret, 'tools/list', undefined, 'https://evil.example');
    expect(wrongOrigin.statusCode).toBe(403);

    expect((await t.http.inject({ method: 'GET', url: '/v1/mcp' })).statusCode).toBe(405);

    // A read token can't draft, even by calling the tool by name.
    const draft = await toolCall(secret, 'draft_task', { title: 'Sneaky' });
    expect(draft.json<{ error: { code: number } }>().error.code).toBe(-32602);

    // A bearer token is not a session: it can't reach the website routes.
    const viaBearer = await t.http.inject({
      method: 'GET',
      url: `/v1/orgs/${orgId}/agent-tokens`,
      headers: { authorization: `Bearer ${secret}` },
    });
    expect(viaBearer.statusCode).toBe(401);

    // Another member sees only their own tokens and can't revoke the owner's.
    const dev = await signup(t);
    await invite(owner, orgId, dev, 'DEVELOPER');
    const devList = await call(t, dev, 'GET', `/v1/orgs/${orgId}/agent-tokens`);
    expect(devList.json<{ items: unknown[] }>().items).toEqual([]);
    const devRevoke = await call(t, dev, 'DELETE', `/v1/orgs/${orgId}/agent-tokens/${token.id}`);
    expect(devRevoke.statusCode).toBe(404);

    // A viewer can't mint a drafting token.
    const viewer = await signup(t);
    await invite(owner, orgId, viewer, 'VIEWER');
    const viewerDraft = await call(t, viewer, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
      label: 'Cursor',
      scope: 'DRAFT',
    });
    expect(viewerDraft.statusCode).toBe(403);

    const revoked = await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/agent-tokens/${token.id}`);
    expect(revoked.statusCode).toBe(204);
    expect((await mcp(secret, 'tools/list')).statusCode).toBe(401);

    // The revoked token stays listed, marked as still being sent by a client.
    const after = await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-tokens`);
    const listed = after
      .json<{ items: { id: string; status: string; lastRejectedAt: string | null }[] }>()
      .items.find((item) => item.id === token.id);
    expect(listed?.status).toBe('REVOKED');
    expect(listed?.lastRejectedAt).not.toBeNull();
  });

  it('gives studio and experience context, and plans that only a person with the right role accepts', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const developer = await signup(t);
    await invite(owner, orgId, developer, 'DEVELOPER');
    const project = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Pet Arena' })
    ).json<{ project: { id: string } }>().project;
    await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/projects/${project.id}`, {
      notes: 'Goal: ship trading before the summer update.',
    });
    // Developers may edit notes, not the experience itself.
    expect(
      (
        await call(t, developer, 'PATCH', `/v1/orgs/${orgId}/projects/${project.id}`, {
          notes: 'Also: fix the lobby.',
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await call(t, developer, 'PATCH', `/v1/orgs/${orgId}/projects/${project.id}`, {
          name: 'Renamed',
        })
      ).statusCode,
    ).toBe(403);
    const blocker = (
      await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
        title: 'Trading UI',
        projectId: project.id,
        priority: 'URGENT',
      })
    ).json<{ task: { id: string; number: number } }>().task;

    const { secret } = await newToken(developer, orgId, 'DRAFT');
    const structured = async (name: string, args: Record<string, unknown> = {}) => {
      const response = await toolCall(secret, name, args);
      expect(response.statusCode, response.body).toBe(200);
      return response.json<{
        result: { structuredContent: Record<string, unknown>; isError?: boolean };
      }>().result;
    };

    const studio = (await structured('get_studio')).structuredContent;
    expect(studio).toMatchObject({ yourRole: 'DEVELOPER', experiences: [{ name: 'Pet Arena' }] });

    const context = (await structured('get_project_context', { projectId: project.id }))
      .structuredContent;
    expect(context.notes).toBe('Also: fix the lobby.');
    expect(context.priorities).toEqual([expect.objectContaining({ number: blocker.number })]);

    // A task change waits for a person.
    const update = (
      await structured('propose_task_update', {
        taskId: blocker.id,
        changes: { status: 'IN_PROGRESS' },
        reason: 'Work started yesterday.',
      })
    ).structuredContent as { id: string; kind: string; targetTask: { number: number } };
    expect(update).toMatchObject({ kind: 'TASK_UPDATE', targetTask: { number: blocker.number } });
    const unchanged = await call(t, owner, 'GET', `/v1/orgs/${orgId}/tasks/${blocker.id}`);
    expect(unchanged.json<{ task: { status: string } }>().task.status).toBe('TODO');
    const applied = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${update.id}/accept`,
      {},
    );
    expect(applied.statusCode, applied.body).toBe(201);
    expect(applied.json<{ task: { status: string } }>().task.status).toBe('IN_PROGRESS');

    // An event plan: a developer may propose it but not accept it; the owner can.
    const start = new Date(Date.now() + 5 * 86_400_000);
    const plan = (
      await structured('draft_event_plan', {
        name: 'Trading launch weekend',
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 2 * 86_400_000).toISOString(),
        projectId: project.id,
        promotionPlan: 'Group shout and a thumbnail swap.',
        tasks: [{ title: 'Trading tutorial' }, { title: 'Event banner', priority: 'HIGH' }],
      })
    ).structuredContent as { id: string; kind: string; status: string };
    expect(plan).toMatchObject({ kind: 'EVENT_PLAN', status: 'PENDING' });
    expect(
      (await call(t, developer, 'POST', `/v1/orgs/${orgId}/task-drafts/${plan.id}/accept`, {}))
        .statusCode,
    ).toBe(403);
    const accepted = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${plan.id}/accept`,
      {},
    );
    expect(accepted.statusCode, accepted.body).toBe(201);
    const made = accepted.json<{ draft: { created: { type: string; id: string } }; task: null }>();
    expect(made.task).toBeNull();
    expect(made.draft.created.type).toBe('event');
    const event = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/liveops/events/${made.draft.created.id}`,
    );
    expect(event.json<{ event: { name: string; tasks: unknown[] } }>().event).toMatchObject({
      name: 'Trading launch weekend',
      tasks: [expect.anything(), expect.anything()],
    });

    const events = (await structured('list_events')).structuredContent as { items: unknown[] };
    expect(events.items).toHaveLength(1);

    // A game update: a release with categorised steps, codes and a lead-up event linked to it.
    const live = new Date(Date.now() + 6 * 86_400_000);
    const lead = new Date(live.getTime() - 2 * 86_400_000);
    const gameUpdate = (
      await structured('draft_update_plan', {
        name: 'Update 3: Pets',
        projectId: project.id,
        objective: 'Lift day 1 retention',
        tasks: [
          { title: 'Pet hatching', category: 'CONTENT', size: 'LARGE' },
          { title: 'Music volume slider', category: 'SETTINGS', size: 'SMALL' },
        ],
        update: {
          releaseAt: live.toISOString(),
          timingReason: 'General default: no player data yet.',
          codes: [{ code: 'PETS3', reward: '250 coins' }],
          preUpdateEvent: {
            name: 'Pets countdown',
            startsAt: lead.toISOString(),
            endsAt: live.toISOString(),
            promotionPlan: 'Group shout: join for the code.',
          },
        },
      })
    ).structuredContent as { id: string; kind: string };
    expect(gameUpdate.kind).toBe('RELEASE_PLAN');
    const tooLate = await structured('draft_update_plan', {
      name: 'Late lead-up',
      projectId: project.id,
      tasks: [],
      update: {
        releaseAt: live.toISOString(),
        timingReason: 'Saturday peak.',
        preUpdateEvent: {
          name: 'Countdown',
          startsAt: lead.toISOString(),
          endsAt: new Date(live.getTime() + 3_600_000).toISOString(),
        },
      },
    });
    expect(tooLate.isError).toBe(true);
    const shipped = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/task-drafts/${gameUpdate.id}/accept`,
      {},
    );
    expect(shipped.statusCode, shipped.body).toBe(201);
    const releaseId = shipped.json<{ draft: { created: { id: string } } }>().draft.created.id;
    const release = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/releases/${releaseId}`)).json<{
      release: { description: string; targetDate: string; tasks: { labels: string[] }[] };
    }>().release;
    expect(release.description).toContain('PETS3 (250 coins)');
    expect(release.targetDate).toBe(live.toISOString().slice(0, 10));
    expect(release.tasks.map((task) => task.labels).flat()).toEqual(
      expect.arrayContaining(['content', 'settings']),
    );
    const withLead = (await structured('list_events')).structuredContent as {
      items: { name: string; release: { id: string } | null }[];
    };
    expect(withLead.items.find((item) => item.name === 'Pets countdown')?.release?.id).toBe(
      releaseId,
    );

    // A release plan with an assignee outside the studio is refused up front.
    const bad = await structured('draft_release_plan', {
      name: 'Summer update',
      tasks: [{ title: 'Pets', assigneeId: '01900000-0000-7000-8000-000000000000' }],
    });
    expect(bad.isError).toBe(true);

    // A read-only token never sees the proposing tools.
    const reader = await newToken(developer, orgId, 'READ');
    const listed = await mcp(reader.secret, 'tools/list');
    const names = listed
      .json<{ result: { tools: { name: string }[] } }>()
      .result.tools.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining(['get_studio', 'get_project_context', 'list_events']),
    );
    expect(names).not.toContain('draft_event_plan');
    expect(names).not.toContain('propose_task_update');
  });
  it('keeps a member limited to some games out of the others', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = async (name: string) =>
      (await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name })).json<{
        project: { id: string };
      }>().project.id;
    const obby = await project('Mega Obby');
    const tycoon = await project('Jungle Tycoon');
    const dev = await signup(t);
    await invite(owner, orgId, dev, 'DEVELOPER');
    const limited = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/game-access/${dev.userId}`, {
      limited: true,
      projectIds: [obby],
    });
    expect(limited.statusCode, limited.body).toBe(200);

    const { secret } = await newToken(dev, orgId, 'READ');
    const listed = await toolCall(secret, 'list_experiences');
    expect(listed.body).toContain('Mega Obby');
    expect(listed.body).not.toContain('Jungle Tycoon');
    const hidden = (await toolCall(secret, 'list_findings', { projectId: tycoon })).json<{
      result: { isError?: boolean };
    }>().result;
    expect(hidden.isError).toBe(true);
    const shown = (await toolCall(secret, 'list_findings', { projectId: obby })).json<{
      result: { isError?: boolean };
    }>().result;
    expect(shown.isError).toBeUndefined();
  });
});
