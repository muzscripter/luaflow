import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { createPrismaClient, type User } from '@luaflow/db';
import { afterAll, describe, expect, it } from 'vitest';
import { IdentityService } from './identity.service.js';
import type { NewSignInNotice, NewSignInNotifier } from './new-device.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
afterAll(async () => {
  await db.$disconnect();
});

class CapturingNotifier implements NewSignInNotifier {
  readonly sent: { userId: string; notice: NewSignInNotice }[] = [];
  newSignIn(user: User, notice: NewSignInNotice) {
    this.sent.push({ userId: user.id, notice });
    return Promise.resolve();
  }
  to(userId: string) {
    return this.sent.filter((s) => s.userId === userId);
  }
}

let now = new Date('2026-10-29T12:00:00Z');
const notifier = new CapturingNotifier();
const identity = new IdentityService(db, new AuditLogService(db), {
  sessionTtlDays: 30,
  sessionIdleTimeoutHours: 24,
  newDeviceAlerts: { notifier },
  clock: () => now,
});
const password = 'a perfectly fine passphrase';
const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const from = (ipAddress: string, userAgent = CHROME_WIN) => ({ ipAddress, userAgent });

async function newUser() {
  const email = `device-${randomUUID()}@example.com`;
  const issued = await identity.signup(
    { email, password, displayName: 'Device User' },
    from('203.0.113.9'),
  );
  return { email, userId: issued.user.id };
}

const login = (email: string, request: { ipAddress: string; userAgent: string }) =>
  identity.login({ email, password }, request);

describe('new sign-in alerts', () => {
  it('stays quiet on the first sign-in and on known places, and alerts on a new one', async () => {
    const { email, userId } = await newUser();
    await login(email, from('203.0.113.9'));
    await login(email, from('203.0.113.50')); // same /24, same browser
    expect(notifier.to(userId)).toHaveLength(0);

    await login(email, from('198.51.100.7', SAFARI_MAC));
    const sent = notifier.to(userId);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.notice).toEqual({ device: 'Safari on macOS', at: now });

    await login(email, from('198.51.100.8', SAFARI_MAC));
    expect(notifier.to(userId)).toHaveLength(1);

    const rows = await db.signInDevice.findMany({ where: { userId } });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.fingerprint).toHaveLength(32);
      expect(Buffer.from(row.fingerprint).toString('latin1')).not.toContain('198.51.100');
    }
    const logins = await db.auditLog.findMany({
      where: { actorUserId: userId, action: 'auth.login.succeeded' },
    });
    expect(logins).toHaveLength(4);
    expect(logins.filter((row) => row.metadata !== null)).toEqual([
      expect.objectContaining({ metadata: { newDevice: true } }),
    ]);
  });

  it('counts a place unseen for 90 days as new again', async () => {
    const { email, userId } = await newUser();
    await login(email, from('203.0.113.9'));
    await login(email, from('198.51.100.7'));
    expect(notifier.to(userId)).toHaveLength(1);

    now = new Date(now.getTime() + 89 * 86_400_000);
    await login(email, from('203.0.113.9'));
    expect(notifier.to(userId)).toHaveLength(1);

    now = new Date(now.getTime() + 91 * 86_400_000);
    await login(email, from('198.51.100.7'));
    expect(notifier.to(userId)).toHaveLength(2);
  });

  it('sends at most three alerts a day', async () => {
    const { email, userId } = await newUser();
    await login(email, from('203.0.113.9'));
    for (let i = 1; i <= 5; i += 1) {
      await login(email, from(`198.51.${i}.7`));
    }
    expect(notifier.to(userId)).toHaveLength(3);

    now = new Date(now.getTime() + 86_400_000 + 1_000);
    await login(email, from('192.0.2.1'));
    expect(notifier.to(userId)).toHaveLength(4);
  });

  it('never fails the sign-in when the email cannot be sent', async () => {
    const failing = new IdentityService(db, new AuditLogService(db), {
      sessionTtlDays: 30,
      sessionIdleTimeoutHours: 24,
      newDeviceAlerts: {
        notifier: { newSignIn: () => Promise.reject(new Error('smtp down')) },
        onDeliveryError: () => undefined,
      },
      clock: () => now,
    });
    const { email } = await newUser();
    await failing.login({ email, password }, from('203.0.113.9'));
    const result = await failing.login({ email, password }, from('198.51.100.7'));
    expect('sessionId' in result).toBe(true);
  });
});
