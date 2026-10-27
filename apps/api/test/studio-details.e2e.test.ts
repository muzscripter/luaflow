import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  markEmailVerified,
  signup,
  startTestApp,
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

// The smallest valid PNG: 1x1, transparent.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function putIcon(client: Client, orgId: string, body: Buffer, type = 'image/png') {
  return t.http.inject({
    method: 'PUT',
    url: `/v1/orgs/${orgId}/icon`,
    headers: {
      origin: WEB_ORIGIN,
      'content-type': type,
      cookie: client.cookie,
      'x-csrf-token': client.csrfToken,
    },
    payload: body,
  });
}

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

const tokenOf = (url: string) => decodeURIComponent(url.split('#token=')[1] ?? '');

describe('studio details', () => {
  it('saves a description and Roblox group, and clears them', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const saved = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}`, {
      description: 'We make Scoped FPS.',
      robloxGroupId: '35123456',
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json().org).toMatchObject({
      description: 'We make Scoped FPS.',
      robloxGroupId: '35123456',
      iconUpdatedAt: null,
    });
    const list = await call(t, owner, 'GET', '/v1/orgs');
    expect(list.json().items[0].org.description).toBe('We make Scoped FPS.');

    const bad = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}`, { robloxGroupId: 'abc' });
    expect(bad.statusCode).toBe(400);

    const cleared = await call(t, owner, 'PATCH', `/v1/orgs/${orgId}`, {
      description: null,
      robloxGroupId: null,
    });
    expect(cleared.json().org).toMatchObject({ description: null, robloxGroupId: null });
  });

  it('stores an icon for members only and checks the file really is an image', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const developer = await signup(t);
    await invite(owner, orgId, developer, 'DEVELOPER');

    const uploaded = await putIcon(owner, orgId, PNG);
    expect(uploaded.statusCode, uploaded.body).toBe(200);
    expect(uploaded.json().org.iconUpdatedAt).toEqual(expect.any(String));

    const read = await call(t, developer, 'GET', `/v1/orgs/${orgId}/icon`);
    expect(read.statusCode).toBe(200);
    expect(read.headers['content-type']).toBe('image/png');
    expect(read.rawPayload.equals(PNG)).toBe(true);

    // A developer may look but not change it.
    expect((await putIcon(developer, orgId, PNG)).statusCode).toBe(403);
    // A non-member learns nothing.
    const outsider = await signup(t);
    expect((await call(t, outsider, 'GET', `/v1/orgs/${orgId}/icon`)).statusCode).toBe(404);
    // A text file labelled as PNG is refused.
    expect((await putIcon(owner, orgId, Buffer.from('not an image at all'))).statusCode).toBe(400);
    // Image bodies are refused everywhere else.
    const elsewhere = await t.http.inject({
      method: 'POST',
      url: `/v1/orgs/${orgId}/invitations`,
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'image/png',
        cookie: owner.cookie,
        'x-csrf-token': owner.csrfToken,
      },
      payload: PNG,
    });
    expect(elsewhere.statusCode).toBe(415);

    const removed = await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/icon`);
    expect(removed.json().org.iconUpdatedAt).toBeNull();
    expect((await call(t, owner, 'GET', `/v1/orgs/${orgId}/icon`)).statusCode).toBe(404);
  });
});

describe('invite links', () => {
  it('joins people at the link role until it is used up, revoked or expired', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invite-links`, {
      role: 'DEVELOPER',
      expiresInDays: 3,
      maxUses: 2,
    });
    expect(created.statusCode, created.body).toBe(201);
    const { url, link } = created.json<{ url: string; link: { id: string } }>();
    expect(url).toMatch(/\/join#token=/);
    const token = tokenOf(url);

    // Signed out, the join page can show what the link grants.
    const preview = await call(t, null, 'POST', '/v1/invite-links/preview', { token });
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({ orgName: 'E2E Studio', role: 'DEVELOPER' });

    // Links can be forwarded, so joining needs a verified email.
    const unverified = await signup(t);
    const refused = await call(t, unverified, 'POST', '/v1/invite-links/accept', { token });
    expect(refused.statusCode).toBe(403);

    const first = await signup(t);
    await markEmailVerified(t, first);
    const joined = await call(t, first, 'POST', '/v1/invite-links/accept', { token });
    expect(joined.statusCode, joined.body).toBe(200);
    expect(joined.json()).toMatchObject({ org: { id: orgId }, role: 'DEVELOPER' });
    // Opening it again is harmless and does not use it up.
    expect((await call(t, first, 'POST', '/v1/invite-links/accept', { token })).statusCode).toBe(
      200,
    );

    const second = await signup(t);
    await markEmailVerified(t, second);
    expect((await call(t, second, 'POST', '/v1/invite-links/accept', { token })).statusCode).toBe(
      200,
    );
    const third = await signup(t);
    await markEmailVerified(t, third);
    expect((await call(t, third, 'POST', '/v1/invite-links/accept', { token })).statusCode).toBe(
      404,
    );

    // A used-up link stays listed until it expires, so the studio can see it was used.
    const list = await call(t, owner, 'GET', `/v1/orgs/${orgId}/invite-links`);
    expect(list.json().items).toEqual([
      expect.objectContaining({ id: link.id, uses: 2, maxUses: 2, role: 'DEVELOPER' }),
    ]);
  });

  it('stops working once revoked', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invite-links`, {
      role: 'VIEWER',
    });
    const { url, link } = created.json<{ url: string; link: { id: string; maxUses: null } }>();
    expect(link.maxUses).toBeNull();
    expect(
      (await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/invite-links/${link.id}`)).statusCode,
    ).toBe(204);
    const person = await signup(t);
    await markEmailVerified(t, person);
    const response = await call(t, person, 'POST', '/v1/invite-links/accept', {
      token: tokenOf(url),
    });
    expect(response.statusCode).toBe(404);
  });

  it('only lets members who can invite make links, never for owners or above their own role', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const developer = await signup(t);
    await invite(owner, orgId, developer, 'DEVELOPER');
    const admin = await signup(t);
    await invite(owner, orgId, admin, 'ADMIN');

    expect(
      (await call(t, developer, 'POST', `/v1/orgs/${orgId}/invite-links`, { role: 'VIEWER' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call(t, owner, 'POST', `/v1/orgs/${orgId}/invite-links`, { role: 'OWNER' }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call(t, admin, 'POST', `/v1/orgs/${orgId}/invite-links`, { role: 'ADMIN' }))
        .statusCode,
    ).toBe(201);
    const outsider = await signup(t);
    expect((await call(t, outsider, 'GET', `/v1/orgs/${orgId}/invite-links`)).statusCode).toBe(404);
  });
});
