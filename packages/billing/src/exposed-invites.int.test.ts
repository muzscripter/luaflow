import { randomBytes } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { createPrismaClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { revokeExposedAccessInvites } from './exposed-invites.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
afterAll(async () => {
  await db.$disconnect();
});

// Dated far in the past so invites other tests create "now" never fall under the cutoff.
const old = new Date('2001-01-01T00:00:00Z');
const cutoff = new Date('2001-06-01T00:00:00Z');

async function invite(data: {
  createdAt: Date;
  uses?: number;
  maxUses?: number;
  expiresAt?: Date | null;
  revokedAt?: Date | null;
}) {
  const id = uuidv7();
  await db.accessInvite.create({
    data: {
      id,
      codeHash: randomBytes(32).toString('hex'),
      prefix: 'INV-TEST',
      label: 'exposed-invites test',
      maxUses: data.maxUses ?? 1,
      uses: data.uses ?? 0,
      expiresAt: data.expiresAt ?? null,
      revokedAt: data.revokedAt ?? null,
      createdById: uuidv7(),
      createdAt: data.createdAt,
    },
  });
  return id;
}

describe('revokeExposedAccessInvites', () => {
  it('turns off only still-usable invites from before the cutoff, with an audit row, once', async () => {
    const usable = await invite({ createdAt: old });
    const multiUse = await invite({ createdAt: old, uses: 1, maxUses: 3 });
    const usedUp = await invite({ createdAt: old, uses: 1 });
    const expired = await invite({ createdAt: old, expiresAt: new Date('2002-01-01T00:00:00Z') });
    const alreadyOff = await invite({ createdAt: old, revokedAt: old });
    const afterCutoff = await invite({ createdAt: new Date('2001-07-01T00:00:00Z') });

    const dry = await revokeExposedAccessInvites(db, audit, {
      createdBefore: cutoff,
      dryRun: true,
    });
    expect(dry).toEqual({ matched: 2, revoked: 0 });
    expect(
      (await db.accessInvite.findUniqueOrThrow({ where: { id: usable } })).revokedAt,
    ).toBeNull();

    const applied = await revokeExposedAccessInvites(db, audit, {
      createdBefore: cutoff,
      dryRun: false,
    });
    expect(applied).toEqual({ matched: 2, revoked: 2 });

    const state = Object.fromEntries(
      (
        await db.accessInvite.findMany({
          where: { id: { in: [usable, multiUse, usedUp, expired, alreadyOff, afterCutoff] } },
          select: { id: true, revokedAt: true },
        })
      ).map((row) => [row.id, row.revokedAt]),
    );
    expect(state[usable]).not.toBeNull();
    expect(state[multiUse]).not.toBeNull();
    expect(state[usedUp]).toBeNull();
    expect(state[expired]).toBeNull();
    expect(state[alreadyOff]).toEqual(old);
    expect(state[afterCutoff]).toBeNull();

    const rows = await db.auditLog.findMany({
      where: { action: 'admin.access_invite_revoked', targetId: { in: [usable, multiUse] } },
      select: { actorType: true, metadata: true },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.actorType === 'SYSTEM')).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('INV-');

    expect(
      await revokeExposedAccessInvites(db, audit, { createdBefore: cutoff, dryRun: false }),
    ).toEqual({ matched: 0, revoked: 0 });
  });
});
