import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, SEEDED_POLICY_VERSIONS } from '@luaflow/contracts';
import { createPrismaClient, type User } from '@luaflow/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountEmailService, type AccountNotifier } from './account-email.service.js';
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
const policies = new PolicyService(db, audit, { clock });
const identity = new IdentityService(db, audit, {
  sessionTtlDays: 30,
  sessionIdleTimeoutHours: 24,
  policies,
  clock,
});

class CapturingNotifier implements AccountNotifier {
  readonly sent: { kind: string; userId: string; token: string }[] = [];
  fail = false;
  emailVerification(user: User, token: string) {
    return this.record('verify', user, token);
  }
  passwordReset(user: User, token: string) {
    return this.record('reset', user, token);
  }
  private record(kind: string, user: User, token: string) {
    if (this.fail) {
      return Promise.reject(new Error('smtp down'));
    }
    this.sent.push({ kind, userId: user.id, token });
    return Promise.resolve();
  }
  last(kind: string, userId: string) {
    return this.sent.findLast((s) => s.kind === kind && s.userId === userId)?.token ?? '';
  }
}

const notifier = new CapturingNotifier();
const deliveryErrors: unknown[] = [];
const service = new AccountEmailService(db, audit, notifier, {
  clock,
  onDeliveryError: (error) => deliveryErrors.push(error),
});
const request = { ipAddress: '203.0.113.9', userAgent: 'vitest', requestId: 'req-e' };
const password = 'a perfectly fine passphrase';

async function newUser() {
  const address = `user-${randomUUID()}@example.com`;
  return identity.signup(
    {
      email: address,
      password,
      displayName: 'Test User',
      termsVersion: SEEDED_POLICY_VERSIONS.TERMS,
      dataUseVersion: SEEDED_POLICY_VERSIONS.DATA_USE,
      ageConfirmed: true as const,
    },
    request,
  );
}

async function expectInvalid(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe('validation_failed');
}

beforeEach(() => {
  now = new Date('2026-10-26T12:00:00Z');
  notifier.fail = false;
});

afterAll(async () => {
  await db.$disconnect();
});

describe('email verification', () => {
  it('verifies once with the emailed token and stores only its hash', async () => {
    const { user } = await newUser();
    await service.sendVerification(user, request);
    const token = notifier.last('verify', user.id);
    expect(token.length).toBeGreaterThan(30);
    const stored = await db.userToken.findFirstOrThrow({ where: { userId: user.id } });
    expect(Buffer.from(stored.tokenHash).toString('utf8')).not.toContain(token);

    await service.verifyEmail(token, request);
    const fresh = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(fresh.emailVerifiedAt).toEqual(now);
    await expectInvalid(service.verifyEmail(token, request));
  });

  it('rejects expired tokens and throttles resends', async () => {
    const { user } = await newUser();
    expect((await service.sendVerification(user, request)).status).toBe('sent');
    const again = await service.sendVerification(user, request);
    expect(again).toEqual({ status: 'recently_sent', retryAfterSeconds: 60 });
    expect(notifier.sent.filter((s) => s.userId === user.id)).toHaveLength(1);
    const token = notifier.last('verify', user.id);
    now = new Date(now.getTime() + 25 * 3_600_000);
    await expectInvalid(service.verifyEmail(token, request));
  });

  it('reports a failed delivery instead of claiming it was sent, and allows a retry', async () => {
    const { user } = await newUser();
    notifier.fail = true;
    const error = await service.sendVerification(user, request).catch((caught: unknown) => caught);
    expect((error as AppError).code).toBe('provider_unavailable');
    expect(await db.userToken.count({ where: { userId: user.id } })).toBe(0);
    notifier.fail = false;
    expect((await service.sendVerification(user, request)).status).toBe('sent');
  });

  it('does not let a reset token verify an email', async () => {
    const { user } = await newUser();
    await service.requestPasswordReset(user.email, request);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await expectInvalid(service.verifyEmail(notifier.last('reset', user.id), request));
  });
});

describe('password reset', () => {
  it('resets the password, signs out every session and invalidates the link', async () => {
    const { user, token: sessionToken } = await newUser();
    await service.requestPasswordReset(user.email, request);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const token = notifier.last('reset', user.id);

    await service.resetPassword(token, 'a brand new passphrase here', request);
    expect(await identity.authenticate(sessionToken)).toBeNull();
    await identity.login({ email: user.email, password: 'a brand new passphrase here' }, request);
    await expectInvalid(service.resetPassword(token, 'yet another passphrase', request));
    const fresh = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(fresh.emailVerifiedAt).not.toBeNull();
  });

  it('will not email another reset link until the gap has passed', async () => {
    const { user } = await newUser();
    await service.requestPasswordReset(user.email, request);
    await service.requestPasswordReset(user.email, request);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const first = notifier.sent.filter((item) => item.kind === 'reset' && item.userId === user.id);
    expect(first).toHaveLength(1);

    now = new Date(now.getTime() + 61_000);
    await service.requestPasswordReset(user.email, request);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const again = notifier.sent.filter((item) => item.kind === 'reset' && item.userId === user.id);
    expect(again).toHaveLength(2);
    expect(again[1]?.token).not.toBe(again[0]?.token);
  });

  it('answers the same for unknown emails and survives delivery failures', async () => {
    await expect(
      service.requestPasswordReset('nobody-here@example.com', request),
    ).resolves.toBeUndefined();
    const { user } = await newUser();
    notifier.fail = true;
    await expect(service.requestPasswordReset(user.email, request)).resolves.toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(deliveryErrors.length).toBeGreaterThan(0);
  });

  it('enforces the password policy and expiry', async () => {
    const { user } = await newUser();
    await service.requestPasswordReset(user.email, request);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const token = notifier.last('reset', user.id);
    await expectInvalid(service.resetPassword(token, 'short', request));
    now = new Date(now.getTime() + 61 * 60_000);
    await expectInvalid(service.resetPassword(token, 'a long enough passphrase', request));
  });
});
