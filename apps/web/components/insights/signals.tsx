'use client';

import type { InsightSignalDto } from '@luaflow/contracts';
import { ListPlus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useSignals } from '@/lib/insights';
import { useWorkMutations } from '@/lib/work';
import { InsightFeedback } from './insight-feedback';
import { InsightStatsButton } from './insight-stats-card';

/**
 * Metrics that moved the wrong way in the week after a recent release. A fixed check over
 * stored Roblox numbers, not a diagnosis: each one offers a question for the AI or a task.
 * Hidden when there is nothing to show.
 */
export function Signals({ title }: { title: (children: React.ReactNode) => React.ReactNode }) {
  const { org, can } = useOrg();
  const signals = useSignals(org.id, can('analytics.read'));
  const items = signals.data ?? [];
  if (items.length === 0) return null;
  return title(
    <ul className="border-t border-line">
      {items.map((signal) => (
        <SignalRow key={signal.id} signal={signal} />
      ))}
    </ul>,
  );
}

function SignalRow({ signal }: { signal: InsightSignalDto }) {
  const { org, csrfToken, can, href } = useOrg();
  const toast = useToast();
  const { createTask } = useWorkMutations(org.id, csrfToken);
  const [created, setCreated] = useState<number | null>(null);
  const { row, release, project } = signal;
  return (
    <li className="border-b border-line py-3">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            'mt-1.5 size-2 shrink-0 rounded-full',
            signal.level === 'warning' ? 'bg-status-warn' : 'bg-fg-4',
          )}
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-fg">{row.statement}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-fg-3">
            <Link
              href={href(`/analytics?project=${project.id}&metric=${row.metric}`)}
              className="hover:text-fg"
            >
              {project.name}
            </Link>
            <span aria-hidden>·</span>
            <Link href={href(`/updates/${release.id}`)} className="hover:text-fg">
              {release.name}
            </Link>
            {signal.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <InsightStatsButton signal={signal} />
            <AskAiButton
              projectId={project.id}
              releaseId={release.id}
              question={`${row.label} moved after ${release.name} shipped: ${row.statement} What else changed in that window, and what should we check first? Keep what was measured apart from what might explain it.`}
            />
            {can('task.write') ? (
              created ? (
                <Button size="sm" variant="ghost" asChild>
                  <Link href={href(`/tasks?task=${created}`)}>Task #{created} created</Link>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={createTask.isPending}
                  onClick={() =>
                    createTask.mutate(
                      {
                        title: `Check ${row.label.toLowerCase()} after ${release.name}`.slice(
                          0,
                          200,
                        ),
                        description: `${row.statement}\n\nFrom shipLua Insights. This lines up with the update; it is not shown to be caused by it.`,
                        status: 'TODO',
                        projectId: project.id,
                        releaseId: release.id,
                      },
                      {
                        onSuccess: ({ task }) => setCreated(task.number),
                        onError: (error) =>
                          toast({
                            title: 'The task was not created',
                            description:
                              error instanceof ApiError ? error.body.message : 'Try again.',
                          }),
                      },
                    )
                  }
                >
                  <ListPlus aria-hidden />
                  Create task
                </Button>
              )
            ) : null}
            <InsightFeedback signal={signal} />
          </div>
        </div>
      </div>
    </li>
  );
}
