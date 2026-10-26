import { AssistantService, createAssistantModel } from '@luaflow/assistant';
import { AuditLogService } from '@luaflow/audit-log';
import { loadConfig } from '@luaflow/config';
import { ConnectionsService, createRobloxPort } from '@luaflow/connections';
import { HealthService } from '@luaflow/health';
import { ReviewService, createReviewModel } from '@luaflow/review';
import { AppError } from '@luaflow/contracts';
import { assertRestrictedDatabaseRole, createPrismaClient } from '@luaflow/db';
import {
  BullMqTransport,
  JOBS,
  JobRunner,
  JobRunsService,
  QUEUE_NAMES,
  startQueueWorkers,
} from '@luaflow/jobs';
import { createLogger } from '@luaflow/observability';
import { EnvelopeEncryptor, LocalDevKms } from '@luaflow/security';
import { Queue, Worker } from 'bullmq';
import { handlers } from './handlers.js';
import { sweep } from './sweep.js';

const SYSTEM_QUEUE = 'system';

/** The worker only runs background work; user actions are refused outright. */
const workerCannotActForUsers = {
  assertAllowed: () => Promise.reject(new AppError('forbidden', 'Not available in the worker.')),
  getMembershipContext: () =>
    Promise.reject(new AppError('forbidden', 'Not available in the worker.')),
};
const SWEEP_EVERY_MS = 15 * 60_000;

async function main() {
  const config = loadConfig();
  const logger = createLogger({ name: 'luaflow-worker', level: config.logLevel });
  if (!config.redisUrl) {
    throw new Error('REDIS_URL is required to run the worker.');
  }
  const db = createPrismaClient({ databaseUrl: config.databaseUrl });
  if (config.isProduction) {
    await assertRestrictedDatabaseRole(db);
  }
  // BullMQ workers block on Redis, so they must not give up on slow commands.
  const connection = { url: config.redisUrl, maxRetriesPerRequest: null };
  const transport = new BullMqTransport(connection);
  const jobRuns = new JobRunsService(db, transport, JOBS);
  const kms = config.kms.localDevKey
    ? new LocalDevKms(config.kms.localDevKey, config.nodeEnv)
    : null;
  const roblox = createRobloxPort(config.roblox, config.nodeEnv);
  const connections = new ConnectionsService(db, new AuditLogService(db), workerCannotActForUsers, {
    roblox,
    encryptor: kms ? new EnvelopeEncryptor(kms) : null,
    // Discovery runs here; the worker never schedules more of it.
    scheduler: { scheduleDiscovery: () => Promise.resolve() },
  });
  const assistantModel = createAssistantModel(
    { ...config.assistant, apiKey: config.assistant.apiKey ?? null },
    config.nodeEnv,
  );
  const assistant = new AssistantService(db, new AuditLogService(db), workerCannotActForUsers, {
    model: assistantModel,
    scheduler: { scheduleRun: () => Promise.resolve() },
  });
  logger.info({ assistant: assistantModel?.provider ?? 'off' }, 'assistant provider');
  const health = new HealthService(db, workerCannotActForUsers, {
    roblox,
    credentials: connections,
    scheduler: { scheduleRefresh: () => Promise.resolve() },
  });
  const review = new ReviewService(db, new AuditLogService(db), workerCannotActForUsers, {
    model: createReviewModel(
      { ...config.assistant, apiKey: config.assistant.apiKey ?? null },
      config.nodeEnv,
    ),
    encryptor: kms ? new EnvelopeEncryptor(kms) : null,
    scheduler: { scheduleReview: () => Promise.resolve() },
  });
  const runner = new JobRunner(
    db,
    JOBS,
    handlers({ connections, assistant, health, review }),
    logger,
  );
  const workers = startQueueWorkers(connection, QUEUE_NAMES, runner);

  // Housekeeping runs on one schedule shared by every worker replica.
  const system = new Queue(SYSTEM_QUEUE, { connection, prefix: 'lf' });
  await system.upsertJobScheduler('sweep', { every: SWEEP_EVERY_MS }, { name: 'sweep' });
  const systemWorker = new Worker(
    SYSTEM_QUEUE,
    async () => {
      const result = await sweep(db, jobRuns, review);
      logger.info(result, 'maintenance sweep finished');
    },
    { connection, prefix: 'lf', concurrency: 1 },
  );

  for (const worker of [...workers, systemWorker]) {
    worker.on('failed', (job, error) => {
      logger.warn({ queue: worker.name, jobId: job?.id, err: error }, 'queue job failed');
    });
  }
  logger.info({ queues: [...QUEUE_NAMES, SYSTEM_QUEUE] }, 'worker started');

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'worker shutting down');
    // Let in-flight jobs finish; unfinished ones are delivered again later.
    await Promise.all([...workers, systemWorker].map((worker) => worker.close()));
    await system.close();
    await transport.close();
    await db.$disconnect();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
