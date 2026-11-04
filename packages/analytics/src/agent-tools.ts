import type { SaveExperimentRequest } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import type { ExperimentsService } from './experimentation/experiments.service.js';
import type { GameFeedbackService } from './feedback/feedback.service.js';
import type { AnomaliesService } from './query/anomalies.service.js';
import type { SdkService } from './ingest/sdk.service.js';
import type { AnalyticsQueryService } from './query/query.service.js';
import { UpdateTimingService } from './query/update-timing.js';

/**
 * The analytics side of the shared agent/MCP tool set (`McpAnalytics` in @luaflow/mcp). Every
 * call goes through the same services and policy checks a person's request does.
 */
export function analyticsAgentTools(services: {
  query: AnalyticsQueryService;
  anomalies: AnomaliesService;
  experiments: ExperimentsService;
  /** SDK setup state, so an agent can check an install without seeing any key. */
  sdk?: SdkService;
  /** In-game player feedback, counted into themes. */
  feedback?: GameFeedbackService;
}) {
  const { query, anomalies, experiments, sdk, feedback } = services;
  const timing = new UpdateTimingService(query);
  return {
    updateTiming: (ctx: MembershipContext, projectId: string) => timing.timing(ctx, projectId),
    ...(feedback
      ? {
          feedbackThemes: (ctx: MembershipContext, projectId: string, days: number) =>
            feedback.themes(ctx, projectId, days),
        }
      : {}),
    ...(sdk
      ? {
          sdkStatus: async (ctx: MembershipContext, projectId: string) => {
            const { keys, rejections, ...status } = await sdk.status(ctx, projectId);
            const active = keys.filter((key) => key.revokedAt === null);
            return {
              ...status,
              // Counts only: key labels and prefixes stay on the website.
              activeKeys: {
                test: active.filter((key) => key.environment === 'TEST').length,
                live: active.filter((key) => key.environment === 'LIVE').length,
              },
              rejections: rejections.map(({ reason, count, lastAt }) => ({
                reason,
                count,
                lastAt,
              })),
            };
          },
        }
      : {}),
    query: query.query.bind(query),
    funnel: query.funnel.bind(query),
    firstMinutes: query.firstMinutes.bind(query),
    retention: query.retention.bind(query),
    anomalies: (ctx: MembershipContext, projectId: string) => anomalies.list(ctx, projectId),
    experiments: (ctx: MembershipContext, projectId: string) =>
      experiments.list(ctx, projectId, { status: 'ALL' }),
    experimentResults: experiments.results.bind(experiments),
    planExperiment: experiments.plan.bind(experiments),
    /** Always a DRAFT that waits for a person to accept it; the proposer is kept on the row. */
    draftExperiment: (
      ctx: MembershipContext,
      projectId: string,
      input: SaveExperimentRequest,
      origin: { source: string; tokenId?: string | null; agentRunId?: string | null },
      playbookRef?: string | null,
    ) =>
      experiments.create(
        ctx,
        projectId,
        input,
        { userAgent: `agent:${origin.source.slice(0, 60)}`, requestId: origin.agentRunId ?? null },
        { proposedBy: origin.source, playbookRef: playbookRef ?? null },
      ),
  };
}
