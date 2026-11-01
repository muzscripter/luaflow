import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { SEEDED_POLICY_VERSIONS } from '@luaflow/contracts';
import { createPrismaClient, type User } from '@luaflow/db';
import { afterAll, describe, expect, it } from 'vitest';
import { PolicyService } from './policy.service.js';
import { IdentityService, type NewSignIn } from './identity.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
afterAll(async () => {
  await db.$disconnect();
});

const alerts: { user: User; signIn: NewSignIn }[] = [];
const identity = new IdentityService(db, new AuditLogService(db), {
  sessionTtlDays: 30,
  sessionIdleTimeoutHours: 24,
  policies: new PolicyService(db, new AuditLogService(db)),
  loginAlerts: {
    newDevice: (user, signIn) => {
      alerts.push({ user, signIn });
      return Promise.resolve();
    },
  },
});
const password = 'a perfectly fine passphrase';
const acceptance = {
  termsVersion: SEEDED_POLICY_VERSIONS.TERMS,
  dataUseVersion: SEEDED_POLICY_VERSIONS.DATA_USE,
  ageConfirmed: true as const,
};
const device = () => randomUUID();
const alertsFor = (userId: string) => alerts.filter((a) => a.user.id === userId);

describe('new sign-in alerts', () => {
  it('stays quiet for known browsers or networks and alerts for a new one', async () => {
    const home = { ipAddress: '198.51.100.7', userAgent: 'Firefox', deviceId: device() };
    const email = `alert-${randomUUID()}@example.com`;
    const { user } = await identity.signup(
      { email, password, displayName: 'Alert', ...acceptance },
      home,
    );

    await identity.login({ email, password }, home);
    // Same network, new browser: not new.
    await identity.login({ email, password }, { ...home, deviceId: device() });
    // Same browser, new network: not new.
    await identity.login({ email, password }, { ...home, ipAddress: '198.51.100.8' });
    expect(alertsFor(user.id)).toHaveLength(0);

    await identity.login(
      { email, password },
      { ipAddress: '203.0.113.50', userAgent: 'Unknown phone', deviceId: device() },
    );
    const sent = alertsFor(user.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.signIn).toMatchObject({
      ipAddress: '203.0.113.50',
      userAgent: 'Unknown phone',
    });
  });

  it('does not block sign-in when the alert cannot be sent', async () => {
    const failing = new IdentityService(db, new AuditLogService(db), {
      sessionTtlDays: 30,
      sessionIdleTimeoutHours: 24,
      policies: new PolicyService(db, new AuditLogService(db)),
      loginAlerts: { newDevice: () => Promise.reject(new Error('mail down')) },
    });
    const email = `alert-${randomUUID()}@example.com`;
    await failing.signup(
      { email, password, displayName: 'Alert', ...acceptance },
      { ipAddress: '198.51.100.9', deviceId: device() },
    );
    const issued = await failing.login(
      { email, password },
      { ipAddress: '203.0.113.51', deviceId: device() },
    );
    expect('token' in issued).toBe(true);
  });
});
