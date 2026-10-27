'use client';

import { ShowChartSchema, chartQuery, type ConversationRunDto } from '@luaflow/contracts';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { QueryChart } from '@/components/analytics/query-chart';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { exploreHref } from '@/lib/analytics';

/** At most this many charts per answer, whatever the run asked for. */
const MAX_CHARTS = 3;

/**
 * The charts an answer asked for with show_chart, redrawn from live data for the days they
 * covered. Each opens in Explore, where it can be saved and added to a dashboard.
 */
export function AnswerCharts({ run }: { run: ConversationRunDto | null }) {
  const { href } = useOrg();
  if (!run) return null;
  const charts = run.steps
    .filter(
      (step) => step.toolName === 'show_chart' && step.decision === 'ALLOWED' && !step.isError,
    )
    .flatMap((step) => {
      const parsed = ShowChartSchema.safeParse(step.inputSummary ?? {});
      if (!parsed.success) return [];
      return [
        {
          key: step.index,
          chart: parsed.data,
          query: chartQuery(parsed.data, new Date(step.createdAt)),
        },
      ];
    })
    .slice(0, MAX_CHARTS);
  if (charts.length === 0) return null;
  return (
    <div className="my-3 space-y-3">
      {charts.map(({ key, chart, query }) => (
        <QueryChart
          key={key}
          projectId={chart.projectId}
          query={query}
          height={180}
          {...(chart.title ? { title: chart.title } : {})}
          actions={
            <Button asChild size="sm" variant="ghost">
              <Link
                href={exploreHref(href(`/experiences/${chart.projectId}`), {
                  metric: query.metric,
                  from: query.from,
                  to: query.to,
                })}
              >
                Open in Explore
                <ArrowUpRight aria-hidden />
              </Link>
            </Button>
          }
        />
      ))}
    </div>
  );
}

/** A line under an answer that suggested memories, linking to where a member keeps them. */
export function AnswerMemoryNote({ run }: { run: ConversationRunDto | null }) {
  const { href } = useOrg();
  if (!run) return null;
  const saved = run.steps.filter(
    (step) => step.toolName === 'remember' && step.decision === 'ALLOWED' && !step.isError,
  );
  const projectId = saved[0]?.inputSummary?.projectId;
  if (saved.length === 0 || typeof projectId !== 'string') return null;
  return (
    <p className="mt-2 text-xs text-fg-3">
      Suggested {saved.length === 1 ? 'one thing' : `${saved.length} things`} to remember about this
      game.{' '}
      <Link
        href={href(`/experiences/${projectId}/playbook#memory`)}
        className="text-fg-2 underline-offset-2 hover:underline"
      >
        Keep or dismiss
      </Link>
    </p>
  );
}
