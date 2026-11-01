'use client';

import { useMemo } from 'react';
import { DashCard, VerdictChip } from '@/components/dash';
import { InfoTip } from '@/components/dash/hint';
import { formatMetric } from '@/lib/insights';
import { latestDay } from '@/lib/game-metrics';
import { buildScorecard, scorecardHeadline, SCORE_DAYS } from '@/lib/scorecard';
import { useGameInsights } from './game-metrics';

/**
 * Insights as a scorecard: one plain line per metric that says where this game stands against
 * similar Roblox games and what to do, with a traffic light. The comparison comes only from
 * Roblox's Benchmarks API (experimental); without it the row says what is missing.
 */
export function Scorecard() {
  const { data } = useGameInsights();
  const rows = useMemo(() => {
    if (!data) return [];
    const end = latestDay(data.metrics);
    return buildScorecard({
      metrics: data.metrics,
      benchmarks: data.benchmarks,
      format: (unit, value) => formatMetric(unit, value),
      ...(end ? { end } : {}),
    });
  }, [data]);
  if (rows.length === 0) return null;
  const headline = scorecardHeadline(rows);
  return (
    <DashCard
      title="How it compares"
      description={`Last ${SCORE_DAYS} days against similar Roblox games`}
      actions={<VerdictChip verdict={headline.verdict} />}
      padding="none"
    >
      <p className="border-b border-line px-3 py-2.5 text-sm text-fg">{headline.text}</p>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li
            key={row.metric.id}
            className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[8.5rem_minmax(9rem,13rem)_minmax(0,1fr)_auto]"
          >
            <VerdictChip verdict={row.verdict} className="justify-self-start" />
            <span className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-fg">
              <span className="truncate">{row.metric.plain}</span>
              <InfoTip title={row.metric.technical} side="bottom">
                <span className="block text-tip-fg/90">{row.metric.why}</span>
              </InfoTip>
            </span>
            <span className="col-span-2 text-xs text-fg-3 tabular-nums sm:col-span-1">
              {row.detail}
            </span>
            {row.standing ? (
              <span className="col-span-2 text-xs text-fg-2 sm:col-span-1 sm:text-right">
                {row.standing}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-3 py-2 text-2xs text-fg-3">
        Comparisons come from Roblox’s Benchmarks API, which Roblox calls experimental.
      </p>
    </DashCard>
  );
}
