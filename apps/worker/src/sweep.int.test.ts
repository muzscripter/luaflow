import { randomUUID } from 'node:crypto';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { JOBS, JobRunsService, MemoryTransport } from '@luaflow/jobs';
import { afterAll, describe, expect, it } from 'vitest';
import { resendLostJobs, sweep } from './sweep.js';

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

  it('re-sends lost jobs quickly and fails the ones nothing will finish', async () => {
    const now = new Date();
    const org = await db.organization.create({
      data: { id: randomUUID(), slug: `sweep-${randomUUID().slice(0, 8)}`, name: 'Sweep' },
    });
    const transport = new MemoryTransport();
    const jobRuns = new JobRunsService(db, transport, JOBS);
    const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
    const row = (status: 'QUEUED' | 'RUNNING', queuedAt: Date, startedAt: Date | null) =>
      withTenant(db, org.id, (tx) =>
        tx.jobRun.create({
          data: {
            id: randomUUID(),
            orgId: org.id,
            type: 'agent.run',
            idempotencyKey: randomUUID(),
            payload: { runId: randomUUID() },
            maxAttempts: 4,
            status,
            queuedAt,
            startedAt,
            attempts: startedAt ? 1 : 0,
          },
        }),
      );
    const lost = await row('QUEUED', minutesAgo(3), null);
    const fresh = await row('QUEUED', minutesAgo(1), null);
    const givenUp = await row('QUEUED', minutesAgo(25), null);
    const dead = await row('RUNNING', minutesAgo(40), minutesAgo(35));
    const working = await row('RUNNING', minutesAgo(5), minutesAgo(4));
    // A health report's job is re-sent but never failed here: HealthService owns that record.
    const report = await withTenant(db, org.id, (tx) =>
      tx.jobRun.create({
        data: {
          id: randomUUID(),
          orgId: org.id,
          type: 'health.refresh',
          idempotencyKey: randomUUID(),
          payload: { reportId: randomUUID() },
          maxAttempts: 4,
          status: 'QUEUED',
          queuedAt: minutesAgo(25),
        },
      }),
    );

    // The two-minute tick re-sends what was lost and leaves the rest alone.
    const resent = await resendLostJobs(db, jobRuns, now);
    expect(resent).toBeGreaterThanOrEqual(2);
    const sentIds = transport.sent.map((message) => message.message.jobRunId);
    expect(sentIds).toContain(lost.id);
    expect(sentIds).toContain(givenUp.id);
    expect(sentIds).not.toContain(fresh.id);

    const result = await sweep(db, jobRuns, null, now, {
      failStuckRuns: () => Promise.resolve(0),
    });
    expect(result.stuckJobs).toBeGreaterThanOrEqual(2);
    const status = async (id: string) =>
      (await withTenant(db, org.id, (tx) => tx.jobRun.findUniqueOrThrow({ where: { id } }))).status;
    expect(await status(givenUp.id)).toBe('FAILED');
    expect(await status(dead.id)).toBe('FAILED');
    expect(await status(lost.id)).toBe('QUEUED');
    expect(await status(fresh.id)).toBe('QUEUED');
    expect(await status(working.id)).toBe('RUNNING');
    expect(await status(report.id)).toBe('QUEUED');
    expect(sentIds).toContain(report.id);
  }, 30_000);
});
