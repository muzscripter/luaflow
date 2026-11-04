import { randomUUID } from 'node:crypto';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { BullMqTransport, startQueueWorkers } from './bullmq.js';
import { defineJobs } from './definitions.js';
import { JobRunner, PermanentJobError, RetryableJobError } from './job-runner.js';
import { JobRunsService } from './job-runs.service.js';
import { MemoryTransport } from './transport.js';

// Errors the runner hands to error reporting (Sentry in production; off without SENTRY_DSN).
const reported = vi.hoisted(() => [] as { error: unknown; context: unknown }[]);
vi.mock('@luaflow/observability', () => ({
  reportError: (error: unknown, context: unknown) => reported.push({ error, context }),
}));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
afterAll(async () => {
  await db.$disconnect();
});

const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };

const jobs = defineJobs({
  'test.echo': {
    queue: 'maintenance',
    maxAttempts: 3,
    payload: z.object({ value: z.string(), fail: z.enum(['none', 'once', 'always', 'permanent']) }),
  },
});

const calls: string[] = [];
let failures = new Map<string, number>();
const runnerFor = () =>
  new JobRunner(
    db,
    jobs,
    {
      'test.echo': ({ payload, jobRun }) => {
        calls.push(payload.value);
        const seen = failures.get(jobRun.id) ?? 0;
        failures.set(jobRun.id, seen + 1);
        if (payload.fail === 'permanent') {
          throw new PermanentJobError('bad_input', 'This input cannot be processed.');
        }
        if (payload.fail === 'always' || (payload.fail === 'once' && seen === 0)) {
          throw new Error('connection reset by peer at 10.0.0.5:5432');
        }
        return Promise.resolve();
      },
    },
    silent,
  );

async function org() {
  return db.organization.create({
    data: { id: randomUUID(), slug: `jobs-${randomUUID().slice(0, 8)}`, name: 'Jobs' },
  });
}

