import { AgentsService, PolicyAuthorizer, createAgentModel } from '@luaflow/agents';
import { AssistantService, createAssistantModel } from '@luaflow/assistant';
import { CreditsService } from '@luaflow/billing';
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
import { buildTools } from '@luaflow/mcp';
import { createLogger } from '@luaflow/observability';
import { AuditsService, ProjectsService } from '@luaflow/projects';
import { EnvelopeEncryptor, LocalDevKms } from '@luaflow/security';
import { WorkService } from '@luaflow/work';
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
/** How often scheduled agents are checked; a period is never started twice. */
const AGENT_TICK_MS = 5 * 60_000;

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
  // The worker settles the credit holds the API took when each job was requested.
  const credits = new CreditsService(db, {
    markup: config.billing.creditMarkup,
    maxConcurrentJobs: config.billing.maxConcurrentJobs,
  });
  const meter = config.billing.metering ? credits : null;
  const assistant = new AssistantService(db, new AuditLogService(db), workerCannotActForUsers, {
    model: assistantModel,
    meter,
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
    meter,
  });
  // Agent runs act for a member through the same services a person uses, so those services get a
  // real policy check here rather than the worker's blanket refusal.
  const policy = new PolicyAuthorizer();
  const work = new WorkService(db, new AuditLogService(db), policy);
  const projects = new ProjectsService(db, new AuditLogService(db), policy);
  const audits = new AuditsService(db, new AuditLogService(db), policy, projects);
  const agents = new AgentsService(db, new AuditLogService(db), policy, {
    model: createAgentModel(
      { ...config.assistant, apiKey: config.assistant.apiKey ?? null },
      config.nodeEnv,
    ),
    tools: buildTools({ work, projects, findings: audits }, { appUrl: config.appUrl }),
    scheduler: {
      scheduleRun: async (orgId, runId, actorId, projectId) => {
        await jobRuns.enqueue(
          orgId,
          'agent.run',
          { runId },
          { idempotencyKey: runId, projectId, requestedById: actorId },
        );
      },
    },
    drafts: work,
    meter,
  });
  const runner = new JobRunner(
    db,
    JOBS,
    handlers({ agents, connections, assistant, health, review }),
    logger,
  );
  const workers = startQueueWorkers(connection, QUEUE_NAMES, runner);

  // Housekeeping runs on one schedule shared by every worker replica.
  const system = new Queue(SYSTEM_QUEUE, { connection, prefix: 'lf' });
  await system.upsertJobScheduler('sweep', { every: SWEEP_EVERY_MS }, { name: 'sweep' });
  await system.upsertJobScheduler('agents-tick', { every: AGENT_TICK_MS }, { name: 'agents-tick' });
  const systemWorker = new Worker(
    SYSTEM_QUEUE,
    async (job) => {
      if (job.name === 'agents-tick') {
        const started = await agents.runDueSchedules();
        if (started > 0) logger.info({ started }, 'scheduled agent runs started');
        return;
      }
      const result = await sweep(db, jobRuns, review);
      const creditHoldsReturned = await credits.sweepExpiredHolds();
      logger.info({ ...result, creditHoldsReturned }, 'maintenance sweep finished');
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
