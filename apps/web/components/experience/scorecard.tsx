'use client';

import { useState, useMemo } from 'react';
import { DashCard, VerdictChip } from '@/components/dash';
import { InfoTip } from '@/components/dash/hint';
import { formatMetric } from '@/lib/insights';
import { latestDay } from '@/lib/game-metrics';
import { buildScorecard, scorecardHeadline, SCORE_DAYS } from '@/lib/scorecard';
import { healthScore, type HealthScore } from '@/lib/health-score';
import { useGameInsights } from './game-metrics';
import { useFamiliarity } from '@/components/home/familiarity-card';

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
  const familiarity = useFamiliarity();
  if (rows.length === 0) return null;
  const headline = scorecardHeadline(rows);
  const health = healthScore(rows);
  return (
    <DashCard
      title="How it compares"
      description={`Last ${SCORE_DAYS} days against similar Roblox games`}
      actions={<VerdictChip verdict={headline.verdict} />}
      padding="none"
    >
      <HealthScoreRow health={health} />
      <p className="border-b border-line px-3 py-2.5 text-sm text-fg">{headline.text}</p>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li
            key={row.metric.id}
            className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[8.5rem_minmax(9rem,13rem)_minmax(0,1fr)_auto]"
          >
            <VerdictChip verdict={row.verdict} className="justify-self-start" />
            <span className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-fg">
              <span className="truncate">
                {familiarity === 'pro' ? row.metric.technical : row.metric.plain}
              </span>
              <InfoTip
                title={familiarity === 'pro' ? row.metric.plain : row.metric.technical}
                side="bottom"
              >
                <span className="block text-tip-fg/90">{row.metric.why}</span>
              </InfoTip>
            </span>
            {familiarity === 'new' ? (
              <span className="col-span-2 text-2xs text-fg-3 sm:col-span-4">{row.metric.why}</span>
            ) : null}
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

const BAND_TONE: Record<NonNullable<HealthScore['band']>, string> = {
  Strong: 'text-ok',
  Healthy: 'text-ok',
  Mixed: 'text-status-warn',
  Struggling: 'text-danger',
};

/** Health score 0-100 with "Explain this number": every part and the points it adds. */
function HealthScoreRow({ health }: { health: HealthScore }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-line px-3 py-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-fg-3">Health score</span>
        {health.score === null ? (
          <span className="text-sm text-fg-3">Not enough data yet</span>
        ) : (
          <>
            <span className="text-2xl font-semibold text-fg tabular-nums">
              {health.score}
              <span className="text-sm font-normal text-fg-3">/100</span>
            </span>
            <span className={`text-sm font-medium ${BAND_TONE[health.band!]}`}>{health.band}</span>
          </>
        )}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="ml-auto text-xs text-accent hover:underline"
        >
          {open ? 'Hide explanation' : 'Explain this number'}
        </button>
      </div>
      {open ? (
        <div className="mt-2 space-y-2 text-xs text-fg-2">
          <p>{health.summary}</p>
          {health.parts.length > 0 ? (
            <ul className="space-y-1">
              {health.parts.map((part) => (
                <li key={part.label} className="flex items-baseline gap-2 tabular-nums">
                  <span className="min-w-0 flex-1 truncate">
                    {part.label}: beats {part.beats}% of similar games
                    {part.weight > 1 ? ' (counts extra)' : ''}
                  </span>
                  <span className="text-fg">+{part.points}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {health.missing.length > 0 ? (
            <p className="text-fg-3">Left out: {health.missing.join('; ')}.</p>
          ) : null}
          <p className="text-fg-3">
            Coming back the next day and crashes count 1.5 times, because they decide everything
            else. Robux per paying player has no Roblox comparison, so it is not in the score.
          </p>
        </div>
      ) : null}
    </div>
  );
}
