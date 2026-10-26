import type { z } from 'zod';

export const QUEUE_NAMES = ['connections', 'assistant', 'maintenance'] as const;
export type QueueName = (typeof QUEUE_NAMES)[number];

/** One kind of background work: where it runs, how often it may be tried, what it carries. */
export interface JobDefinition<Payload extends z.ZodType = z.ZodType> {
  queue: QueueName;
  maxAttempts: number;
  /** Validated on enqueue and again before the handler runs. Never put secrets here. */
  payload: Payload;
}

export type JobDefinitions = Record<string, JobDefinition>;

export type JobPayload<
  D extends JobDefinitions,
  T extends keyof D,
> = D[T]['payload'] extends z.ZodType ? z.output<D[T]['payload']> : never;

/** What travels through Redis. Everything else is read from the job_runs row. */
export interface JobMessage {
  orgId: string;
  jobRunId: string;
}

export function defineJobs<const D extends JobDefinitions>(definitions: D): D {
  for (const [type, definition] of Object.entries(definitions)) {
    if (!/^[a-z]+(\.[a-z-]+)+$/.test(type) || type.length > 64) {
      throw new Error(`Invalid job type name: ${type}`);
    }
    if (!Number.isInteger(definition.maxAttempts) || definition.maxAttempts < 1) {
      throw new Error(`Job ${type} needs maxAttempts of at least 1`);
    }
  }
  return definitions;
}
