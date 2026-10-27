import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  markEmailVerified,
  signup,
  startTestApp,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

interface Me {
  user: { jobRole: string | null; startWith: string | null; onboarded: boolean };
}

describe('Let’s get to know you', () => {
  it('saves the answers and marks the member onboarded', async () => {
    const member = await signup(t);
    const before = await call(t, member, 'GET', '/v1/auth/me');
    expect(before.json<Me>().user.onboarded).toBe(false);

    const saved = await call(t, member, 'PATCH', '/v1/auth/profile', {
      displayName: 'Muz Salomon',
      jobRole: 'developer',
      startWith: 'analytics',
      productNews: true,
      onboarded: true,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const after = (await call(t, member, 'GET', '/v1/auth/me')).json<Me>().user;
    expect(after).toMatchObject({ jobRole: 'developer', startWith: 'analytics', onboarded: true });
  });

  it('refuses answers outside the lists', async () => {
    const member = await signup(t);
    const bad = await call(t, member, 'PATCH', '/v1/auth/profile', {
      jobRole: 'ceo-of-everything',
    });
    expect(bad.statusCode).toBe(400);
    const notFalse = await call(t, member, 'PATCH', '/v1/auth/profile', { onboarded: false });
    expect(notFalse.statusCode).toBe(400);
  });
});

describe('Waiting for an invite?', () => {
  it('lists and joins invitations to the member’s own verified address only', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const invitee = await signup(t);
    const stranger = await signup(t);
    const sent = await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: invitee.email,
      role: 'DEVELOPER',
    });
    expect(sent.statusCode, sent.body).toBe(201);
    const invitationId = sent.json<{ invitation: { id: string } }>().invitation.id;

    // Unverified addresses see nothing and cannot join from the list.
    const hidden = await call(t, invitee, 'GET', '/v1/invitations/mine');
    expect(hidden.json<{ invitations: unknown[] }>().invitations).toEqual([]);
    const early = await call(t, invitee, 'POST', `/v1/invitations/mine/${invitationId}/accept`, {});
    expect(early.statusCode).toBe(403);

    await markEmailVerified(t, invitee);
    await markEmailVerified(t, stranger);
    const listed = await call(t, invitee, 'GET', '/v1/invitations/mine');
    expect(listed.json<{ invitations: { id: string; role: string }[] }>().invitations).toEqual([
      expect.objectContaining({ id: invitationId, role: 'DEVELOPER' }),
    ]);

    // Someone else's invitation looks like one that does not exist.
    expect((await call(t, stranger, 'GET', '/v1/invitations/mine')).json()).toEqual({
      invitations: [],
    });
    const stolen = await call(
      t,
      stranger,
      'POST',
      `/v1/invitations/mine/${invitationId}/accept`,
      {},
    );
    expect(stolen.statusCode).toBe(404);

    const joined = await call(
      t,
      invitee,
      'POST',
      `/v1/invitations/mine/${invitationId}/accept`,
      {},
    );
    expect(joined.statusCode, joined.body).toBe(200);
    expect((await call(t, invitee, 'GET', `/v1/orgs/${orgId}`)).statusCode).toBe(200);
    expect((await call(t, stranger, 'GET', `/v1/orgs/${orgId}`)).statusCode).toBe(404);

    // Single use.
    const again = await call(t, invitee, 'POST', `/v1/invitations/mine/${invitationId}/accept`, {});
    expect(again.statusCode).toBe(404);
    expect((await call(t, invitee, 'GET', '/v1/invitations/mine')).json()).toEqual({
      invitations: [],
    });
  });
});
