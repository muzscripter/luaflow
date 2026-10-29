import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import type { JobDefinitions, JobMessage, QueueName } from './definitions.js';
import type { JobRunner } from './job-runner.js';
import type { JobTransport, SendOptions } from './transport.js';

const BACKOFF = { type: 'exponential', delay: 5_000 } as const;

/** BullMQ on Redis. Queues are created lazily per name. */
export class BullMqTransport implements JobTransport {
  private readonly queues = new Map<QueueName, Queue>();

  constructor(
    private readonly connection: ConnectionOptions,
    private readonly prefix = 'lf',
  ) {}

  async send(queue: QueueName, type: string, message: JobMessage, options: SendOptions) {
    await this.queue(queue).add(type, message, {
      jobId: options.jobId,
      attempts: options.attempts,
      backoff: BACKOFF,
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    });
  }

  queue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, { connection: this.connection, prefix: this.prefix });
      this.queues.set(name, queue);
    }
    return queue;
  }

  async close() {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
    this.queues.clear();
  }
}

export interface WorkerOptions {
  /** Jobs each queue may run at once. Default 2; keep ≤ 4 on small instances. */
  concurrency?: number;
  prefix?: string;
}

/** Starts one BullMQ worker per queue, each delivering messages to the runner. */
export function startQueueWorkers<D extends JobDefinitions>(
  connection: ConnectionOptions,
  queues: readonly QueueName[],
  runner: JobRunner<D>,
  options: WorkerOptions = {},
): Worker[] {
  const concurrency = options.concurrency ?? 2;
  return queues.map(
    (name) =>
      new Worker<JobMessage>(
        name,
        // A RetryableJobError propagates so BullMQ applies backoff and tries again.
        async (job) => {
          await runner.run(job.data);
        },
        {
          connection,
          prefix: options.prefix ?? 'lf',
          concurrency,
        },
      ),
  );
}
