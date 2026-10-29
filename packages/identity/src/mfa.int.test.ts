import { randomBytes, randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, MFA_CHALLENGE_TTL_MS, MFA_SIGN_IN_EXPIRED } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import {
  base32Decode,
  EnvelopeEncryptor,
  LocalDevKms,
  totpCode,
  totpStep,
} from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { IdentityService } from './identity.service.js';
import { MfaService } from './mfa.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
afterAll(async () => {
  await db.$disconnect();
});

let now = new Date('2026-10-26T12:00:00Z');
const clock = () => now;
const audit = new AuditLogService(db);
const encryptor = new EnvelopeEncryptor(
  new LocalDevKms(randomBytes(32).toString('base64'), 'test'),
);
const mfa = new MfaService(db, audit, encryptor, { clock });
const identity = new IdentityService(db, audit, {
  sessionTtlDays: 30,
  sessionIdleTimeoutHours: 24,
  secondFactor: mfa,
  clock,
});
const request = { ipAddress: '203.0.113.9', userAgent: 'vitest', requestId: 'req-mfa' };
const password = 'a perfectly fine passphrase';

async function expectAppError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy(
    (error: unknown) => error instanceof AppError && error.code === code,
  );
}

/** Signs up and turns MFA on; returns the secret so tests can mint codes. */
async function enrolledUser() {
  const address = `mfa-${randomUUID()}@example.com`;
  const issued = await identity.signup(
    { email: address, password, displayName: 'MFA User' },
    request,
  );
  const enrollment = await mfa.beginEnrollment(issued.user.id, address);
  const secret = base32Decode(enrollment.secret);
  const codes = await mfa.confirmEnrollment(
    issued.user.id,
    issued.sessionId,
    totpCode(secret, totpStep(now)),
    request,
  );
  now = new Date(now.getTime() + 30_000); // move past the step used to confirm
  return { address, user: issued.user, sessionId: issued.sessionId, secret, codes };
}

