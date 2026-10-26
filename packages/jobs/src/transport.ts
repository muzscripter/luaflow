import type { JobMessage, QueueName } from './definitions.js';

export interface SendOptions {
  /** The job_runs id, so a duplicate send of the same run is ignored by the queue. */
  jobId: string;
  attempts: number;
}

/** Delivers work to processors. Postgres stays the record of what exists and its state. */
export interface JobTransport {
  send(queue: QueueName, type: string, message: JobMessage, options: SendOptions): Promise<void>;
  close(): Promise<void>;
}

/** Test transport: keeps messages in memory so tests can deliver them by hand. */
export class MemoryTransport implements JobTransport {
  readonly sent: { queue: QueueName; type: string; message: JobMessage; options: SendOptions }[] =
    [];

  send(queue: QueueName, type: string, message: JobMessage, options: SendOptions) {
    if (!this.sent.some((entry) => entry.options.jobId === options.jobId)) {
      this.sent.push({ queue, type, message, options });
    }
    return Promise.resolve();
  }

  close() {
    return Promise.resolve();
  }
}
