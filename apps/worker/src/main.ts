import {
  AgentsService,
  PolicyAuthorizer,
  createAgentModel,
  createModelRoster,
} from '@luaflow/agents';
import {
  AnalyticsMaintenance,
  AnalyticsQueryService,
  AnomaliesService,
  ExperimentsService,
  GameFeedbackService,
  SdkService,
  analyticsAgentTools,
  segmentQueryFilter,
} from '@luaflow/analytics';
import { AssistantService, createAssistantModel } from '@luaflow/assistant';
import {
  CreditsService,
  FeatureLimits,
  ReferralService,
  StaffAccess,
  studioAiMode,
} from '@luaflow/billing';
import { AuditLogService } from '@luaflow/audit-log';
import { loadConfig } from '@luaflow/config';
import { ConnectionsService, createRobloxPort } from '@luaflow/connections';
import {
  GameMemoryService,
  HealthService,
  HomeInsightsService,
  InsightsService,
  PlaybookService,
} from '@luaflow/health';
import { FixService, ReviewService, createReviewModel } from '@luaflow/review';
import { AppError } from '@luaflow/contracts';
import { assertRestrictedDatabaseRole, createPrismaClient, withTenant } from '@luaflow/db';
import {
  BullMqTransport,
  JOBS,
  JobRunner,
  JobRunsService,
  QUEUE_NAMES,
  startQueueWorkers,
} from '@luaflow/jobs';
import {
  DemoMarketSource,
  MarketAlerts,
  MarketCollector,
  MarketService,
  RobloxMarketSource,
  type MarketSource,
  TrendBriefService,
  anthropicBriefWriter,
} from '@luaflow/market';
import { buildTools } from '@luaflow/mcp';
import {
  createLogger,
  flushErrorReporting,
  initErrorReporting,
  reportError,
} from '@luaflow/observability';
import { AuditsService, ProjectsService } from '@luaflow/projects';
import { EnvelopeEncryptor, LocalDevKms, SecretKeyKms, uuidv7 } from '@luaflow/security';
import { WorkService } from '@luaflow/work';
import { Worker } from 'bullmq';
import { handlers } from './handlers.js';
import { resendLostJobs, sweep } from './sweep.js';
import { createSystemQueue } from './system-queue.js';

const SYSTEM_QUEUE = 'system';

/** The worker only runs background work; user actions are refused outright. */
const workerCannotActForUsers = {
  assertAllowed: () => Promise.reject(new AppError('forbidden', 'Not available in the worker.')),
  getMembershipContext: () =>
    Promise.reject(new AppError('forbidden', 'Not available in the worker.')),
};
const SWEEP_EVERY_MS = 15 * 60_000;
/** How often lost queue messages are re-sent; people wait on these, so it is short. */
const RESEND_EVERY_MS = 2 * 60_000;
/** How often scheduled agents are checked; a period is never started twice. */
const AGENT_TICK_MS = 5 * 60_000;
/** How often stored Roblox metrics are checked for staleness; each metric has its own refresh age. */
const INSIGHTS_TICK_MS = 60 * 60_000;
/** How often studios are checked for today's Home insights; each gets one run per UTC day. */
const HOME_INSIGHTS_TICK_MS = 60 * 60_000;
/** How often experiences are checked for anomaly scans; each runs at most once per UTC day. */
const ANOMALIES_TICK_MS = 6 * 60 * 60_000;
// Market sampling: each tick spends at most its call budget, so load on Roblox stays flat.
const MARKET_TICK_MS = 5 * 60_000;

