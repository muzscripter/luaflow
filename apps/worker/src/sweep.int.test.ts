import { randomUUID } from 'node:crypto';
import { createPrismaClient } from '@luaflow/db';
import { JOBS, JobRunsService, MemoryTransport } from '@luaflow/jobs';
import { afterAll, describe, expect, it } from 'vitest';
import { sweep } from './sweep.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
afterAll(async () => {
  await db.$disconnect();
});

describe('maintenance sweep', () => {
  // The sweep visits every workspace, and the shared test database keeps every workspace
  // earlier runs created, so this grows with the database rather than with the test.
  it('removes long-dead sessions and tokens but keeps live ones', async () => {
    const now = new Date();
    const user = await db.user.create({
      data: { id: randomUUID(), email: `sweep-${randomUUID()}@example.com`, displayName: 'Sweep' },
    });
    const old = new Date(now.getTime() - 10 * 86_400_000);
    const session = (expiresAt: Date) => ({
      id: randomUUID(),
      userId: user.id,
      tokenHash: new Uint8Array(Buffer.from(randomUUID())),
      createdAt: new Date(expiresAt.getTime() - 86_400_000),
      lastSeenAt: new Date(expiresAt.getTime() - 86_400_000),
      expiresAt,
    });
    await db.session.createMany({
      data: [session(old), session(new Date(now.getTime() + 86_400_000))],
    });
    await db.userToken.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        tokenHash: new Uint8Array(Buffer.from(randomUUID())),
        createdAt: new Date(old.getTime() - 3_600_000),
        expiresAt: old,
      },
    });
    const result = await sweep(db, new JobRunsService(db, new MemoryTransport(), JOBS), null, now);
    expect(result.sessions).toBeGreaterThanOrEqual(1);
    expect(result.userTokens).toBeGreaterThanOrEqual(1);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(1);
    expect(await db.userToken.count({ where: { userId: user.id } })).toBe(0);
  }, 30_000);
});
