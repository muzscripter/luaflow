'use client';

import type { AgentDto, HomePinDto, InsightMetricId, ProjectDto } from '@luaflow/contracts';
import { Bot, X } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Sparkline } from '@/components/ui/sparkline';
import { useAgents } from '@/lib/agents';
import { lastDays, summarize, summarizes } from '@/lib/game-metrics';
import { formatChange, formatMetric, useInsights } from '@/lib/insights';
import { samePin, useMemberLayout, useUpdateLayout } from '@/lib/member-layout';
import { Section } from './section';

/** Where each pinned number is worked on in its game. */
const PAGE: Partial<Record<InsightMetricId, string>> = {
  DailyRevenue: 'monetization',
  PayingUsersCVR: 'monetization',
  ClientCrashRate15m: 'health',
  ForwardD1Retention: 'engagement',
  ForwardD7Retention: 'engagement',
  ForwardD30Retention: 'engagement',
  AverageSessionLengthMinutes: 'engagement',
};

/**
 * "Your pins": the numbers and agents this member pinned, on their own Home only. Pin from a
 * chart on a game page or from an agent's chat.
 */
export function HomePins({ projects }: { projects: ProjectDto[] }) {
  const { org, csrfToken } = useOrg();
  const layout = useMemberLayout(org.id);
  const update = useUpdateLayout(org.id, csrfToken);
  const pins = layout.data?.homePins ?? [];
  if (pins.length === 0) return null;
  const unpin = (pin: HomePinDto) =>
    update.mutate({ homePins: pins.filter((p) => !samePin(p, pin)) });
  return (
    <Section title="Your pins">
      <ul className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-4">
        {pins.map((pin) => (
          <li
            key={pin.kind === 'metric' ? `${pin.projectId}:${pin.metric}` : pin.agentId}
            className="group relative rounded-md p-3 hairline"
          >
            {pin.kind === 'metric' ? (
              <MetricPin
                projectId={pin.projectId}
                metric={pin.metric}
                project={projects.find((p) => p.id === pin.projectId)}
              />
            ) : (
              <AgentPin agentId={pin.agentId} />
            )}
            <Button
              size="icon"
              variant="ghost"
              aria-label="Unpin"
              className="absolute top-1 right-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
              onClick={() => unpin(pin)}
            >
              <X aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function MetricPin({
  projectId,
  metric: id,
  project,
}: {
  projectId: string;
  metric: InsightMetricId;
  project: ProjectDto | undefined;
}) {
  const { org, href } = useOrg();
  const insights = useInsights(org.id, projectId);
  const metric = insights.data?.metrics.find((m) => m.metric === id);
  const link = href(`/experiences/${projectId}${PAGE[id] ? `/${PAGE[id]}` : ''}`);
  if (!metric) {
    return (
      <Link href={link} className="block text-xs text-fg-3 hover:text-fg">
        {insights.isPending ? 'Loading…' : `${id}: no numbers from Roblox yet`}
      </Link>
    );
  }
  const week = summarize(metric.points, '7d', summarizes(id));
  const change = formatChange(week.change);
  const up = week.change !== null && week.change > 0;
  const good = week.change === null ? null : up === (metric.better === 'higher');
  return (
    <Link href={link} className="block space-y-1">
      <span className="block truncate text-xs text-fg-3">
        {metric.label} · {project?.name ?? 'Game'}
      </span>
      <span className="flex items-baseline gap-2">
        <span className="text-xl font-semibold text-fg tabular-nums">
          {formatMetric(metric.unit, week.value)}
        </span>
        {change ? (
          <span
            className={
              good === null ? 'text-xs text-fg-3' : good ? 'text-xs text-ok' : 'text-xs text-danger'
            }
          >
            {change}
          </span>
        ) : null}
      </span>
      <span className="block text-2xs text-fg-3">Last 7 days vs the 7 before</span>
      <Sparkline values={lastDays(metric.points, 28).map((p) => p.value)} width={160} />
    </Link>
  );
}

function AgentPin({ agentId }: { agentId: string }) {
  const { org, href } = useOrg();
  const agents = useAgents(org.id);
  const agent: AgentDto | undefined = agents.data?.items.find((a) => a.id === agentId);
  if (!agent) {
    return <p className="text-xs text-fg-3">{agents.isPending ? 'Loading…' : 'Agent removed'}</p>;
  }
  return (
    <Link href={href(`/agents?chats=${agent.id}`)} className="block space-y-1">
      <span className="flex items-center gap-1.5 text-xs text-fg-3">
        <Bot aria-hidden className="size-3.5" />
        Agent{agent.project ? ` · ${agent.project.name}` : ''}
      </span>
      <span className="block truncate text-sm font-medium text-fg">{agent.name}</span>
      <span className="block text-2xs text-fg-3">
        {!agent.enabled
          ? 'Paused'
          : agent.pendingProposals > 0
            ? `${agent.pendingProposals} waiting for you`
            : agent.lastRun
              ? `Last ran ${new Date(agent.lastRun.createdAt).toLocaleDateString('en', { month: 'short', day: 'numeric' })}`
              : 'Not run yet'}
      </span>
    </Link>
  );
}
