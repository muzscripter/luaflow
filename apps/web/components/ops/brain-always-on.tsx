'use client';

import type { AgentDto, AgentRunDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Pause, Play, Radio } from 'lucide-react';
import Link from 'next/link';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { RUN_STATUS_LABEL, TEMPLATES } from '@/components/ops/labels';
import { Button } from '@/components/ui/button';
import { StatusDot, Tag } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import {
  agentKeys,
  isActiveRun,
  useAgentMutations,
  useAgentRuns,
  useAgents,
  type AgentListResponse,
} from '@/lib/agents';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { libraryKeys, useScheduled } from '@/lib/library';

const WATCHER = TEMPLATES.find((t) => t.template === 'STUDIO_WATCHER')!;
/** Always-on maps to an hourly studio watcher (server tick + plan caps still apply). */
const ALWAYS_ON_SCHEDULE = 'HOURLY' as const;
const ALWAYS_ON_NAME = 'Brain always-on';

function pickWatcher(agents: AgentDto[]): AgentDto | null {
  const hourly = agents.find(
    (a) => a.template === 'STUDIO_WATCHER' && a.schedule === ALWAYS_ON_SCHEDULE,
  );
  if (hourly) return hourly;
  return agents.find((a) => a.template === 'STUDIO_WATCHER' && a.schedule !== 'NONE') ?? null;
}

/**
 * Brain always-on: Active / Paused switch, last and next run, and today's plan limit.
 * Uses the existing scheduled-agent + worker tick path — no client-only timers.
 */
export function BrainAlwaysOn({ className }: { className?: string }) {
  const { org, csrfToken, can, href } = useOrg();
  const agents = useAgents(org.id);
  const scheduled = useScheduled(org.id);
  const queryClient = useQueryClient();
  const { createAgent, updateAgent, runNow } = useAgentMutations(org.id, csrfToken);
  const watcher = pickWatcher(agents.data?.items ?? []);
  const scheduledRow = (scheduled.data?.items ?? []).find((item) => item.id === watcher?.id);
  const active = Boolean(watcher?.enabled && watcher.schedule !== 'NONE');
  const usage = agents.data?.usage;
  const busy =
    createAgent.isPending ||
    updateAgent.isPending ||
    (runNow.isPending && runNow.variables === watcher?.id);
  const error = createAgent.error ?? updateAgent.error ?? runNow.error;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: agentKeys.all(org.id) });
    void queryClient.invalidateQueries({ queryKey: libraryKeys.scheduled(org.id) });
  }

  async function turnOn() {
    if (watcher) {
      updateAgent.mutate(
        {
          id: watcher.id,
          patch: {
            enabled: true,
            schedule: ALWAYS_ON_SCHEDULE,
            ...(watcher.name === WATCHER.defaults.name || watcher.name === ALWAYS_ON_NAME
              ? { name: ALWAYS_ON_NAME }
              : {}),
          },
        },
        { onSettled: refresh },
      );
      return;
    }
    createAgent.mutate(
      {
        name: ALWAYS_ON_NAME,
        template: 'STUDIO_WATCHER',
        instructions: '',
        reads: [...WATCHER.defaults.reads],
        canPropose: false,
        schedule: ALWAYS_ON_SCHEDULE,
        enabled: true,
      },
      {
        onSuccess: ({ agent }) => {
          queryClient.setQueryData<AgentListResponse>(agentKeys.list(org.id), (data) =>
            data ? { ...data, items: [agent, ...data.items] } : data,
          );
          refresh();
        },
      },
    );
  }

  function pause() {
    if (!watcher) return;
    updateAgent.mutate({ id: watcher.id, patch: { enabled: false } }, { onSettled: refresh });
  }

  if (!can('agent.read')) return null;

  return (
    <section
      className={cn('rounded-lg bg-surface px-3 py-2.5 hairline shadow-panel', className)}
      aria-labelledby="brain-always-on-title"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Radio
          aria-hidden
          className={cn('size-3.5', active ? 'text-ok' : 'text-fg-3')}
        />
        <h2 id="brain-always-on-title" className="text-sm font-medium text-fg">
          Always on
        </h2>
        <Tag className={cn(active ? 'text-ok' : 'text-fg-3')}>{active ? 'Active' : 'Paused'}</Tag>
        {usage ? (
          <span className="text-2xs text-fg-3 tabular-nums">
            {usage.runsToday} / {usage.runsPerDay} runs today
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {can('agent.manage') ? (
            <Button
              size="sm"
              variant={active ? 'ghost' : 'primary'}
              disabled={busy || agents.isPending}
              aria-pressed={active}
              onClick={() => (active ? pause() : void turnOn())}
            >
              {busy ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : active ? (
                <Pause aria-hidden />
              ) : (
                <Play aria-hidden />
              )}
              {active ? 'Pause' : 'Turn on'}
            </Button>
          ) : null}
          {active && can('agent.run.create') && watcher ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => runNow.mutate(watcher.id, { onSettled: refresh })}
            >
              Run now
            </Button>
          ) : null}
        </div>
      </div>
      <p className="mt-1.5 text-xs leading-5 text-fg-3">
        {active
          ? 'Checks the studio about every hour. The worker starts due runs; nothing changes without approval.'
          : 'Turn on to keep a studio watcher reading the briefing on a schedule within today’s run limit.'}
      </p>
      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-2">
        <div>
          <dt className="inline text-fg-3">Last </dt>
          <dd className="inline">
            {watcher?.lastRun ? (
              <Link
                href={href(`/operations?tab=runs&run=${watcher.lastRun.id}`)}
                className="underline-offset-2 hover:underline"
              >
                {RUN_STATUS_LABEL[watcher.lastRun.status].toLowerCase()}{' '}
                {timeAgo(watcher.lastRun.finishedAt ?? watcher.lastRun.createdAt)}
              </Link>
            ) : (
              'Has not run yet'
            )}
          </dd>
        </div>
        <div>
          <dt className="inline text-fg-3">Next </dt>
          <dd className="inline tabular-nums">
            {active && scheduledRow?.nextRunAt
              ? formatDateTime(scheduledRow.nextRunAt)
              : active
                ? 'When the next tick is due'
                : '—'}
          </dd>
        </div>
      </dl>
      <FormError
        message={error ? (error instanceof ApiError ? error.body.message : 'Try again.') : null}
      />
    </section>
  );
}

