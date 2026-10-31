import { AppError } from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type JobRun } from '@luaflow/db';
import { reportError } from '@luaflow/observability';
import type { JobDefinitions, JobMessage, JobPayload } from './definitions.js';

/** Throw from a handler when trying again cannot help (bad input, revoked access). */
export class PermanentJobError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'PermanentJobError';
  }
}

/** Thrown back to the transport so it schedules another attempt. */
export class RetryableJobError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RetryableJobError';
  }
}

export interface JobContext<Payload> {
  orgId: string;
  jobRun: JobRun;
  payload: Payload;
  attempt: number;
}

export type JobHandlers<D extends JobDefinitions> = {
  [T in keyof D]: (context: JobContext<JobPayload<D, T>>) => Promise<void>;
};

export interface JobRunnerLogger {
  info(object: object, message: string): void;
  warn(object: object, message: string): void;
  error(object: object, message: string): void;
}

export type JobOutcome = 'succeeded' | 'failed' | 'retrying' | 'skipped';

const UNEXPECTED = 'The job failed unexpectedly. It has been logged.';

/**
 * Runs one delivery of a job: claims the job_runs row, runs the handler, records the result.
 * Safe to call more than once for the same message; finished runs are skipped.
 */
export class JobRunner<D extends JobDefinitions> {
  constructor(
    private readonly db: DatabaseClient,
    private readonly definitions: D,
    private readonly handlers: JobHandlers<D>,
    private readonly logger: JobRunnerLogger,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async run(message: JobMessage): Promise<JobOutcome> {
    const { orgId, jobRunId } = message;
    const claimed = await withTenant(this.db, orgId, async (tx) => {
      const run = await tx.jobRun.findFirst({ where: { orgId, id: jobRunId } });
      if (!run || (run.status !== 'QUEUED' && run.status !== 'RUNNING')) {
        return { run, ok: false };
      }
      if (run.attempts >= run.maxAttempts) {
        await tx.jobRun.update({
          where: { id: run.id },
          data: {
            status: 'FAILED',
            finishedAt: this.clock(),
            errorCode: run.errorCode ?? 'attempts_exhausted',
          },
        });
        return { run, ok: false };
      }
      // Compare-and-set on attempts so two deliveries cannot both claim the same attempt.
      const updated = await tx.jobRun.updateMany({
        where: { id: run.id, attempts: run.attempts, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'RUNNING', attempts: { increment: 1 }, startedAt: this.clock() },
      });
      return { run: { ...run, attempts: run.attempts + 1 }, ok: updated.count === 1 };
    });
    if (!claimed.ok || !claimed.run) {
      this.logger.info({ jobRunId, orgId }, 'job delivery skipped');
      return 'skipped';
    }
    const run = claimed.run;
    const type = run.type as keyof D & string;
    const definition = this.definitions[type];
    const handler = this.handlers[type];
    if (!definition || !handler) {
      await this.finish(run, 'FAILED', 'unknown_job_type', `No handler for ${run.type}.`);
      return 'failed';
    }
    const payload = definition.payload.safeParse(run.payload);
    if (!payload.success) {
      await this.finish(run, 'FAILED', 'invalid_payload', 'The job payload is invalid.');
      return 'failed';
    }

    try {
      await handler({
        orgId,
        jobRun: run,
        payload: payload.data as JobPayload<D, typeof type>,
        attempt: run.attempts,
      });
      await this.finish(run, 'SUCCEEDED', null, null);
      this.logger.info({ jobRunId, type: run.type, attempt: run.attempts }, 'job succeeded');
      return 'succeeded';
    } catch (error) {
      const permanent = error instanceof PermanentJobError;
      const lastAttempt = run.attempts >= run.maxAttempts;
      // Only messages written for users are stored; anything else could carry internals.
      const code = permanent ? error.code : error instanceof AppError ? error.code : 'job_error';
      const text = permanent || error instanceof AppError ? error.message : UNEXPECTED;
      this.logger.error(
        { err: error, jobRunId, type: run.type, attempt: run.attempts },
        'job attempt failed',
      );
      if (permanent || lastAttempt) {
        await this.finish(run, 'FAILED', code, text);
        // The job is done failing: report it once, here, because the transport sees this
        // delivery as completed. Expected outcomes (permanent errors, AppErrors) are not incidents.
        if (!permanent && !(error instanceof AppError)) {
          reportError(error, { jobRunId, jobType: run.type, attempt: run.attempts });
        }
        return 'failed';
      }
      await withTenant(this.db, orgId, (tx) =>
        tx.jobRun.updateMany({
          where: { id: run.id, status: 'RUNNING' },
          data: { status: 'QUEUED', errorCode: code, errorMessage: text.slice(0, 1000) },
        }),
      );
      throw new RetryableJobError(text, { cause: error });
    }
  }

  private async finish(
    run: JobRun,
    status: 'SUCCEEDED' | 'FAILED',
    code: string | null,
    message: string | null,
  ) {
    await withTenant(this.db, run.orgId, (tx) =>
      tx.jobRun.updateMany({
        where: { id: run.id, status: 'RUNNING' },
        data: {
          status,
          finishedAt: this.clock(),
          errorCode: code,
          errorMessage: message?.slice(0, 1000) ?? null,
        },
      }),
    );
  }
}
