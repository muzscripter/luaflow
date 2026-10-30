'use client';

import type { ReleaseDetailDto } from '@luaflow/contracts';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge } from '@/components/states';
import { InsightIcon, insightSentiment } from '@/components/dash/insight-icon';
import { cn } from '@/lib/cn';
import { formatChange, formatMetric, useReleaseImpact } from '@/lib/insights';

const tone = {
  worse: 'text-danger',
  better: 'text-ok',
  steady: 'text-fg-3',
  not_enough_data: 'text-fg-3',
} as const;

/**
 * The week before a release against the week after, for a release that shipped. It says what
 * moved and when; the copy and every AI follow-up keep that apart from why.
 */
export function AfterRelease({ release }: { release: ReleaseDetailDto }) {
  const { org, can } = useOrg();
  const shipped = release.releasedAt !== null && release.projectId !== null;
  const impact = useReleaseImpact(org.id, release.id, shipped && can('analytics.read'));
  if (!shipped || !impact.data) return null;
  const data = impact.data;
  const rows = data.rows.filter((row) => row.daysBefore > 0 || row.daysAfter > 0);
  return (
    <section aria-labelledby="after-release" className="rounded-lg bg-surface hairline">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 id="after-release" className="text-sm font-medium text-fg">
            After update
          </h2>
          <p className="mt-0.5 text-xs text-fg-3">
            {data.windowDays} days before against {data.windowDays} days after, update day left out.
            This shows timing, not a cause.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
          {rows.length > 0 && release.projectId ? (
            <AskAiButton
              projectId={release.projectId}
              releaseId={release.id}
              question={`What moved after ${release.name} shipped? Compare the week before and after, list what else happened in that window, and suggest what to check. Do not treat timing as proof of a cause.`}
            />
          ) : null}
        </div>
      </header>
      {data.unavailable || rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-fg-2">
          {data.unavailable ?? 'Roblox has no days around this update yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((row) => (
            <li
              key={row.metric}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5"
            >
              <span className="flex w-44 shrink-0 items-center gap-2 text-sm text-fg">
                <InsightIcon
                  sentiment={insightSentiment(
                    row.verdict === 'not_enough_data' ? null : row.verdict,
                  )}
                />
                {row.label}
              </span>
              <span className="text-sm text-fg-2 tabular-nums">
                {row.verdict === 'not_enough_data'
                  ? `${row.daysAfter} of 3 days after so far`
                  : `${formatMetric(row.unit, row.before)} → ${formatMetric(row.unit, row.after)}`}
              </span>
              {row.verdict !== 'not_enough_data' ? (
                <span className={cn('text-xs tabular-nums', tone[row.verdict])}>
                  {formatChange(row.change)}
                  {row.tentative ? <span className="text-fg-3"> · provisional</span> : null}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
