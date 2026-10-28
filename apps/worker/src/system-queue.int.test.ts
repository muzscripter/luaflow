import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSystemQueue } from './system-queue.js';

describe.skipIf(!process.env.REDIS_URL)('system queue retention', () => {
  it('applies bounded history to scheduled deliveries, including failures', async () => {
    const queue = createSystemQueue({ url: process.env.REDIS_URL! }, `audit-${randomUUID()}`);
    try {
      const delivery = await queue.upsertJobScheduler(
        'sweep',
        { every: 60_000 },
        { name: 'sweep' },
      );
      const stored = await queue.getJob(delivery.id!);
      expect(stored?.opts.removeOnComplete).toEqual({ age: 86400, count: 1000 });
      expect(stored?.opts.removeOnFail).toEqual({ age: 604800, count: 1000 });
    } finally {
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });
});
