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
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

interface Team {
  agents: { id: string; name: string; enabled: boolean; working: boolean }[];
  stopped: { byYou: boolean } | null;
  canManage: boolean;
}

const plugin = (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  token: string | null,
  payload?: Record<string, unknown>,
) =>
  t.http.inject({
    method,
    url,
    headers: {
      'user-agent': 'RobloxStudio/WinInet',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload ? { payload } : {}),
  });

/** A studio with one game and a signed-in plugin. */
async function studio(): Promise<{
  owner: Client;
  orgId: string;
  projectId: string;
  token: string;
}> {
  const owner = await signup(t);
  const orgId = await createOrg(t, owner);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
  const projectId = created.json<{ project: { id: string } }>().project.id;
  return { owner, orgId, projectId, token: await pluginToken(owner, orgId, projectId) };
}

/** Signs the plugin in as this member, for this game. */
async function pluginToken(member: Client, orgId: string, projectId: string): Promise<string> {
  const started = await t.http.inject({
    method: 'POST',
    url: '/v1/studio/pairings',
    headers: { 'content-type': 'application/json' },
    payload: { placeName: 'Obby' },
  });
  const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
  const approved = await call(t, member, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
    userCode,
    projectId,
  });
  expect(approved.statusCode, approved.body).toBeLessThan(300);
  const claim = await t.http.inject({
    method: 'POST',
    url: '/v1/studio/pairings/claim',
    headers: { 'content-type': 'application/json' },
    payload: { deviceCode },
  });
  return claim.json<{ token: string }>().token;
}

