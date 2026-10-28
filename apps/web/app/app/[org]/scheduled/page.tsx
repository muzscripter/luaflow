'use client';

import type { AgentRunStatusDto, AgentScheduleDto, ScheduledAgentDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Loader2, Pause, Play } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { RUN_STATUS_LABEL, SCHEDULE_LABEL } from '@/components/ops/labels';
import { EmptyState, ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { Panel, Skeleton, StatusDot, Tag } from '@/components/ui/misc';
import { useAgentMutations, useAgents } from '@/lib/agents';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { libraryKeys, useScheduled } from '@/lib/library';

const TONE: Record<AgentRunStatusDto, 'ok' | 'warn' | 'danger' | 'idle' | 'accent'> = {
  QUEUED: 'idle',
  RUNNING: 'accent',
  SUCCEEDED: 'ok',
  FAILED: 'danger',
  CANCELLED: 'idle',
};

const DAY_MS = 86_400_000;
const SCHEDULES = ['HOURLY', 'DAILY', 'WEEKLY'] as const satisfies AgentScheduleDto[];

export default function ScheduledPage() {
  const { org, href } = useOrg();
  const scheduled = useScheduled(org.id);
  const agents = useAgents(org.id);
  return (
    <>
      <PageHeader
        title="Scheduled"
        description={
          <>
            Agents that check your studio on their own. Each run reads, then proposes; nothing
            changes until a person approves it. <LearnMore href="/docs/agents" />
          </>
        }
        actions={
          <Button asChild variant="secondary">
            <Link href={href('/operations?tab=agents')}>Manage agents</Link>
          </Button>
        }
        meta={
          scheduled.data ? (
            <span>Due agents start within {scheduled.data.checkEveryMinutes} minutes.</span>
          ) : null
        }
      />
      <PageBody className="space-y-4">
        {agents.data?.provider === 'off' ? (
          <ErrorState title="Scheduled runs are off on this server">
            An administrator needs to add an Anthropic API key before agents can run.
          </ErrorState>
        ) : null}
        <QueryState query={scheduled} loading={<Skeleton className="h-64 w-full" />}>
          {({ items, checkEveryMinutes }) => {
            if (items.length === 0) {
              return (
                <EmptyState
                  title="Nothing is scheduled"
                  icon={CalendarClock}
                  action={
                    <Button asChild variant="secondary" size="sm">
                      <Link href={href('/operations?tab=agents')}>Create an agent</Link>
                    </Button>
                  }
                >
                  Give an agent a schedule, such as a daily update check or a weekly game health
                  review, and it shows up here with its next run.
                </EmptyState>
              );
            }
            const now = Date.now();
            const soon = items.filter(
              (item) => item.nextRunAt && new Date(item.nextRunAt).getTime() - now < DAY_MS,
            );
            const later = items.filter(
              (item) => item.nextRunAt && new Date(item.nextRunAt).getTime() - now >= DAY_MS,
            );
            const paused = items.filter((item) => !item.nextRunAt);
            return (
              <div className="space-y-4">
                <Group title="Next 24 hours" items={soon} checkEvery={checkEveryMinutes} />
                <Group title="Later" items={later} checkEvery={checkEveryMinutes} />
                <Group title="Paused" items={paused} checkEvery={checkEveryMinutes} />
              </div>
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}

function Group({
  title,
  items,
  checkEvery,
}: {
  title: string;
  items: ScheduledAgentDto[];
  checkEvery: number;
}) {
  if (items.length === 0) return null;
  return (
    <Panel title={title} bodyClassName="p-0">
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <ScheduledRow key={item.id} item={item} checkEvery={checkEvery} />
        ))}
      </ul>
    </Panel>
  );
}

function ScheduledRow({ item, checkEvery }: { item: ScheduledAgentDto; checkEvery: number }) {
  const { org, csrfToken, can, href } = useOrg();
  const queryClient = useQueryClient();
  const { runNow, updateAgent } = useAgentMutations(org.id, csrfToken);
  const refresh = () => queryClient.invalidateQueries({ queryKey: libraryKeys.scheduled(org.id) });
  const starting = runNow.isPending && runNow.variables === item.id;
  const changing = updateAgent.isPending && updateAgent.variables?.id === item.id;
  const last = item.lastRun;
  const next = item.nextRunAt ? new Date(item.nextRunAt).getTime() : null;
  const due = next !== null && next - Date.now() < 60_000;

  return (
    <li
      className={cn(
        'flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center',
        !item.enabled && 'opacity-70',
      )}
    >
      <div className="w-36 shrink-0">
        {item.nextRunAt ? (
          <>
            <p className="text-sm text-fg tabular-nums" title={formatDateTime(item.nextRunAt)}>
              {due ? 'Due now' : timeAgo(item.nextRunAt)}
            </p>
            <p className="text-2xs text-fg-3">
              {due ? `starts within ${checkEvery} min` : formatDateTime(item.nextRunAt)}
            </p>
          </>
        ) : (
          <p className="text-sm text-fg-3">Paused</p>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-fg">{item.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-fg-3">
          <span>{SCHEDULE_LABEL[item.schedule]}</span>
          <span aria-hidden>·</span>
          <span>{item.project?.name ?? 'Whole studio'}</span>
          {last ? (
            <>
              <span aria-hidden>·</span>
              <Link
                href={href(`/operations?tab=runs&run=${last.id}`)}
                className="inline-flex items-center gap-1.5 hover:text-fg"
              >
                <StatusDot
                  tone={TONE[last.status]}
                  pulse={last.status === 'RUNNING' || last.status === 'QUEUED'}
                />
                Last run {RUN_STATUS_LABEL[last.status].toLowerCase()}{' '}
                {timeAgo(last.finishedAt ?? last.createdAt)}
              </Link>
            </>
          ) : (
            <>
              <span aria-hidden>·</span>
              <span>Has not run yet</span>
            </>
          )}
        </p>
        {item.pendingProposals > 0 ? (
          <Link href={href('/operations?tab=approvals')} className="mt-1.5 inline-block">
            <Tag className="bg-accent/[0.12] text-fg hover:bg-accent/20">
              {item.pendingProposals} waiting for you
            </Tag>
          </Link>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {can('agent.manage') ? (
          <Select
            aria-label={`How often ${item.name} runs`}
            value={item.schedule}
            disabled={changing}
            onChange={(event) =>
              updateAgent.mutate(
                {
                  id: item.id,
                  patch: { schedule: event.target.value as (typeof SCHEDULES)[number] },
                },
                { onSettled: () => void refresh() },
              )
            }
            className="w-36"
          >
            {SCHEDULES.map((schedule) => (
              <option key={schedule} value={schedule}>
                {SCHEDULE_LABEL[schedule]}
              </option>
            ))}
          </Select>
        ) : null}
        {can('agent.run.create') ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={starting}
            onClick={() => runNow.mutate(item.id, { onSettled: () => void refresh() })}
          >
            {starting ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
            Run now
          </Button>
        ) : null}
        {can('agent.manage') ? (
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={!item.enabled}
            disabled={changing}
            onClick={() =>
              updateAgent.mutate(
                { id: item.id, patch: { enabled: !item.enabled } },
                { onSettled: () => void refresh() },
              )
            }
          >
            {item.enabled ? <Pause aria-hidden /> : <Play aria-hidden />}
            {item.enabled ? 'Pause' : 'Resume'}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
