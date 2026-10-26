import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { AuditLogService } from './audit-log.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);

afterAll(async () => {
  await db.$disconnect();
});

async function makeOrg() {
  return db.organization.create({
    data: { id: uuidv7(), slug: `a-${randomUUID().slice(0, 12)}`, name: 'A' },
  });
}

describe('AuditLogService', () => {
  it('pages newest first, filters by action, and scopes to the org', async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const actor = { type: 'USER' as const, userId: uuidv7() };
    for (let i = 0; i < 5; i += 1) {
      await audit.record({ orgId: org.id, actor, action: 'org.updated', metadata: { i } });
    }
    await audit.record({ orgId: org.id, actor, action: 'org.member.removed' });
    await audit.record({ orgId: other.id, actor, action: 'org.updated' });

    const first = await audit.listForOrg(org.id, { limit: 4 });
    expect(first.items).toHaveLength(4);
    expect(first.items[0]?.action).toBe('org.member.removed');
    expect(first.nextCursor).not.toBeNull();
    const second = await audit.listForOrg(org.id, { limit: 4, cursor: first.nextCursor! });
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();

    const filtered = await audit.listForOrg(org.id, { limit: 50, action: 'org.updated' });
    expect(filtered.items).toHaveLength(5);
    expect(filtered.items.map((item) => item.metadata?.['i'])).toEqual([4, 3, 2, 1, 0]);
  });

  it('redacts secret-looking metadata defensively', async () => {
    const org = await makeOrg();
    await audit.record({
      orgId: org.id,
      actor: { type: 'SYSTEM' },
      action: 'org.updated',
      metadata: { token: 'should-not-be-stored', note: 'ok' },
    });
    const [entry] = (await audit.listForOrg(org.id, { limit: 1 })).items;
    expect(entry?.metadata).toEqual({ token: '[redacted]', note: 'ok' });
  });

  it('rejects malformed cursors', async () => {
    await expect(audit.listForOrg(uuidv7(), { limit: 1, cursor: "1' OR 1=1" })).rejects.toThrow(
      /cursor/i,
    );
  });
});