async function addAgent(owner: Client, orgId: string, name: string): Promise<string> {
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agent-team/agents`, {
    name,
    kind: 'SPECIALIST',
    instructions: '',
    reads: ['list_tasks'],
  });
  expect(created.statusCode, created.body).toBe(201);
  return created.json<{ id: string }>().id;
}

describe('Agents list in the Studio plugin', () => {
  it('lists the Agents, turns one off, stops and resumes all, and removes one', async () => {
    const { owner, orgId, token } = await studio();
    const builderId = await addAgent(owner, orgId, 'Builder');

    const listed = await plugin('GET', '/v1/studio/agent-team', token);
    expect(listed.statusCode, listed.body).toBe(200);
    const team = listed.json<Team>();
    expect(team.canManage).toBe(true);
    expect(team.agents.map((a) => a.name)).toEqual(expect.arrayContaining(['Brain', 'Builder']));

    const off = await plugin('PATCH', `/v1/studio/agent-team/agents/${builderId}`, token, {
      enabled: false,
    });
    expect(off.statusCode, off.body).toBe(204);
    // Only on/off from the plugin: renames stay on the web.
    const rename = await plugin('PATCH', `/v1/studio/agent-team/agents/${builderId}`, token, {
      name: 'X',
    });
    expect(rename.statusCode).toBe(400);
    const web = (await call(t, owner, 'GET', `/v1/orgs/${orgId}/agent-team`)).json<Team>();
    expect(web.agents.find((a) => a.id === builderId)?.enabled).toBe(false);

    expect((await plugin('POST', '/v1/studio/agent-team/stop', token)).statusCode).toBe(204);
    const stopped = (await plugin('GET', '/v1/studio/agent-team', token)).json<Team>();
    expect(stopped.stopped?.byYou).toBe(true);
    expect((await plugin('POST', '/v1/studio/agent-team/resume', token)).statusCode).toBe(204);
    expect((await plugin('GET', '/v1/studio/agent-team', token)).json<Team>().stopped).toBeNull();

    const removed = await plugin('DELETE', `/v1/studio/agent-team/agents/${builderId}`, token);
    expect(removed.statusCode, removed.body).toBe(204);
    const after = (await plugin('GET', '/v1/studio/agent-team', token)).json<Team>();
    expect(after.agents.some((a) => a.id === builderId)).toBe(false);
    const audit = await t.db.auditLog.findFirst({
      where: { orgId, action: 'agent.deleted', targetId: builderId },
    });
    expect(audit).not.toBeNull();
  });

  it("shows the member's chat with an Agent, with who sent each line", async () => {
    const { owner, orgId, token } = await studio();
    const team = (await plugin('GET', '/v1/studio/agent-team', token)).json<Team>();
    const brain = team.agents.find((a) => a.name === 'Brain')!;
    const empty = await plugin('GET', `/v1/studio/agent-team/agents/${brain.id}/messages`, token);
    expect(empty.json<{ messages: unknown[] }>().messages).toEqual([]);

    const opened = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/agent-team/agents/${brain.id}/chat`,
    );
    const chatId = opened.json<{ conversationId: string }>().conversationId;
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/conversations/${chatId}/messages`, {
      text: 'What should we fix first?',
    });
    const listed = await plugin('GET', `/v1/studio/agent-team/agents/${brain.id}/messages`, token);
    expect(listed.statusCode, listed.body).toBe(200);
    const first = listed.json<{ messages: { from: string; fromYou: boolean; text: string }[] }>()
      .messages[0];
    expect(first).toMatchObject({ from: 'you', fromYou: true, text: 'What should we fix first?' });
  });

  it("cannot see or change another studio's Agents", async () => {
    const mine = await studio();
    const theirs = await studio();
    const theirAgent = await addAgent(theirs.owner, theirs.orgId, 'Secret');

    const listed = (await plugin('GET', '/v1/studio/agent-team', mine.token)).json<Team>();
    expect(listed.agents.some((a) => a.id === theirAgent)).toBe(false);
    const off = await plugin('PATCH', `/v1/studio/agent-team/agents/${theirAgent}`, mine.token, {
      enabled: false,
    });
    expect(off.statusCode).toBe(404);
    const read = await plugin(
      'GET',
      `/v1/studio/agent-team/agents/${theirAgent}/messages`,
      mine.token,
    );
    expect(read.statusCode).toBe(404);
    const removed = await plugin(
      'DELETE',
      `/v1/studio/agent-team/agents/${theirAgent}`,
      mine.token,
    );
    expect(removed.statusCode).toBe(404);
    const still = (
      await call(t, theirs.owner, 'GET', `/v1/orgs/${theirs.orgId}/agent-team`)
    ).json<Team>();
    expect(still.agents.find((a) => a.id === theirAgent)?.enabled).toBe(true);
  });

  it('lets a Developer see the Agents but not stop or remove them', async () => {
    const { owner, orgId, projectId } = await studio();
    const builderId = await addAgent(owner, orgId, 'Builder');
    const developer = await signup(t);
    const invited = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: developer.email,
      role: 'DEVELOPER',
    });
    expect(invited.statusCode, invited.body).toBe(201);
    const accepted = await call(t, developer, 'POST', '/v1/invitations/accept', {
      token: lastMailToken(t, 'invitation'),
    });
    expect(accepted.statusCode, accepted.body).toBe(200);
    const token = await pluginToken(developer, orgId, projectId);

    const team = await plugin('GET', '/v1/studio/agent-team', token);
    expect(team.statusCode, team.body).toBe(200);
    expect(team.json<Team>().canManage).toBe(false);
    expect((await plugin('POST', '/v1/studio/agent-team/stop', token)).statusCode).toBe(403);
    const off = await plugin('PATCH', `/v1/studio/agent-team/agents/${builderId}`, token, {
      enabled: false,
    });
    expect(off.statusCode).toBe(403);
    const removed = await plugin('DELETE', `/v1/studio/agent-team/agents/${builderId}`, token);
    expect(removed.statusCode).toBe(403);
  });

  it('answers a waiting plugin as soon as an Agent changes on the dashboard', async () => {
    const { owner, orgId, token } = await studio();
    const builderId = await addAgent(owner, orgId, 'Builder');
    const waiting = plugin('GET', '/v1/studio/live', token);
    // Give the long poll a moment to start listening.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const started = Date.now();
    await call(t, owner, 'PATCH', `/v1/orgs/${orgId}/agent-team/agents/${builderId}`, {
      enabled: false,
    });
    const answered = await waiting;
    expect(answered.statusCode, answered.body).toBe(200);
    expect(answered.json<{ events: { kind: string }[] }>().events[0]?.kind).toBe('agents');
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('needs a signed-in plugin', async () => {
    expect((await plugin('GET', '/v1/studio/agent-team', null)).statusCode).toBe(401);
    expect((await plugin('GET', '/v1/studio/live', null)).statusCode).toBe(401);
    expect((await plugin('POST', '/v1/studio/agent-team/stop', 'lfs_nope')).statusCode).toBe(401);
  });
});

describe('studio knowledge base', () => {
  it('searches the Roblox knowledge base with a plugin token, and refuses without one', async () => {
    const { token } = await studio();
    const found = await plugin('POST', '/v1/studio/knowledge', token, {
      query: 'why did players drop after a competitor launched',
      limit: 3,
    });
    expect(found.statusCode, found.body).toBe(200);
    const body = found.json<{ entries: { ref: string; sources: string[] }[]; note: string }>();
    expect(body.entries.length).toBeGreaterThan(0);
    expect(body.entries.length).toBeLessThanOrEqual(3);
    expect(body.entries[0]?.ref).toMatch(/^knowledge:/);
    expect(body.entries[0]?.sources.length).toBeGreaterThan(0);

    const unknownKey = await plugin('POST', '/v1/studio/knowledge', token, { q: 'x' });
    expect(unknownKey.statusCode).toBe(400);
    const signedOut = await plugin('POST', '/v1/studio/knowledge', null, { query: 'retention' });
    expect(signedOut.statusCode).toBe(401);
  });
});

describe('studio diagnose', () => {
  it('runs the analyst on the signed-in game only, and refuses without a token', async () => {
    const { token, projectId } = await studio();
    const ran = await plugin('POST', '/v1/studio/diagnose', token, {
      question: 'why did players stop coming back?',
    });
    expect(ran.statusCode, ran.body).toBe(200);
    const body = ran.json<{
      analysis: { rulesVersion: string };
      game: { id: string };
      howToAnswer: string;
    }>();
    expect(body.game.id).toBe(projectId);
    expect(body.analysis.rulesVersion).toBeTruthy();
    expect(body.howToAnswer).toBeTruthy();

    // The game comes from the sign-in; a projectId in the body is refused.
    const other = await plugin('POST', '/v1/studio/diagnose', token, {
      question: 'why did players drop?',
      projectId,
    });
    expect(other.statusCode).toBe(400);
    const signedOut = await plugin('POST', '/v1/studio/diagnose', null, { question: 'why?' });
    expect(signedOut.statusCode).toBe(401);
  });
});