async function main() {
  const config = loadConfig();
  const logger = createLogger({ name: 'luaflow-worker', level: config.logLevel });
  if (
    await initErrorReporting({
      dsn: config.sentry.dsn,
      service: 'worker',
      environment: config.nodeEnv,
      release: config.sentry.release,
    })
  ) {
    logger.info('error reporting: Sentry');
  }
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
  const kms =
    config.kms.secretKeys.length > 0
      ? new SecretKeyKms(config.kms.secretKeys)
      : config.kms.localDevKey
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
    staff: new StaffAccess(db, config.platformAdmins),
  });
  const meter = config.billing.metering ? credits : null;
  const referrals = new ReferralService(db, new AuditLogService(db), credits, {
    appUrl: config.appUrl,
  });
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
  const reviewModel = createReviewModel(
    { ...config.assistant, apiKey: config.assistant.apiKey ?? null },
    config.nodeEnv,
  );
  const review = new ReviewService(db, new AuditLogService(db), workerCannotActForUsers, {
    model: reviewModel,
    encryptor: kms ? new EnvelopeEncryptor(kms) : null,
    scheduler: { scheduleReview: () => Promise.resolve() },
    meter,
  });
  const fixes = new FixService(db, new AuditLogService(db), workerCannotActForUsers, {
    model: reviewModel,
    encryptor: kms ? new EnvelopeEncryptor(kms) : null,
    scheduler: { scheduleFix: () => Promise.resolve() },
    meter,
  });
  const insights = new InsightsService(db, workerCannotActForUsers, {
    roblox,
    credentials: connections,
    // The worker is the one reading Roblox; it never asks itself to.
    scheduler: {
      scheduleRefresh: () => Promise.resolve(),
      isRefreshing: () => Promise.resolve(false),
    },
  });
  // Anomaly scans run as the system for one org at a time; members only read the results.
  const anomalies = new AnomaliesService(db, workerCannotActForUsers);
  const analyticsUpkeep = new AnalyticsMaintenance(db, new AuditLogService(db));
  const market: MarketSource | null =
    config.site.marketSource === 'roblox'
      ? new RobloxMarketSource({ sessionId: uuidv7(), spacingMs: 1500, logger })
      : config.site.marketSource === 'demo'
        ? new DemoMarketSource(config.nodeEnv)
        : null;
  const marketCollector = market ? new MarketCollector(db, market) : null;
  let marketPausedUntil = 0;
  // Alerts on saved games are checked at most hourly, after a collector run has rescored games.
  const marketAlerts = market ? new MarketAlerts(db) : null;
  let marketAlertsAt = 0;
  // Nightly: theme tags for every tracked game, then the day's AI trend cards (one capped call
  // on the server's key; none without one).
  const marketBrief = market
    ? new TrendBriefService(
        db,
        new MarketService(db, market, {
          megaTop: config.site.marketMegaTop,
          megaAvg: config.site.marketMegaAvg,
        }),
        config.assistant.provider === 'anthropic' && config.assistant.apiKey
          ? anthropicBriefWriter(config.assistant.apiKey, config.site.marketBrief.model)
          : null,
        config.site.marketBrief,
      )
    : null;
  let marketBriefDay = '';
  // Today's insights on Home: cards from each studio's stored data, worded by one capped call a
  // day on the server's key and charged to the studio's credits; template words otherwise.
  const homeInsights = new HomeInsightsService(db, workerCannotActForUsers, {
    writer:
      config.assistant.provider === 'anthropic' && config.assistant.apiKey
        ? anthropicBriefWriter(config.assistant.apiKey, config.homeInsights.model)
        : null,
    dailyTokens: config.homeInsights.dailyTokens,
    maxOutputTokens: config.homeInsights.maxOutputTokens,
    hostedAi: async (tx, orgId) => {
      const access = await credits.hostedModelAccess(tx, orgId);
      return access.unrestricted || access.tiers.length > 0;
    },
    aiMode: studioAiMode,
    meter,
  });
  logger.info({ market: config.site.marketSource }, 'market source');
  // Agent runs act for a member through the same services a person uses, so those services get a
  // real policy check here rather than the worker's blanket refusal.
  const policy = new PolicyAuthorizer();
  const work = new WorkService(db, new AuditLogService(db), policy);
  const projects = new ProjectsService(db, new AuditLogService(db), policy);
  const audits = new AuditsService(db, new AuditLogService(db), policy, projects);
  // Agent tools read stored metrics for a member, so they need the real policy check too.
  const memberInsights = new InsightsService(db, policy, {
    roblox: null,
    credentials: null,
    scheduler: {
      scheduleRefresh: () => Promise.resolve(),
      isRefreshing: () => Promise.resolve(false),
    },
  });
  const gameMemory = new GameMemoryService(db, policy);
  const agentSettings = { ...config.assistant, apiKey: config.assistant.apiKey ?? null };
  const agentModel = createAgentModel(agentSettings, config.nodeEnv);
  const agents = new AgentsService(db, new AuditLogService(db), policy, {
    model: agentModel,
    roster: createModelRoster(agentSettings, config.nodeEnv, agentModel),
    modelAccessForOrg: (orgId) =>
      withTenant(db, orgId, (tx) => credits.hostedModelAccess(tx, orgId)),
    tools: buildTools(
      {
        work,
        projects,
        findings: audits,
        insights: memberInsights,
        playbook: new PlaybookService(db, policy, memberInsights),
        memory: gameMemory,
        market: new MarketService(db, market),
        analytics: analyticsAgentTools({
          query: new AnalyticsQueryService(db, policy, { segments: segmentQueryFilter() }),
          anomalies: new AnomaliesService(db, policy),
          experiments: new ExperimentsService(
            db,
            policy,
            new AuditLogService(db),
            new FeatureLimits({ overrides: config.billing.featureLimits }),
          ),
          sdk: new SdkService(db, policy, new AuditLogService(db)),
          feedback: new GameFeedbackService(db, policy, new AuditLogService(db)),
        }),
      },
      {
        appUrl: config.appUrl,
      },
    ),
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
    memory: gameMemory,
  });
  const runner = new JobRunner(
    db,
    JOBS,
    handlers({
      agents,
      anomalies,
      connections,
      assistant,
      health,
      homeInsights,
      insights,
      review,
      fixes,
    }),
    logger,
  );
  const workers = startQueueWorkers(connection, QUEUE_NAMES, runner, {
    concurrency: config.workerConcurrency,
  });
  logger.info({ concurrency: config.workerConcurrency }, 'queue concurrency capped');

  // Housekeeping runs on one schedule shared by every worker replica.
  const system = createSystemQueue(connection);
  await system.upsertJobScheduler('sweep', { every: SWEEP_EVERY_MS }, { name: 'sweep' });
  await system.upsertJobScheduler(
    'jobs-resend',
    { every: RESEND_EVERY_MS },
    { name: 'jobs-resend' },
  );
  await system.upsertJobScheduler('agents-tick', { every: AGENT_TICK_MS }, { name: 'agents-tick' });
  await system.upsertJobScheduler(
    'insights-tick',
    { every: INSIGHTS_TICK_MS },
    { name: 'insights-tick' },
  );
  await system.upsertJobScheduler(
    'home-insights-tick',
    { every: HOME_INSIGHTS_TICK_MS },
    { name: 'home-insights-tick' },
  );
  await system.upsertJobScheduler(
    'anomalies-tick',
    { every: ANOMALIES_TICK_MS },
    { name: 'anomalies-tick' },
  );
  if (marketCollector) {
    await system.upsertJobScheduler(
      'market-tick',
      { every: MARKET_TICK_MS },
      { name: 'market-tick' },
    );
  } else {
    await system.removeJobScheduler('market-tick');
  }
  const systemWorker = new Worker(
    SYSTEM_QUEUE,
    async (job) => {
      if (job.name === 'market-tick') {
        if (!marketCollector || Date.now() < marketPausedUntil) return;
        const result = await marketCollector.run();
        // Roblox asked us to slow down: skip the next few ticks instead of retrying.
        if (result.rateLimited) marketPausedUntil = Date.now() + 30 * 60_000;
        logger.info(result, 'market collector finished');
        if (marketAlerts && Date.now() - marketAlertsAt >= 60 * 60_000) {
          marketAlertsAt = Date.now();
          logger.info(await marketAlerts.run(), 'market alerts checked');
        }
        const today = new Date().toISOString().slice(0, 10);
        if (marketBrief && marketBriefDay !== today) {
          marketBriefDay = today;
          logger.info({ retagged: await marketBrief.retag() }, 'market themes tagged');
          logger.info(await marketBrief.runDaily(), 'market trend brief');
        }
        return;
      }
      if (job.name === 'anomalies-tick') {
        // One job_runs row per experience per UTC day: the idempotency key dedupes later ticks.
        const day = new Date().toISOString().slice(0, 10);
        const queued = await anomalies.detectDue((orgId, projectId) =>
          jobRuns
            .enqueue(
              orgId,
              'analytics.anomalies',
              { projectId },
              { idempotencyKey: `anomalies:${projectId}:${day}`, projectId },
            )
            .then(() => undefined),
        );
        if (queued > 0) logger.info({ queued }, 'anomaly scans queued');
        return;
      }
      if (job.name === 'home-insights-tick') {
        // One job_runs row per studio per UTC day: the idempotency key dedupes later ticks.
        const queued = await homeInsights.due((orgId, day) =>
          jobRuns
            .enqueue(orgId, 'insights.daily', { day }, { idempotencyKey: `home-insights:${day}` })
            .then(() => undefined),
        );
        if (queued > 0) logger.info({ queued }, 'home insights queued');
        return;
      }
      if (job.name === 'insights-tick') {
        const bucket = Math.floor(Date.now() / INSIGHTS_TICK_MS);
        const queued = await insights.refreshDue((orgId, projectId) =>
          jobRuns
            .enqueue(
              orgId,
              'insights.refresh',
              { projectId },
              { idempotencyKey: `insights:${projectId}:sweep:${bucket}`, projectId },
            )
            .then(() => undefined),
        );
        if (queued > 0) logger.info({ queued }, 'insights refreshes queued');
        return;
      }
      if (job.name === 'jobs-resend') {
        const resent = await resendLostJobs(db, jobRuns);
        if (resent > 0) logger.info({ resent }, 'lost jobs re-sent');
        return;
      }
      if (job.name === 'agents-tick') {
        const started = await agents.runDueSchedules();
        if (started > 0) logger.info({ started }, 'scheduled agent runs started');
        return;
      }
      const result = await sweep(
        db,
        jobRuns,
        {
          eraseExpired: async (orgId, now) =>
            (await review.eraseExpired(orgId, now)) + (await fixes.eraseExpired(orgId, now)),
        },
        new Date(),
        agents,
      );
      const creditHoldsReturned = await credits.sweepExpiredHolds();
      const referralsPaid = await referrals.payDue();
      const analytics = await analyticsUpkeep.run();
      logger.info(
        { ...result, creditHoldsReturned, referralsPaid, ...analytics },
        'maintenance sweep finished',
      );
    },
    { connection, prefix: 'lf', concurrency: 1 },
  );

  for (const worker of [...workers, systemWorker]) {
    worker.on('failed', (job, error) => {
      logger.warn({ queue: worker.name, jobId: job?.id, err: error }, 'queue job failed');
      // Report once the last retry has failed; a retry that later succeeds is not an incident.
      if (!job || job.attemptsMade >= (job.opts.attempts ?? 1)) {
        reportError(error, { queue: worker.name, jobId: job?.id, jobName: job?.name });
      }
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
    await flushErrorReporting();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch(async (error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  reportError(error, { phase: 'startup' });
  await flushErrorReporting();
  process.exit(1);
});
