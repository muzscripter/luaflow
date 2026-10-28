import { Queue, type ConnectionOptions } from 'bullmq';

/** Periodic ticks must not retain every completed/failed delivery in Redis forever. */
export function createSystemQueue(connection: ConnectionOptions, prefix = 'lf'): Queue {
  return new Queue('system', {
    connection,
    prefix,
    defaultJobOptions: {
      removeOnComplete: { age: 24 * 3600, count: 1000 },
      removeOnFail: { age: 7 * 24 * 3600, count: 1000 },
    },
  });
}
