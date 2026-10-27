import type { SaveExperimentRequest } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import type { ExperimentsService } from './experimentation/experiments.service.js';
import type { AnomaliesService } from './query/anomalies.service.js';
import type { AnalyticsQueryService } from './query/query.service.js';

/**
 * The analytics side of the shared agent/MCP tool set (`McpAnalytics` in @luaflow/mcp). Every
 * call goes through the same services and policy checks a person's request does.
 */
export function analyticsAgentTools(services: {
  query: AnalyticsQueryService;
  anomalies: AnomaliesService;
  experiments: ExperimentsService;
}) {
  const { query, anomalies, experiments } = services;
  return {
    query: query.query.bind(query),
    funnel: query.funnel.bind(query),
    retention: query.retention.bind(query),
    anomalies: (ctx: MembershipContext, projectId: string) => anomalies.list(ctx, projectId),
    experiments: (ctx: MembershipContext, projectId: string) =>
      experiments.list(ctx, projectId, { status: 'ALL' }),
    experimentResults: experiments.results.bind(experiments),
    /** Always a DRAFT; the proposer is noted so people know where it came from. */
    draftExperiment: (
      ctx: MembershipContext,
      projectId: string,
      input: SaveExperimentRequest,
      origin: { source: string; tokenId?: string | null; agentRunId?: string | null },
    ) => {
      const note = `Proposed by ${origin.source.slice(0, 60)}.`;
      const description = input.description ? `${input.description}\n\n${note}` : note;
      return experiments.create(
        ctx,
        projectId,
        { ...input, description: description.slice(0, 1000) },
        { userAgent: `agent:${origin.source.slice(0, 60)}`, requestId: origin.agentRunId ?? null },
      );
    },
  };
}