describe('job runs', () => {
  it('records a run, delivers it once, and dedupes by idempotency key', async () => {
    const transport = new MemoryTransport();
    const service = new JobRunsService(db, transport, jobs);
    const { id: orgId } = await org();
    const first = await service.enqueue(
      orgId,
      'test.echo',
      { value: 'a', fail: 'none' },
      { idempotencyKey: 'k1' },
    );
    const again = await service.enqueue(
      orgId,
      'test.echo',
      { value: 'a', fail: 'none' },
      { idempotencyKey: 'k1' },
    );
    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.jobRun.id).toBe(first.jobRun.id);
    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0]?.message).toEqual({ orgId, jobRunId: first.jobRun.id });

    const runner = runnerFor();
    expect(await runner.run({ orgId, jobRunId: first.jobRun.id })).toBe('succeeded');
    // A duplicate delivery is skipped.
    expect(await runner.run({ orgId, jobRunId: first.jobRun.id })).toBe('skipped');
    const run = await service.get(orgId, first.jobRun.id);
    expect(run).toMatchObject({ status: 'SUCCEEDED', attempts: 1, errorCode: null });
  });

  it('retries, then fails after the last attempt without storing internal error text', async () => {
    const service = new JobRunsService(db, new MemoryTransport(), jobs);
    const { id: orgId } = await org();
    const runner = runnerFor();
    const once = await service.enqueue(
      orgId,
      'test.echo',
      { value: 'b', fail: 'once' },
      { idempotencyKey: 'once' },
    );
    await expect(runner.run({ orgId, jobRunId: once.jobRun.id })).rejects.toBeInstanceOf(
      RetryableJobError,
    );
    expect((await service.get(orgId, once.jobRun.id))?.status).toBe('QUEUED');
    expect(await runner.run({ orgId, jobRunId: once.jobRun.id })).toBe('succeeded');

    const always = await service.enqueue(
      orgId,
      'test.echo',
      { value: 'c', fail: 'always' },
      { idempotencyKey: 'always' },
    );
    const message = { orgId, jobRunId: always.jobRun.id };
    await expect(runner.run(message)).rejects.toBeInstanceOf(RetryableJobError);
    await expect(runner.run(message)).rejects.toBeInstanceOf(RetryableJobError);
    expect(await runner.run(message)).toBe('failed');
    const failed = await service.get(orgId, always.jobRun.id);
    expect(failed).toMatchObject({ status: 'FAILED', attempts: 3, errorCode: 'job_error' });
    expect(failed?.errorMessage).not.toContain('10.0.0.5');
    // Reported once, when the last attempt fails; earlier attempts and the success are not.
    const forRun = reported.filter(
      (entry) => (entry.context as { jobRunId?: string }).jobRunId === always.jobRun.id,
    );
    expect(forRun).toHaveLength(1);
    expect(forRun[0]?.context).toMatchObject({ jobType: 'test.echo', attempt: 3 });
    expect(
      reported.some(
        (entry) => (entry.context as { jobRunId?: string }).jobRunId === once.jobRun.id,
      ),
    ).toBe(false);
  });

  it('fails permanently without retrying', async () => {
    const service = new JobRunsService(db, new MemoryTransport(), jobs);
    const { id: orgId } = await org();
    const run = await service.enqueue(
      orgId,
      'test.echo',
      { value: 'd', fail: 'permanent' },
      { idempotencyKey: 'perm' },
    );
    expect(await runnerFor().run({ orgId, jobRunId: run.jobRun.id })).toBe('failed');
    expect(await service.get(orgId, run.jobRun.id)).toMatchObject({
      status: 'FAILED',
      attempts: 1,
      errorCode: 'bad_input',
      errorMessage: 'This input cannot be processed.',
    });
    // An expected, permanent outcome is not an incident.
    expect(
      reported.some((entry) => (entry.context as { jobRunId?: string }).jobRunId === run.jobRun.id),
    ).toBe(false);
  });

  it('rejects invalid payloads and keeps tenants apart', async () => {
    const service = new JobRunsService(db, new MemoryTransport(), jobs);
    const a = await org();
    const b = await org();
    await expect(
      service.enqueue(a.id, 'test.echo', { value: 1 } as never, { idempotencyKey: 'x' }),
    ).rejects.toBeInstanceOf(AppError);
    const run = await service.enqueue(
      a.id,
      'test.echo',
      { value: 'e', fail: 'none' },
      { idempotencyKey: 'iso' },
    );
    expect(await service.get(b.id, run.jobRun.id)).toBeNull();
    // A message naming the wrong org finds nothing and does no work.
    const before = calls.length;
    expect(await runnerFor().run({ orgId: b.id, jobRunId: run.jobRun.id })).toBe('skipped');
    expect(calls.length).toBe(before);
  });

  it('resends runs whose first send was lost', async () => {
    const transport = new MemoryTransport();
    const service = new JobRunsService(db, transport, jobs);
    const { id: orgId } = await org();
    const run = await service.enqueue(
      orgId,
      'test.echo',
      { value: 'f', fail: 'none' },
      { idempotencyKey: 'lost' },
    );
    transport.sent.length = 0; // pretend Redis never got it
    expect(await service.resendStale(orgId, new Date(Date.now() + 60_000))).toBe(1);
    expect(transport.sent[0]?.options.jobId).toBe(run.jobRun.id);
  });
});

const redisUrl = process.env.REDIS_URL;
describe.skipIf(!redisUrl)('BullMQ transport', () => {
  it('delivers through Redis and retries with backoff', async () => {
    failures = new Map();
    const connection = { url: redisUrl, maxRetriesPerRequest: null };
    const prefix = `lf-test-${randomUUID().slice(0, 8)}`;
    const transport = new BullMqTransport(connection, prefix);
    const service = new JobRunsService(db, transport, jobs);
    const workers = startQueueWorkers(connection, ['maintenance'], runnerFor(), { prefix });
    try {
      const { id: orgId } = await org();
      const run = await service.enqueue(
        orgId,
        'test.echo',
        { value: 'redis', fail: 'once' },
        { idempotencyKey: 'redis' },
      );
      const deadline = Date.now() + 20_000;
      let status = run.jobRun.status as string;
      while (Date.now() < deadline && status !== 'SUCCEEDED') {
        await new Promise((resolve) => setTimeout(resolve, 200));
        status = (await service.get(orgId, run.jobRun.id))?.status ?? 'missing';
      }
      expect(status).toBe('SUCCEEDED');
      expect((await service.get(orgId, run.jobRun.id))?.attempts).toBe(2);
    } finally {
      await Promise.all(workers.map((worker) => worker.close()));
      await transport.close();
    }
  }, 30_000);
});