/** Recent scheduled Brain runs for the Monitoring tab on the Brain page. */
export function BrainMonitoringHistory({ className }: { className?: string }) {
  const { org, href } = useOrg();
  const runs = useAgentRuns(org.id);
  const items = (runs.data ?? []).filter((run) => run.trigger === 'SCHEDULE').slice(0, 12);

  return (
    <div className={cn('space-y-3', className)}>
      <BrainAlwaysOn />
      <section aria-labelledby="brain-monitor-history" className="space-y-2">
        <h2 id="brain-monitor-history" className="text-2xs font-medium tracking-wide text-fg-3 uppercase">
          Recent always-on runs
        </h2>
        {runs.isPending ? (
          <p className="text-sm text-fg-3">Loading runs…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-fg-3">
            No scheduled runs yet. Turn Always on, or open{' '}
            <Link href={href('/operations?tab=scheduled')} className="underline underline-offset-2">
              Agents and approvals
            </Link>
            .
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-lg bg-surface hairline">
            {items.map((run) => (
              <MonitoringRunRow key={run.id} run={run} />
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-fg-3">
        Chat history stays on the Chat tab. Always-on runs are recorded here and under Agents and
        approvals.
      </p>
    </div>
  );
}

function MonitoringRunRow({ run }: { run: AgentRunDto }) {
  const { href } = useOrg();
  return (
    <li>
      <Link
        href={href(`/operations?tab=runs&run=${run.id}`)}
        className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-2"
      >
        <StatusDot
          tone={
            run.status === 'SUCCEEDED'
              ? 'ok'
              : run.status === 'FAILED'
                ? 'danger'
                : isActiveRun(run.status)
                  ? 'accent'
                  : 'idle'
          }
          pulse={isActiveRun(run.status)}
        />
        <span className="min-w-0 flex-1 truncate text-sm text-fg">
          {run.headline ?? run.agent?.name ?? 'Scheduled run'}
        </span>
        <span className="shrink-0 text-2xs text-fg-3 tabular-nums">
          {timeAgo(run.finishedAt ?? run.createdAt)}
        </span>
      </Link>
    </li>
  );
}
