import type { AgentsService } from '@luaflow/agents';
import type { AnomaliesService } from '@luaflow/analytics';
import { ModelUnavailableError, type AssistantService } from '@luaflow/assistant';
import type { ConnectionsService } from '@luaflow/connections';
import { AppError } from '@luaflow/contracts';
import {
  HealthUnavailableError,
  type HealthService,
  type HomeInsightsService,
  type InsightsService,
} from '@luaflow/health';
import type { FixService, ReviewService } from '@luaflow/review';
import { PermanentJobError, RetryableJobError, type JobHandlers, type Jobs } from '@luaflow/jobs';

export interface HandlerDependencies {
  agents: AgentsService;
  anomalies: AnomaliesService;
  connections: ConnectionsService;
  assistant: AssistantService;
  health: HealthService;
  homeInsights: HomeInsightsService;
  insights: InsightsService;
  review: ReviewService;
  fixes: FixService;
}

/** Errors that another attempt cannot fix. Everything else is retried with backoff. */
function permanent(error: unknown): never {
  if (
    error instanceof AppError &&
    [
      'not_found',
      'conflict',
      'validation_failed',
      'forbidden',
      'mfa_required',
      'provider_unavailable',
    ].includes(error.code)
  ) {
    throw new PermanentJobError(error.code, error.message);
  }
  throw error;
}

/** Maps every job type in the catalog to its processor. */
export function handlers(deps: HandlerDependencies): JobHandlers<Jobs> {
  return {
    'connections.discover': async ({ orgId, payload }) => {
      await deps.connections.discover(orgId, payload.connectionId).catch(permanent);
    },
    'assistant.run': async ({ orgId, payload, attempt, jobRun }) => {
      try {
        await deps.assistant.executeRun(orgId, payload.runId, {
          lastAttempt: attempt >= jobRun.maxAttempts,
        });
      } catch (error) {
        if (error instanceof ModelUnavailableError) {
          throw new RetryableJobError(error.message, { cause: error });
        }
        throw error;
      }
    },
    'agent.run': async ({ orgId, payload, attempt, jobRun }) => {
      try {
        await deps.agents.executeRun(orgId, payload.runId, {
          lastAttempt: attempt >= jobRun.maxAttempts,
        });
      } catch (error) {
        if (error instanceof ModelUnavailableError) {
          throw new RetryableJobError(error.message, { cause: error });
        }
        throw error;
      }
    },
    'health.refresh': async ({ orgId, payload, attempt, jobRun }) => {
      try {
        await deps.health.execute(orgId, payload.reportId, {
          lastAttempt: attempt >= jobRun.maxAttempts,
        });
      } catch (error) {
        if (error instanceof HealthUnavailableError) {
          throw new RetryableJobError(error.message, { cause: error });
        }
        throw error;
      }
    },
    'insights.refresh': async ({ orgId, payload, attempt, jobRun }) => {
      try {
        await deps.insights.refresh(orgId, payload.projectId, {
          lastAttempt: attempt >= jobRun.maxAttempts,
        });
      } catch (error) {
        if (error instanceof HealthUnavailableError) {
          throw new RetryableJobError(error.message, { cause: error });
        }
        throw error;
      }
    },
    'analytics.anomalies': async ({ orgId, payload }) => {
      await deps.anomalies.detect(orgId, payload.projectId).catch(permanent);
    },
    'insights.daily': async ({ orgId, payload }) => {
      await deps.homeInsights.runDaily(orgId, payload.day).catch(permanent);
    },
    'review.run': async ({ orgId, payload, attempt, jobRun }) => {
      try {
        await deps.review.execute(orgId, payload.reviewId, {
          lastAttempt: attempt >= jobRun.maxAttempts,
        });
      } catch (error) {
        if (error instanceof ModelUnavailableError) {
          throw new RetryableJobError(error.message, { cause: error });
        }
        throw error;
      }
    },
    'fix.run': async ({ orgId, payload, attempt, jobRun }) => {
      try {
        await deps.fixes.execute(orgId, payload.fixId, {
          lastAttempt: attempt >= jobRun.maxAttempts,
        });
      } catch (error) {
        if (error instanceof ModelUnavailableError) {
          throw new RetryableJobError(error.message, { cause: error });
        }
        throw error;
      }
    },
  };
}
