'use client';

import { Bot } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { RunList } from '@/components/ops/run-list';
import { RunView } from '@/components/ops/run-view';
import { EmptyState } from '@/components/states';
import { Skeleton } from '@/components/ui/misc';
import { isActiveRun, useAgentRuns } from '@/lib/agents';

const RECENT = 8;

/**
 * Agent runs that are working now, then the latest finished ones. A run only reads, so it starts
 * on its own; anything it wants changed waits under Awaiting approval.
 */
export function RunningView({
  runId,
  onOpen,
}: {
  runId: string | undefined;
  onOpen: (runId: string | null) => void;
}) {
  const { org, href } = useOrg();
  const runs = useAgentRuns(org.id);
  if (runId) return <RunView runId={runId} onBack={() => onOpen(null)} />;
  return (
    <div className="space-y-4">
      <p className="text-xs text-fg-3">
        Agents only read your studio, so their runs start by themselves. Anything a run wants
        changed waits under Awaiting approval.
      </p>
      <QueryState query={runs} loading={<Skeleton className="h-40 w-full" />}>
        {(items) => {
          const active = items.filter((run) => isActiveRun(run.status));
          const recent = items.filter((run) => !isActiveRun(run.status)).slice(0, RECENT);
          return (
            <>
              {active.length === 0 ? (
                <EmptyState icon={Bot} title="Nothing is running">
                  Runs show here while an agent reads your studio.
                </EmptyState>
              ) : (
                <RunList runs={active} onOpen={onOpen} />
              )}
              {recent.length > 0 ? (
                <section aria-labelledby="recent-runs" className="space-y-2">
                  <h2 id="recent-runs" className="text-xs font-medium text-fg-2">
                    Finished recently
                  </h2>
                  <RunList runs={recent} onOpen={onOpen} />
                </section>
              ) : null}
            </>
          );
        }}
      </QueryState>
      <p className="text-xs text-fg-3">
        <Link
          href={href('/operations?tab=runs')}
          className="text-fg-2 underline-offset-2 hover:underline"
        >
          All runs
        </Link>
        {' · '}
        <Link
          href={href('/logs?tab=work')}
          className="text-fg-2 underline-offset-2 hover:underline"
        >
          Your AI tool sessions
        </Link>
      </p>
    </div>
  );
}
