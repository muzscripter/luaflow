'use client';

import type { AgentDto } from '@luaflow/contracts';
import { Loader2, Pause, Play, Trash2 } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { StatusDot, Tag } from '@/components/ui/misc';
import { useAgentMutations, useDeleteAgentWithUndo } from '@/lib/agents';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { RUN_STATUS_LABEL, SCHEDULE_LABEL, templateOf } from './labels';

const TONE = {
  QUEUED: 'accent',
  RUNNING: 'accent',
  SUCCEEDED: 'ok',
  FAILED: 'danger',
  CANCELLED: 'idle',
} as const;

export function AgentCards({
  agents,
  onOpenRun,
  onOpenApprovals,
}: {
  agents: AgentDto[];
  onOpenRun: (runId: string) => void;
  onOpenApprovals: () => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const { runNow, updateAgent } = useAgentMutations(org.id, csrfToken);
  const deleteWithUndo = useDeleteAgentWithUndo(org.id, csrfToken);
  const manage = can('agent.manage');
  const mayRun = can('agent.run.create');

  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {agents.map((agent) => {
        const template = templateOf(agent.template);
        const Icon = template.icon;
        const starting = runNow.isPending && runNow.variables === agent.id;
        const last = agent.lastRun;
        return (
          <li
            key={agent.id}
            className={cn(
              'flex flex-col rounded-lg bg-surface p-4 hairline shadow-panel',
              !agent.enabled && 'opacity-70',
            )}
          >
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 hairline">
                <Icon aria-hidden className="size-4 text-fg-2" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-sm font-medium text-fg">{agent.name}</h3>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-fg-3">
                  <span>{template.label}</span>
                  <span aria-hidden>·</span>
                  <span>{agent.project?.name ?? 'Whole studio'}</span>
                  <span aria-hidden>·</span>
                  <span>{agent.enabled ? SCHEDULE_LABEL[agent.schedule] : 'Paused'}</span>
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Tag>{agent.reads.length} reads</Tag>
              <Tag>{agent.canPropose ? 'May propose tasks' : 'Read only'}</Tag>
              {agent.pendingProposals > 0 ? (
                <button
                  type="button"
                  onClick={onOpenApprovals}
                  className="inline-flex h-5 items-center rounded-sm bg-accent/[0.12] px-1.5 text-2xs font-medium text-fg hairline hover:bg-accent/20"
                >
                  {agent.pendingProposals} waiting for you
                </button>
              ) : null}
            </div>
            <div className="mt-3 flex-1 text-xs text-fg-3">
              {last ? (
                <button
                  type="button"
                  onClick={() => onOpenRun(last.id)}
                  className="flex w-full items-start gap-2 rounded-md bg-bg-subtle px-2.5 py-2 text-left hairline hover:bg-surface-2"
                >
                  <span className="mt-1.5">
                    <StatusDot
                      tone={TONE[last.status]}
                      pulse={last.status === 'RUNNING' || last.status === 'QUEUED'}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-fg">
                      {last.headline ?? RUN_STATUS_LABEL[last.status]}
                    </span>
                    <span className="block">
                      {RUN_STATUS_LABEL[last.status]} · {timeAgo(last.finishedAt ?? last.createdAt)}
                    </span>
                  </span>
                </button>
              ) : (
                <p className="px-0.5">Has not run yet.</p>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {mayRun ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={starting}
                  onClick={() =>
                    runNow.mutate(agent.id, { onSuccess: ({ run }) => onOpenRun(run.id) })
                  }
                >
                  {starting ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : (
                    <Play aria-hidden />
                  )}
                  Run now
                </Button>
              ) : null}
              {manage ? (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-pressed={!agent.enabled}
                    onClick={() =>
                      updateAgent.mutate({ id: agent.id, patch: { enabled: !agent.enabled } })
                    }
                  >
                    {agent.enabled ? <Pause aria-hidden /> : <Play aria-hidden />}
                    {agent.enabled ? 'Pause' : 'Resume'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    aria-label={`Delete ${agent.name}`}
                    onClick={() => deleteWithUndo(agent)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
