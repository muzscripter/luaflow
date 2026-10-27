'use client';

import type { AgentRunDto } from '@luaflow/contracts';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { DemoDataBadge } from '@/components/states';
import { isActiveRun } from '@/lib/agents';
import { timeAgo } from '@/lib/format';
import { RUN_STATUS_LABEL, TRIGGER_LABEL } from './labels';

export function runTitle(run: AgentRunDto): string {
  return run.headline ?? run.question ?? run.agent?.name ?? 'Run';
}

export function RunList({
  runs,
  activeId,
  onOpen,
}: {
  runs: AgentRunDto[];
  activeId?: string | undefined;
  onOpen: (runId: string) => void;
}) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface hairline">
      {runs.map((run) => {
        const active = isActiveRun(run.status);
        return (
          <li key={run.id} className="relative flex items-start gap-3 px-4 py-3 hover:bg-surface-2">
            {active ? (
              <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-fg-3" aria-hidden />
            ) : run.status === 'SUCCEEDED' ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
            ) : (
              <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onOpen(run.id)}
                aria-current={run.id === activeId ? 'true' : undefined}
                className="block w-full truncate text-left text-sm text-fg after:absolute after:inset-0"
              >
                {runTitle(run)}
              </button>
              <p className="mt-0.5 flex flex-wrap gap-x-1.5 truncate text-xs text-fg-3">
                <span>{run.agent?.name ?? TRIGGER_LABEL[run.trigger]}</span>
                {run.agent ? <span>· {TRIGGER_LABEL[run.trigger]}</span> : null}
                <span>
                  ·{' '}
                  {active ? RUN_STATUS_LABEL[run.status] : timeAgo(run.finishedAt ?? run.createdAt)}
                </span>
                <span>· for {run.actor.displayName}</span>
                {run.toolCalls > 0 ? (
                  <span>
                    · {run.toolCalls} {run.toolCalls === 1 ? 'read' : 'reads'}
                  </span>
                ) : null}
                {run.proposals > 0 ? (
                  <span>
                    · {run.proposals} {run.proposals === 1 ? 'proposal' : 'proposals'}
                  </span>
                ) : null}
              </p>
            </div>
            {run.isMock ? <DemoDataBadge label="Demo" /> : null}
          </li>
        );
      })}
    </ul>
  );
}
