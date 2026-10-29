import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameLookup } from '@luaflow/projects';
import {
  call,
  createOrg,
  lastMailToken,
  signup,
  startTestApp,
  type Client,
  type TestApp,
} from './helpers.js';

// Roblox's public game endpoints, faked: place 111 is in universe 9001, "Jungle Tycoon".
const games: GameLookup = {
  universeOfPlace: (placeId) => Promise.resolve(placeId === '111' ? '9001' : null),
  game: (universeId) =>
    Promise.resolve(
      universeId === '9001'
        ? { universeId, name: 'Jungle Tycoon', iconUrl: 'https://tr.rbxcdn.com/icon.png' }
        : null,
    ),
};

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { gameLookup: games });
});
afterAll(async () => {
  await t.close();
});

const plugin = (method: 'GET' | 'POST', url: string, token: string | null, payload?: unknown) =>
  t.http.inject({
    method,
    url,
    headers: {
      'user-agent': 'RobloxStudio/WinInet',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
  });

async function invite(owner: Client, orgId: string, invitee: Client, role: string) {
  const response = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
    email: invitee.email,
    role,
  });
  expect(response.statusCode, response.body).toBe(201);
  const token = lastMailToken(t, 'invitation');
  expect((await call(t, invitee, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(
    200,
  );
}

/** Pairs a Studio with the given place open and returns its token. */
async function connectStudio(
  owner: Client,
  orgId: string,
  place: { placeId: number; universeId: number; placeName: string },
  approve: { projectId: string } | { addExperience: true },
) {
  const started = await plugin('POST', '/v1/studio/pairings', null, place);
  expect(started.statusCode, started.body).toBe(201);
  const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
  const info = await call(t, owner, 'GET', `/v1/orgs/${orgId}/studio/pairings/${userCode}`);
  const approved = await call(t, owner, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
    userCode,
    ...approve,
  });
  expect(approved.statusCode, approved.body).toBe(204);
  const claim = await plugin('POST', '/v1/studio/pairings/claim', null, { deviceCode });
  return {
    info: info.json<{
      pairing: { universeId: string | null; game: { name: string } | null; match: unknown };
    }>().pairing,
    token: claim.json<{ token: string; link: { project: { id: string; name: string } } }>(),
  };
}

describe('Experience auto-setup', () => {
  it('adds the game open in Studio from the approve page, named by Roblox', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const { info, token } = await connectStudio(
      owner,
      orgId,
      { placeId: 111, universeId: 9001, placeName: 'Place1' },
      { addExperience: true },
    );
    expect(info.universeId).toBe('9001');
    expect(info.game?.name).toBe('Jungle Tycoon');
    expect(info.match).toBeNull();
    expect(token.link.project.name).toBe('Jungle Tycoon');

    // The same place again is linked, and the approve page now finds the match.
    const linked = await plugin('POST', '/v1/studio/place', token.token, {
      placeId: 111,
      universeId: 9001,
    });
    expect(linked.json()).toEqual({ status: 'linked' });
    const again = await plugin('POST', '/v1/studio/pairings', null, {
      placeId: 111,
      universeId: 9001,
    });
    const code = again.json<{ userCode: string }>().userCode;
    const info2 = await call(t, owner, 'GET', `/v1/orgs/${orgId}/studio/pairings/${code}`);
    expect(info2.json<{ pairing: { match: { name: string } } }>().pairing.match.name).toBe(
      'Jungle Tycoon',
    );

    // An unpublished place can't be added from the approve page.
    const unpublished = await plugin('POST', '/v1/studio/pairings', null, {
      placeId: 0,
      universeId: 0,
    });
    const refused = await call(t, owner, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
      userCode: unpublished.json<{ userCode: string }>().userCode,
      addExperience: true,
    });
    expect(refused.statusCode).toBe(409);
  });

  it('turns a new place open in a connected Studio into a suggestion a person adds', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const first = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby' });
    const firstId = first.json<{ project: { id: string } }>().project.id;
    const { token } = await connectStudio(
      owner,
      orgId,
      { placeId: 5, universeId: 0, placeName: 'Obby' },
      { projectId: firstId },
    );

    // Unpublished places are reported as such and create nothing.
    const unpublished = await plugin('POST', '/v1/studio/place', token.token, {
      placeId: 0,
      universeId: 0,
    });
    expect(unpublished.json()).toEqual({ status: 'unpublished' });

    const reported = await plugin('POST', '/v1/studio/place', token.token, {
      placeId: 111,
      universeId: 9001,
      placeName: 'Place1',
    });
    const status = reported.json<{ status: string; candidateId: string; reviewUrl: string }>();
    expect(status.status).toBe('proposed');
    expect(status.reviewUrl).toMatch(/\/experiences$/);
    // Reporting again refreshes the same suggestion.
    await plugin('POST', '/v1/studio/place', token.token, { placeId: 111, universeId: 9001 });

    const list = await call(t, owner, 'GET', `/v1/orgs/${orgId}/experience-candidates`);
    const items = list.json<{
      items: {
        id: string;
        name: string;
        iconUrl: string;
        source: string;
        status: string;
        steps: { key: string; state: string }[];
      }[];
    }>().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: status.candidateId,
      name: 'Jungle Tycoon',
      iconUrl: 'https://tr.rbxcdn.com/icon.png',
      source: 'studio',
      status: 'pending',
    });
    expect(items[0]!.steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      'studio:done',
      'place:done',
      'universe:done',
      'details:done',
    ]);

    // A developer can see it but not add it.
    const dev = await signup(t);
    await invite(owner, orgId, dev, 'DEVELOPER');
    const devAccept = await call(
      t,
      dev,
      'POST',
      `/v1/orgs/${orgId}/experience-candidates/${status.candidateId}/accept`,
    );
    expect(devAccept.statusCode).toBe(403);
    // Another studio can't see or touch it.
    const stranger = await signup(t);
    const otherOrg = await createOrg(t, stranger);
    const foreign = await call(
      t,
      stranger,
      'POST',
      `/v1/orgs/${otherOrg}/experience-candidates/${status.candidateId}/accept`,
    );
    expect(foreign.statusCode).toBe(404);

    const accepted = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/experience-candidates/${status.candidateId}/accept`,
    );
    expect(accepted.statusCode, accepted.body).toBe(200);
    const project = accepted.json<{ project: { name: string; robloxUniverseId: string } }>()
      .project;
    expect(project).toMatchObject({ name: 'Jungle Tycoon', robloxUniverseId: '9001' });
    expect(accepted.json<{ project: { discovery: unknown } }>().project.discovery).toMatchObject({
      via: 'studio',
    });
    const inbox = await call(t, owner, 'GET', '/v1/inbox');
    expect(inbox.body).toContain('Found in Roblox Studio: Jungle Tycoon');

    // Now it's another experience of the studio, not a new suggestion. Auto-connect is on by
    // default, so the plugin moves to it; with it off, the plugin stays and says whose place it is.
    const after = await plugin('POST', '/v1/studio/place', token.token, {
      placeId: 111,
      universeId: 9001,
    });
    expect(after.json<{ status: string }>().status).toBe('switched');
    const me = await plugin('GET', '/v1/studio/me', token.token);
    expect(me.json<{ link: { project: { name: string } } }>().link.project.name).toBe(
      'Jungle Tycoon',
    );
  });

  it('lets an AI tool with a drafting token propose an experience, never add it', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/agent-tokens`, {
      label: 'Claude Code on my laptop',
      scope: 'DRAFT',
    });
    const { secret } = created.json<{ secret: string }>();
    const tool = (args: Record<string, unknown>) =>
      t.http.inject({
        method: 'POST',
        url: '/v1/mcp',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${secret}`,
        },
        payload: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'propose_experience', arguments: args },
        },
      });

    // A place ID is enough: the game is looked up.
    const proposed = await tool({ placeId: 111 });
    const result = proposed.json<{ result: { structuredContent: { status: string } } }>().result
      .structuredContent;
    expect(result.status).toBe('proposed');
    expect(
      (await call(t, owner, 'GET', `/v1/orgs/${orgId}/projects`)).json<{ items: unknown[] }>()
        .items,
    ).toHaveLength(0);

    const list = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/experience-candidates?status=pending`,
    );
    const [candidate] = list.json<{
      items: { id: string; source: string; steps: { key: string }[] }[];
    }>().items;
    expect(candidate?.source).toBe('mcp');
    expect(candidate?.steps[0]?.key).toBe('mcp');

    const dismissed = await call(
      t,
      owner,
      'POST',
      `/v1/orgs/${orgId}/experience-candidates/${candidate!.id}/dismiss`,
    );
    expect(dismissed.statusCode).toBe(204);
    // Once dismissed, proposing it again does nothing.
    const again = await tool({ universeId: 9001 });
    expect(
      again.json<{ result: { structuredContent: { status: string } } }>().result.structuredContent
        .status,
    ).toBe('dismissed');

    // A place Roblox doesn't know is reported as unpublished.
    const unknown = await tool({ placeId: 222 });
    expect(
      unknown.json<{ result: { structuredContent: { status: string } } }>().result.structuredContent
        .status,
    ).toBe('unpublished');
  });
});