describe('two-step sign-in', () => {
  it('stores the secret encrypted and reports status', async () => {
    const { user, secret, codes } = await enrolledUser();
    const row = await db.totpFactor.findUniqueOrThrow({ where: { userId: user.id } });
    expect(Buffer.from(row.ciphertext).includes(secret)).toBe(false);
    expect(row.kmsKeyId).toBe('local-dev-kms:v1');
    expect(codes).toHaveLength(10);
    expect(await mfa.status(user.id)).toMatchObject({
      enabled: true,
      recoveryCodesRemaining: 10,
      available: true,
      pendingSetup: false,
    });
  });

  it('reports pending setup until confirm, and keeps MFA off until then', async () => {
    const address = `mfa-${randomUUID()}@example.com`;
    const issued = await identity.signup(
      { email: address, password, displayName: 'MFA User' },
      request,
    );
    expect(await mfa.status(issued.user.id)).toMatchObject({
      enabled: false,
      pendingSetup: false,
      available: true,
    });
    await mfa.beginEnrollment(issued.user.id, address);
    expect(await mfa.status(issued.user.id)).toMatchObject({
      enabled: false,
      pendingSetup: true,
    });
    expect(await mfa.isEnabled(issued.user.id)).toBe(false);
    const login = await identity.login({ email: address, password }, request);
    expect('mfaRequired' in login).toBe(false);
  });

  it('rejects a wrong confirmation code and keeps MFA off', async () => {
    const address = `mfa-${randomUUID()}@example.com`;
    const issued = await identity.signup(
      { email: address, password, displayName: 'MFA User' },
      request,
    );
    await mfa.beginEnrollment(issued.user.id, address);
    await expectAppError(
      mfa.confirmEnrollment(issued.user.id, issued.sessionId, '000000', request),
      'validation_failed',
    );
    expect(await mfa.isEnabled(issued.user.id)).toBe(false);
    expect((await mfa.status(issued.user.id)).pendingSetup).toBe(true);
  });

  it('requires a code after the password, and a code works only once', async () => {
    const { address, secret } = await enrolledUser();
    const pending = await identity.login({ email: address, password }, request);
    expect(pending).toMatchObject({ mfaRequired: true });
    if (!('mfaRequired' in pending)) {
      throw new Error('expected a challenge');
    }
    const code = totpCode(secret, totpStep(now));
    const issued = await identity.completeMfaLogin(pending.challengeToken, code, request);
    const session = await db.session.findUniqueOrThrow({ where: { id: issued.sessionId } });
    expect(session.mfaVerifiedAt).not.toBeNull();
    // Same challenge again: consumed.
    await expectAppError(
      identity.completeMfaLogin(pending.challengeToken, code, request),
      'unauthenticated',
    );
    // New challenge, same code: replay of a used step.
    const again = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in again)) {
      throw new Error('expected a challenge');
    }
    await expectAppError(
      identity.completeMfaLogin(again.challengeToken, code, request),
      'validation_failed',
    );
  });

  it('limits guesses per challenge and expires challenges', async () => {
    const { address, secret } = await enrolledUser();
    const pending = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in pending)) {
      throw new Error('expected a challenge');
    }
    for (let i = 0; i < 5; i += 1) {
      await expectAppError(
        identity.completeMfaLogin(pending.challengeToken, '000000', request),
        'validation_failed',
      );
    }
    const good = totpCode(secret, totpStep(now));
    await expectAppError(
      identity.completeMfaLogin(pending.challengeToken, good, request),
      'unauthenticated',
    );
    const late = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in late)) {
      throw new Error('expected a challenge');
    }
    now = new Date(now.getTime() + 11 * 60_000);
    await expectAppError(
      identity.completeMfaLogin(late.challengeToken, totpCode(secret, totpStep(now)), request),
      'unauthenticated',
    );
  });

  it('keeps a pending two-step sign-in for 10 minutes, then says it expired', async () => {
    const { address, secret } = await enrolledUser();
    const pending = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in pending)) {
      throw new Error('expected a challenge');
    }
    expect(pending.expiresAt.getTime() - now.getTime()).toBe(MFA_CHALLENGE_TTL_MS);
    expect(MFA_CHALLENGE_TTL_MS).toBe(10 * 60_000);

    // Still fine just before the limit.
    now = new Date(now.getTime() + MFA_CHALLENGE_TTL_MS - 30_000);
    const early = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in early)) {
      throw new Error('expected a challenge');
    }
    now = new Date(now.getTime() + 9 * 60_000);
    const ok = await identity.completeMfaLogin(
      early.challengeToken,
      totpCode(secret, totpStep(now)),
      request,
    );
    expect(ok.sessionId).toBeTruthy();

    const late = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in late)) {
      throw new Error('expected a challenge');
    }
    now = new Date(now.getTime() + MFA_CHALLENGE_TTL_MS + 1_000);
    await expect(
      identity.completeMfaLogin(late.challengeToken, totpCode(secret, totpStep(now)), request),
    ).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof AppError &&
        error.code === 'unauthenticated' &&
        error.message === MFA_SIGN_IN_EXPIRED,
    );
  });

  it('accepts each recovery code once', async () => {
    const { address, user, codes } = await enrolledUser();
    const recovery = codes[0] ?? '';
    const first = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in first)) {
      throw new Error('expected a challenge');
    }
    await identity.completeMfaLogin(first.challengeToken, recovery.toUpperCase(), request);
    expect((await mfa.status(user.id)).recoveryCodesRemaining).toBe(9);
    const second = await identity.login({ email: address, password }, request);
    if (!('mfaRequired' in second)) {
      throw new Error('expected a challenge');
    }
    await expectAppError(
      identity.completeMfaLogin(second.challengeToken, recovery, request),
      'validation_failed',
    );
  });

  it('turns off only with the password and a valid code', async () => {
    const { address, user, secret } = await enrolledUser();
    const code = () => totpCode(secret, totpStep(now));
    await expectAppError(
      mfa.disable(user.id, 'wrong password!', code(), request),
      'validation_failed',
    );
    await expectAppError(mfa.disable(user.id, password, '123456', request), 'validation_failed');
    await mfa.disable(user.id, password, code(), request);
    expect(await mfa.isEnabled(user.id)).toBe(false);
    expect(await db.mfaRecoveryCode.count({ where: { userId: user.id } })).toBe(0);
    const login = await identity.login({ email: address, password }, request);
    expect('mfaRequired' in login).toBe(false);
  });

  it('reports unavailable without a key service', async () => {
    const bare = new MfaService(db, audit, null);
    const issued = await identity.signup(
      { email: `mfa-${randomUUID()}@example.com`, password, displayName: 'No KMS' },
      request,
    );
    expect(await bare.status(issued.user.id)).toMatchObject({
      available: false,
      enabled: false,
      pendingSetup: false,
    });
    await expectAppError(
      bare.beginEnrollment(issued.user.id, issued.user.email),
      'provider_unavailable',
    );
  });
});
