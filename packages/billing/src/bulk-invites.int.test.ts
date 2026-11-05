import { randomBytes } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { createPrismaClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { CreditsService } from './credits.js';
import { PlatformAdminService, type PlatformAdmin } from './admin.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const now = new Date('2026-11-04T12:00:00Z');
const audit = new AuditLogService(db);
const service = new PlatformAdminService(db, audit, new CreditsService(db, { clock: () => now }), {
  admins: ['admin@shiplua.test'],
  clock: () => now,
});
const admin: PlatformAdmin = { userId: uuidv7(), email: 'admin@shiplua.test' };
afterAll(async () => {
  await db.$disconnect();
});

async function invite(
  data: { uses?: number; maxUses?: number; expiresAt?: Date | null; revokedAt?: Date | null } = {},
) {
  const id = uuidv7();
  await db.accessInvite.create({
    data: {
      id,
      codeHash: randomBytes(32).toString('hex'),
      prefix: 'INV-BULK',
      label: 'bulk revoke test',
      maxUses: data.maxUses ?? 1,
      uses: data.uses ?? 0,
      expiresAt: data.expiresAt ?? null,
      revokedAt: data.revokedAt ?? null,
      createdById: admin.userId,
    },
  });
  return id;
}

describe('revokeAccessInvites', () => {
  it('turns off usable invites with one audit row each and reports the rest as skipped', async () => {
    const a = await invite();
    const b = await invite({ uses: 1, maxUses: 3 });
    const usedUp = await invite({ uses: 1 });
    const expired = await invite({ expiresAt: new Date('2026-11-01T00:00:00Z') });
    const off = await invite({ revokedAt: new Date('2026-11-02T00:00:00Z') });
    const unknown = uuidv7();

    const result = await service.revokeAccessInvites(admin, [
      a,
      b,
      a,
      usedUp,
      expired,
      off,
      unknown,
    ]);
    expect([...result.revoked].sort()).toEqual([a, b].sort());
    expect([...result.skipped].sort()).toEqual([usedUp, expired, off, unknown].sort());

    const rows = await db.accessInvite.findMany({
      where: { id: { in: [a, b, usedUp, expired, off] } },
      select: { id: true, revokedAt: true },
    });
    const state = Object.fromEntries(rows.map((row) => [row.id, row.revokedAt]));
    expect(state[a]).toEqual(now);
    expect(state[b]).toEqual(now);
    expect(state[usedUp]).toBeNull();
    expect(state[expired]).toBeNull();
    expect(state[off]).toEqual(new Date('2026-11-02T00:00:00Z'));

    const audits = await db.auditLog.findMany({
      where: {
        action: 'admin.access_invite_revoked',
        targetId: { in: [a, b, usedUp, expired, off, unknown] },
      },
      select: { actorType: true, targetId: true, metadata: true },
    });
    expect(audits.map((row) => row.targetId).sort()).toEqual([a, b].sort());
    expect(audits.every((row) => row.actorType === 'USER')).toBe(true);
    expect(JSON.stringify(audits)).not.toContain('INV-');
  });

  it('is idempotent: a second call revokes nothing and writes no audit rows', async () => {
    const a = await invite();
    await service.revokeAccessInvites(admin, [a]);
    const again = await service.revokeAccessInvites(admin, [a]);
    expect(again).toEqual({ revoked: [], skipped: [a] });
    expect(await db.auditLog.count({ where: { targetId: a } })).toBe(1);
  });
});
