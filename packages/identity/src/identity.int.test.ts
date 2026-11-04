import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, SEEDED_POLICY_VERSIONS } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import { hashToken } from '@luaflow/security';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { IdentityService } from './identity.service.js';
import { PolicyService } from './policy.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
let now = new Date('2026-10-26T12:00:00Z');
const clock = () => now;
const policies = new PolicyService(db, audit, { clock, ipHashPepper: 'test-pepper' });
const service = new IdentityService(db, audit, {
  sessionTtlDays: 30,
  sessionIdleTimeoutHours: 24,
  maxFailedLogins: 3,
  lockoutMinutes: 15,
  policies,
  clock,
});
const request = { ipAddress: '203.0.113.7', userAgent: 'vitest', requestId: 'req-1' };
const password = 'a perfectly fine passphrase';
const acceptance = {
  termsVersion: SEEDED_POLICY_VERSIONS.TERMS,
  dataUseVersion: SEEDED_POLICY_VERSIONS.DATA_USE,
  ageConfirmed: true as const,
};

const email = () => `user-${randomUUID()}@example.com`;
async function loginSession(input: { email: string; password: string }, meta: typeof request) {
  const result = await service.login(input, meta);
  if ('mfaRequired' in result) {
    throw new Error('unexpected MFA challenge');
  }
  return result;
}
const signup = (address = email()) =>
  service.signup({ email: address, password, displayName: 'Test User', ...acceptance }, request);

beforeEach(() => {
  now = new Date('2026-10-26T12:00:00Z');
});

afterAll(async () => {
  await db.$disconnect();
});

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  return error as AppError;
}

describe('signup', () => {
  it('creates a user with an argon2id hash and a hashed session token', async () => {
    const issued = await signup();
    const credential = await db.passwordCredential.findUniqueOrThrow({
      where: { userId: issued.user.id },
    });
    expect(credential.hash.startsWith('$argon2id$')).toBe(true);
    const session = await db.session.findUniqueOrThrow({ where: { id: issued.sessionId } });
    expect(Buffer.from(session.tokenHash).equals(Buffer.from(hashToken(issued.token)))).toBe(true);
    expect(Buffer.from(session.tokenHash).toString('utf8')).not.toContain(issued.token);
    expect(session.expiresAt.getTime() - now.getTime()).toBe(30 * 86_400_000);
    const log = await db.auditLog.findFirst({
      where: { action: 'auth.signup', actorUserId: issued.user.id },
    });
    expect(log?.ipAddress).toBe('203.0.113.7');
  });

  it('rejects weak passwords', async () => {
    await expectAppError(
      service.signup(
        { email: email(), password: 'short', displayName: 'X', ...acceptance },
        request,
      ),
      'validation_failed',
    );
  });

  it('records policy acceptance proof with an IP hash', async () => {
    const issued = await signup();
    const rows = await db.policyAcceptance.findMany({ where: { userId: issued.user.id } });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.ipHash?.length === 64)).toBe(true);
    expect(rows.every((row) => row.ipHash && !row.ipHash.includes('203'))).toBe(true);
    expect(await policies.needsAcceptance(issued.user.id)).toBe(false);
  });

  it('rejects duplicate emails without confirming the address is taken', async () => {
    const address = email();
    await signup(address);
    const error = await expectAppError(signup(address), 'validation_failed');
    expect(error.message.toLowerCase()).not.toMatch(/already exists|taken|registered/);
    expect(error.message).toMatch(/sign in/i);
  });

  it('gives a taken email the same invite-only refusal as a new one', async () => {
    const gated = new IdentityService(db, audit, {
      sessionTtlDays: 30,
      sessionIdleTimeoutHours: 24,
      clock,
      policies,
      signupGate: {
        admit: async (tx, input) => {
          await tx.auditLog.count({ where: { targetId: input.userId } });
          if (input.code !== 'GOOD') throw new AppError('forbidden', 'Invite-only.');
        },
      },
    });
    const taken = email();
    await signup(taken);
    const attempt = (address: string, accessCode?: string) =>
      gated.signup(
        { email: address, password, displayName: 'X', accessCode, ...acceptance },
        request,
      );
    const fresh = await expectAppError(attempt(email()), 'forbidden');
    const existing = await expectAppError(attempt(taken), 'forbidden');
    expect(existing.message).toBe(fresh.message);
    await expectAppError(attempt(taken, 'GOOD'), 'validation_failed');
    expect(await db.user.count({ where: { email: { endsWith: '@signup-check.invalid' } } })).toBe(
      0,
    );
  });
});

