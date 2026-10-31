import { AppError } from '@luaflow/contracts';
import {
  isUniqueViolation,
  withTenant,
  type DatabaseClient,
  type JobRun,
  type Prisma,
} from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import type { JobDefinitions, JobPayload } from './definitions.js';
import type { JobTransport } from './transport.js';

export interface EnqueueOptions {
  /** Same key, same type, same org: the existing run is returned instead of a new one. */
  idempotencyKey: string;
  projectId?: string | null;
  requestedById?: string | null;
}

export interface EnqueueResult {
  jobRun: JobRun;
  created: boolean;
}

/** Creates job_runs rows and hands them to the transport. */
export class JobRunsService<D extends JobDefinitions> {
  constructor(
    private readonly db: DatabaseClient,
    private readonly transport: JobTransport,
    private readonly definitions: D,
  ) {}

  async enqueue<T extends keyof D & string>(
    orgId: string,
    type: T,
    payload: JobPayload<D, T>,
    options: EnqueueOptions,
  ): Promise<EnqueueResult> {
    const definition = this.definitions[type];
    if (!definition) {
      throw new Error(`Unknown job type: ${type}`);
    }
    const parsed = definition.payload.safeParse(payload);
    if (!parsed.success) {
      throw new AppError('validation_failed', `Invalid payload for job ${type}.`);
    }
    if (options.idempotencyKey.length === 0 || options.idempotencyKey.length > 128) {
      throw new AppError('validation_failed', 'Idempotency keys are 1 to 128 characters.');
    }
    let created = true;
    let jobRun: JobRun;
    try {
      jobRun = await withTenant(this.db, orgId, (tx) =>
        tx.jobRun.create({
          data: {
            id: uuidv7(),
            orgId,
            projectId: options.projectId ?? null,
            type,
            idempotencyKey: options.idempotencyKey,
            payload: parsed.data as Prisma.InputJsonValue,
            maxAttempts: definition.maxAttempts,
            requestedById: options.requestedById ?? null,
          },
        }),
      );
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      created = false;
      jobRun = await withTenant(this.db, orgId, (tx) =>
        tx.jobRun.findUniqueOrThrow({
          where: {
            orgId_type_idempotencyKey: { orgId, type, idempotencyKey: options.idempotencyKey },
          },
        }),
      );
    }
    if (created) {
      // If this send fails the row stays QUEUED and the maintenance sweep sends it again.
      await this.transport.send(
        definition.queue,
        type,
        { orgId, jobRunId: jobRun.id },
        { jobId: jobRun.id, attempts: definition.maxAttempts },
      );
    }
    return { jobRun, created };
  }

  /** Re-sends runs still QUEUED and never started after `olderThan` (lost sends). */
  async resendStale(orgId: string, olderThan: Date): Promise<number> {
    const stale = await withTenant(this.db, orgId, (tx) =>
      tx.jobRun.findMany({
        where: { orgId, status: 'QUEUED', attempts: 0, queuedAt: { lt: olderThan } },
        take: 100,
      }),
    );
    for (const run of stale) {
      const definition = this.definitions[run.type];
      if (definition) {
        await this.transport.send(
          definition.queue,
          run.type,
          { orgId, jobRunId: run.id },
          { jobId: run.id, attempts: definition.maxAttempts },
        );
      }
    }
    return stale.length;
  }

  /**
   * Fails runs nothing will finish: queued ones that no worker claimed within `queuedFor` ms even
   * after re-sends, and running ones whose worker went away more than `runningFor` ms ago. Without
   * this a lost queue message leaves the row QUEUED or RUNNING forever and whatever waits on it
   * waits forever too. Only the given `types`: a job's own record (an agent run, a health report)
   * must be closed by its service first, or failing the transport row would strand that record.
   */
  async failStuck(
    orgId: string,
    now: Date,
    limits: { queuedFor: number; runningFor: number; types: readonly (keyof D & string)[] },
  ): Promise<number> {
    const queuedBefore = new Date(now.getTime() - limits.queuedFor);
    const runningBefore = new Date(now.getTime() - limits.runningFor);
    const result = await withTenant(this.db, orgId, (tx) =>
      tx.jobRun.updateMany({
        where: {
          orgId,
          type: { in: [...limits.types] },
          OR: [
            { status: 'QUEUED', queuedAt: { lt: queuedBefore } },
            { status: 'RUNNING', startedAt: { lt: runningBefore } },
            { status: 'RUNNING', startedAt: null, queuedAt: { lt: runningBefore } },
          ],
        },
        data: {
          status: 'FAILED',
          finishedAt: now,
          errorCode: 'stuck',
          errorMessage: 'No worker finished this job in time.',
        },
      }),
    );
    return result.count;
  }

  async get(orgId: string, jobRunId: string): Promise<JobRun | null> {
    return withTenant(this.db, orgId, (tx) =>
      tx.jobRun.findFirst({ where: { orgId, id: jobRunId } }),
    );
  }
}
