import { randomUUID } from 'node:crypto';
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

async function membershipIdOf(client: Client, orgId: string, userId: string) {
  const response = await call(t, client, 'GET', `/v1/orgs/${orgId}/members`);
  return response
    .json<{ items: { userId: string; membershipId: string }[] }>()
    .items.find((m) => m.userId === userId)!.membershipId;
}

describe('organization lifecycle', () => {
  it('creates an org with the caller as OWNER and lists it', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const list = await call(t, owner, 'GET', '/v1/orgs');
    expect(list.json<{ items: { org: { id: string }; role: string }[] }>().items).toEqual([
      expect.objectContaining({ org: expect.objectContaining({ id: orgId }), role: 'OWNER' }),
    ]);
  });

  it('returns 409 for a taken slug and 400 for a reserved one', async () => {
    const owner = await signup(t);
    const slug = `taken-${randomUUID().slice(0, 8)}`;
    expect((await call(t, owner, 'POST', '/v1/orgs', { name: 'A', slug })).statusCode).toBe(201);
    expect((await call(t, owner, 'POST', '/v1/orgs', { name: 'B', slug })).statusCode).toBe(409);
    expect(
      (await call(t, owner, 'POST', '/v1/orgs', { name: 'C', slug: 'admin' })).statusCode,
    ).toBe(400);
  });

  it('requires authentication', async () => {
    expect((await call(t, null, 'GET', '/v1/orgs')).statusCode).toBe(401);
  });
});

describe('tenant isolation', () => {
  it('returns 404 on every org route for a non-member', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const ownerMembership = await membershipIdOf(owner, orgId, owner.userId);
    const outsider = await signup(t);
    await createOrg(t, outsider); // outsider is an OWNER elsewhere, which must not matter

    const attempts: [Parameters<typeof call>[2], string, unknown?][] = [
      ['GET', `/v1/orgs/${orgId}`],
      ['PATCH', `/v1/orgs/${orgId}`, { name: 'Hijacked' }],
      ['GET', `/v1/orgs/${orgId}/members`],
      ['PATCH', `/v1/orgs/${orgId}/members/${ownerMembership}`, { role: 'VIEWER' }],
      ['DELETE', `/v1/orgs/${orgId}/members/${ownerMembership}`],
      ['POST', `/v1/orgs/${orgId}/invitations`, { email: outsider.email, role: 'OWNER' }],
      ['GET', `/v1/orgs/${orgId}/invitations`],
      ['DELETE', `/v1/orgs/${orgId}/invitations/${randomUUID()}`],
      ['GET', `/v1/orgs/${orgId}/audit-log`],
    ];
    for (const [method, url, payload] of attempts) {
      const response = await call(t, outsider, method, url, payload);
      expect(response.statusCode, `${method} ${url}`).toBe(404);
    }
    // Nothing changed.
    const org = await call(t, owner, 'GET', `/v1/orgs/${orgId}`);
    expect(org.json<{ org: { name: string } }>().org.name).toBe('E2E Studio');
  });

  it('rejects malformed ids before touching the database', async () => {
    const owner = await signup(t);
    expect((await call(t, owner, 'GET', `/v1/orgs/not-a-uuid`)).statusCode).toBe(400);
    expect((await call(t, owner, 'GET', `/v1/orgs/${randomUUID()}`)).statusCode).toBe(404);
  });
});

describe('roles over HTTP', () => {
  it('enforces the role matrix and audit-logs denials', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const viewer = await signup(t);
    const admin = await signup(t);
    await invite(owner, orgId, viewer, 'VIEWER');
    await invite(owner, orgId, admin, 'ADMIN');

    // Viewer can read but not invite, update or read the audit log.
    expect((await call(t, viewer, 'GET', `/v1/orgs/${orgId}/members`)).statusCode).toBe(200);
    expect(
      (
        await call(t, viewer, 'POST', `/v1/orgs/${orgId}/invitations`, {
          email: 'x@example.com',
          role: 'VIEWER',
        })
      ).statusCode,
    ).toBe(403);
    expect((await call(t, viewer, 'PATCH', `/v1/orgs/${orgId}`, { name: 'No' })).statusCode).toBe(
      403,
    );
    expect((await call(t, viewer, 'GET', `/v1/orgs/${orgId}/audit-log`)).statusCode).toBe(403);

    // Admin cannot promote to OWNER or demote the last owner.
    const viewerMembership = await membershipIdOf(owner, orgId, viewer.userId);
    const ownerMembership = await membershipIdOf(owner, orgId, owner.userId);
    expect(
      (
        await call(t, admin, 'PATCH', `/v1/orgs/${orgId}/members/${viewerMembership}`, {
          role: 'OWNER',
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await call(t, admin, 'PATCH', `/v1/orgs/${orgId}/members/${ownerMembership}`, {
          role: 'VIEWER',
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await call(t, admin, 'PATCH', `/v1/orgs/${orgId}/members/${viewerMembership}`, {
          role: 'DEVELOPER',
        })
      ).statusCode,
    ).toBe(200);

    // The owner cannot leave as the last owner.
    expect(
      (await call(t, owner, 'DELETE', `/v1/orgs/${orgId}/members/${ownerMembership}`)).statusCode,
    ).toBe(403);

    // The audit log shows the trail, including denials, to admins.
    const log = await call(t, admin, 'GET', `/v1/orgs/${orgId}/audit-log?limit=100`);
    expect(log.statusCode).toBe(200);
    const actions = log
      .json<{ items: { action: string; outcome: string }[] }>()
      .items.map((i) => `${i.action}:${i.outcome}`);
    expect(actions).toContain('org.created:success');
    expect(actions).toContain('org.invitation.accepted:success');
    expect(actions).toContain('org.member.role_changed:success');
    expect(actions).toContain('authz.denied:denied');
  });
});

describe('invitations over HTTP', () => {
  it('never returns the invitation token in API responses', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const response = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: `p-${randomUUID()}@example.com`,
      role: 'ANALYST',
    });
    const token = lastMailToken(t, 'invitation');
    expect(response.body).not.toContain(token);
    const list = await call(t, owner, 'GET', `/v1/orgs/${orgId}/invitations`);
    expect(list.body).not.toContain(token);
  });

  it('accepts once, only for the invited email', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const invitee = await signup(t);
    const stranger = await signup(t);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: invitee.email,
      role: 'DEVELOPER',
    });
    const token = lastMailToken(t, 'invitation');
    expect((await call(t, stranger, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(
      403,
    );
    expect((await call(t, invitee, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(
      200,
    );
    expect((await call(t, invitee, 'POST', '/v1/invitations/accept', { token })).statusCode).toBe(
      404,
    );
    const org = await call(t, invitee, 'GET', `/v1/orgs/${orgId}`);
    expect(org.json<{ role: string }>().role).toBe('DEVELOPER');
  });
});