describe('login', () => {
  it('returns identical errors for unknown email and wrong password', async () => {
    const address = email();
    await signup(address);
    const unknown = await expectAppError(
      service.login({ email: email(), password }, request),
      'unauthenticated',
    );
    const wrong = await expectAppError(
      service.login({ email: address, password: 'wrong passphrase here' }, request),
      'unauthenticated',
    );
    expect(unknown.message).toBe(wrong.message);
  });

  it('locks the account after repeated failures and keeps the same error while locked', async () => {
    const address = email();
    const { user } = await signup(address);
    for (let i = 0; i < 3; i += 1) {
      await expectAppError(
        service.login({ email: address, password: 'wrong passphrase here' }, request),
        'unauthenticated',
      );
    }
    const locked = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(locked.lockedUntil?.getTime()).toBe(now.getTime() + 15 * 60_000);
    // Correct password is refused while locked.
    await expectAppError(service.login({ email: address, password }, request), 'unauthenticated');
    expect(
      await db.auditLog.count({ where: { actorUserId: user.id, action: 'auth.login.locked' } }),
    ).toBe(1);
    // After the lockout window it works again and resets the counter.
    now = new Date(now.getTime() + 16 * 60_000);
    const issued = await loginSession({ email: address, password }, request);
    expect(issued.user.failedLoginCount).toBe(0);
  });

  it('issues a fresh token on every login (no fixation)', async () => {
    const address = email();
    const first = await signup(address);
    const second = await loginSession({ email: address, password }, request);
    expect(second.token).not.toBe(first.token);
    expect(second.sessionId).not.toBe(first.sessionId);
  });
});

describe('authenticate', () => {
  it('resolves a valid token and derives the CSRF token', async () => {
    const issued = await signup();
    const session = await service.authenticate(issued.token);
    expect(session?.user.id).toBe(issued.user.id);
    expect(session?.csrfToken).toBe(issued.csrfToken);
  });

  it('rejects garbage, revoked, expired and idle sessions', async () => {
    expect(await service.authenticate(undefined)).toBeNull();
    expect(await service.authenticate('short')).toBeNull();
    expect(await service.authenticate('x'.repeat(43))).toBeNull();

    const revoked = await signup();
    await service.logout(revoked.user.id, revoked.sessionId, request);
    expect(await service.authenticate(revoked.token)).toBeNull();

    const idle = await signup();
    now = new Date(now.getTime() + 25 * 3_600_000);
    expect(await service.authenticate(idle.token)).toBeNull();
    const idleRow = await db.session.findUniqueOrThrow({ where: { id: idle.sessionId } });
    expect(idleRow.revokedReason).toBe('idle_timeout');

    now = new Date('2026-10-26T12:00:00Z');
    const expiring = await signup();
    // Keep it active but move past the absolute lifetime in small steps.
    for (let day = 1; day <= 31; day += 1) {
      now = new Date(new Date('2026-10-26T12:00:00Z').getTime() + day * 86_400_000);
      const result = await service.authenticate(expiring.token);
      if (day < 30) {
        expect(result).not.toBeNull();
      } else {
        expect(result).toBeNull();
      }
    }
  });

  it('rejects sessions of disabled users', async () => {
    const issued = await signup();
    await db.user.update({ where: { id: issued.user.id }, data: { status: 'DISABLED' } });
    expect(await service.authenticate(issued.token)).toBeNull();
  });
});

describe('session management', () => {
  it('lists own sessions and revokes only own sessions', async () => {
    const address = email();
    const first = await signup(address);
    const second = await loginSession({ email: address, password }, request);
    const sessions = await service.listSessions(first.user.id, first.sessionId);
    expect(sessions.map((s) => s.id).sort()).toEqual([first.sessionId, second.sessionId].sort());
    expect(sessions.find((s) => s.id === first.sessionId)?.current).toBe(true);

    const other = await signup();
    await expectAppError(
      service.revokeSession(other.user.id, first.sessionId, request),
      'not_found',
    );
    await service.revokeSession(first.user.id, second.sessionId, request);
    expect(await service.authenticate(second.token)).toBeNull();
    expect(await service.authenticate(first.token)).not.toBeNull();
  });

  it('signs out every other session of the user only, with one audit row each', async () => {
    const address = email();
    const current = await signup(address);
    const laptop = await loginSession({ email: address, password }, request);
    const phone = await loginSession({ email: address, password }, request);
    const stranger = await signup();

    expect(await service.revokeOtherSessions(current.user.id, current.sessionId, request)).toBe(2);
    expect(await service.authenticate(laptop.token)).toBeNull();
    expect(await service.authenticate(phone.token)).toBeNull();
    expect(await service.authenticate(current.token)).not.toBeNull();
    expect(await service.authenticate(stranger.token)).not.toBeNull();
    const rows = await db.auditLog.findMany({
      where: { action: 'auth.session.revoked', actorUserId: current.user.id },
    });
    expect(rows.map((row) => row.targetId).sort()).toEqual(
      [laptop.sessionId, phone.sessionId].sort(),
    );
    expect(await service.revokeOtherSessions(current.user.id, current.sessionId, request)).toBe(0);
  });
});
