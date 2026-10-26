import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from './client.js';
import { isUniqueViolation } from './errors.js';
import { inspectDatabaseRole } from './role-check.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });

afterAll(async () => {
  await db.$disconnect();
});

async function createOrg(slug = `org-${randomUUID().slice(0, 8)}`) {
  return db.organization.create({ data: { id: randomUUID(), slug, name: 'Test org' } });
}

// The app role lacks the privilege outright; the schema owner is stopped by the trigger.
const REJECTED = /append-only|permission denied/;

describe('database constraints', () => {
  it('rejects UPDATE, DELETE and TRUNCATE on audit_logs', async () => {
    const entry = await db.auditLog.create({
      data: { id: randomUUID(), actorType: 'SYSTEM', action: 'test.append_only' },
    });
    await expect(
      db.auditLog.update({ where: { id: entry.id }, data: { action: 'tampered' } }),
    ).rejects.toThrow(REJECTED);
    await expect(db.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow(REJECTED);
    await expect(db.$executeRawUnsafe('TRUNCATE audit_logs')).rejects.toThrow(REJECTED);
    const stillThere = await db.auditLog.findUnique({ where: { id: entry.id } });
    expect(stillThere?.action).toBe('test.append_only');
  });

  it('enforces normalized emails', async () => {
    await expect(
      db.user.create({ data: { id: randomUUID(), email: 'Mixed@Example.com', displayName: 'x' } }),
    ).rejects.toThrow();
  });

  it('enforces slug format and uniqueness', async () => {
    const org = await createOrg();
    await expect(createOrg(org.slug)).rejects.toSatisfy((error) =>
      isUniqueViolation(error, 'slug'),
    );
    await expect(createOrg('Bad--Slug')).rejects.toThrow();
  });

  it('allows only one open invitation per email per org', async () => {
    const org = await createOrg();
    const base = {
      orgId: org.id,
      email: 'invitee@example.com',
      role: 'VIEWER' as const,
      invitedById: randomUUID(),
      expiresAt: new Date(Date.now() + 86_400_000),
    };
    await db.invitation.create({
      data: { ...base, id: randomUUID(), tokenHash: Buffer.from(randomUUID()) },
    });
    await expect(
      db.invitation.create({
        data: { ...base, id: randomUUID(), tokenHash: Buffer.from(randomUUID()) },
      }),
    ).rejects.toSatisfy((error) => isUniqueViolation(error));
  });

  it('enforces one membership per user per org', async () => {
    const org = await createOrg();
    const user = await db.user.create({
      data: { id: randomUUID(), email: `${randomUUID()}@example.com`, displayName: 'u' },
    });
    await db.membership.create({
      data: { id: randomUUID(), orgId: org.id, userId: user.id, role: 'OWNER' },
    });
    await expect(
      db.membership.create({
        data: { id: randomUUID(), orgId: org.id, userId: user.id, role: 'VIEWER' },
      }),
    ).rejects.toSatisfy((error) => isUniqueViolation(error));
  });
});

describe('application role', () => {
  it('connects as a role that cannot bypass row-level security', async () => {
    const info = await inspectDatabaseRole(db);
    expect(info.superuser).toBe(false);
    expect(info.bypassRls).toBe(false);
  });
});
