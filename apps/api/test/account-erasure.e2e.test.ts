import { randomUUID } from 'node:crypto';
import { uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe('account erasure', () => {
  it('erases personal data, closes a studio they alone occupy, and rejects the old login', async () => {
    const user = await signup(t);
    const orgId = await createOrg(t, user);
    const removed = await call(t, user, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: user.email,
      password: PASSWORD,
    });
    expect(removed.statusCode, removed.body).toBe(204);
    expect((await call(t, user, 'GET', '/v1/auth/me')).statusCode).toBe(401);
    const login = await call(t, null, 'POST', '/v1/auth/login', {
      email: user.email,
      password: PASSWORD,
    });
    expect(login.statusCode).toBe(401);
    const row = await t.db.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(row.deletedAt).not.toBeNull();
    expect(row.displayName).toBe('Deleted user');
    expect(row.email).not.toBe(user.email);
    expect(await t.db.passwordCredential.findUnique({ where: { userId: user.userId } })).toBeNull();
    expect(await t.db.session.count({ where: { userId: user.userId } })).toBe(0);
    const org = await t.db.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.deletedAt).not.toBeNull();
    const log = await t.db.auditLog.findFirst({
      where: { action: 'account.erased', targetId: user.userId },
    });
    expect(log?.actorUserId).toBe(user.userId);
    expect(JSON.stringify(log?.metadata ?? {})).not.toContain(user.email);
  });

  it('refuses while they are the only owner of a studio that still has other people', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const other = await signup(t);
    await t.db.membership.create({
      data: { id: uuidv7(), orgId, userId: other.userId, role: 'DEVELOPER' },
    });
    const removed = await call(t, owner, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: owner.email,
      password: PASSWORD,
    });
    expect(removed.statusCode).toBe(409);
    const wrong = await call(t, other, 'POST', '/v1/auth/account/deletion', {
      confirmEmail: `not-${randomUUID()}@example.com`,
      password: PASSWORD,
    });
    expect(wrong.statusCode).toBe(400);
  });
});
