'use client';

import type { FunnelResultDto } from '@luaflow/contracts';
import { CalendarRange } from 'lucide-react';
import { EmptyState } from '@/components/states';
import { formatNumber } from '@/lib/format';
import { formatPercent } from '@/lib/analytics';

/** Conversion per step for players grouped by when they did step 1 (oldest cohort first). */
export function FunnelCohorts({ data }: { data: FunnelResultDto }) {
  const cohorts = data.groups.filter((g) => g.key !== 'all');
  const labels = data.groups[0]?.steps.map((s) => s.label) ?? [];
  if (cohorts.length === 0) {
    return (
      <EmptyState icon={CalendarRange} title="No cohorts in this range">
        Cohorts appear once live players start the funnel. Try a longer range.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-2">
      <div className="relative overflow-x-auto rounded-lg bg-surface hairline">
        <table className="w-full min-w-[560px] text-left text-xs">
          <caption className="sr-only">Conversion by cohort</caption>
          <thead>
            <tr className="text-fg-3">
              <th className="px-3 py-2 font-normal">Started</th>
              <th className="px-3 py-2 text-right font-normal">Players</th>
              {labels.slice(1).map((label, i) => (
                <th key={`${label}${i}`} className="max-w-32 px-3 py-2 text-right font-normal">
                  <span className="line-clamp-2">
                    {i + 2}. {label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cohorts.map((cohort) => (
              <tr key={cohort.key} className="border-t border-line">
                <td className="px-3 py-2 whitespace-nowrap text-fg-2">{cohort.label}</td>
                <td className="px-3 py-2 text-right text-fg tabular-nums">
                  {formatNumber(cohort.steps[0]?.users ?? 0)}
                </td>
                {cohort.steps.slice(1).map((step, i) => (
                  <td
                    key={i}
                    className="px-3 py-2 text-right text-fg tabular-nums"
                    style={{
                      backgroundColor: `color-mix(in srgb, var(--color-accent) ${Math.round(step.conversion * 40)}%, transparent)`,
                    }}
                  >
                    {formatPercent(step.conversion)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-2xs text-fg-3">
        Share of each cohort’s step 1 players who reached the step. Recent cohorts may still be
        inside the funnel window.
        {data.meta.notes.length ? ` ${data.meta.notes.join(' ')}` : ''}
      </p>
    </div>
  );
}
