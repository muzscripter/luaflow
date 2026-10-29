'use client';

import type { InsightSignalDto } from '@luaflow/contracts';
import { BarChart3 } from 'lucide-react';
import { DialogShell } from '@/components/ui/dialog';
import { useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { Sparkline } from '@/components/ui/sparkline';
import { insightWeekStats, insightWeeks } from '@/lib/insight-weeks';
import { chartValue, formatChange, formatMetric, useInsights } from '@/lib/insights';
import { DeltaBadge } from '@/components/dash/delta-badge';

/**
 * "Stats" on an insight: the metric's stored daily numbers for a week the member picks, with
 * the average, range and move against the week before. Read-only; nothing is fetched from
 * Roblox here, only what shipLua already stored.
 */
export function InsightStatsButton({ signal }: { signal: InsightSignalDto }) {
  const [open, setOpen] = useState(false);
  return (
    <DialogShell
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="sm" variant="ghost">
          <BarChart3 aria-hidden />
          Stats
        </Button>
      }
      size="md"
      eyebrow={`${signal.project.name} · after ${signal.release.name}`}
      title={signal.row.label}
      description="Daily numbers for this metric, one week at a time."
      descriptionHidden
    >
      {open ? (
        <div className="-mx-5 -mb-5 mt-1">
          <StatsBody signal={signal} />
        </div>
      ) : null}
    </DialogShell>
  );
}

function StatsBody({ signal }: { signal: InsightSignalDto }) {
  const { org } = useOrg();
  const insights = useInsights(org.id, signal.project.id);
  const [week, setWeek] = useState('0');
  const metric = insights.data?.metrics.find((m) => m.metric === signal.row.metric);
  const weeks = insightWeeks(metric?.points ?? []);
  const chosen = weeks[Number(week)] ?? weeks[0];

  if (insights.isPending) {
    return <p className="px-5 py-6 text-sm text-fg-3">Loading the stored numbers…</p>;
  }
  if (!metric || !chosen) {
    return (
      <p className="px-5 py-6 text-sm text-fg-3">
        {insights.isError
          ? 'The numbers could not be loaded. Try again.'
          : 'Roblox has not reported this metric yet.'}
      </p>
    );
  }
  const stats = insightWeekStats(metric.points, chosen);
  const fmt = (value: number | null) => formatMetric(metric.unit, value);
  return (
    <div className="flex flex-col gap-4 px-5 py-4">
      <SegmentedTabs
        label="Week"
        value={String(chosen.index)}
        onChange={setWeek}
        tabs={weeks.map((w) => ({ value: String(w.index), label: w.label }))}
      />
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Average" value={fmt(stats.average)} />
        <Stat label="Lowest" value={fmt(stats.min)} />
        <Stat label="Highest" value={fmt(stats.max)} />
        <Stat
          label="Vs week before"
          value={stats.change === null ? 'No data' : formatChange(stats.change)}
          badge={
            stats.change === null ? null : (
              <DeltaBadge value={stats.change} better={metric.better} period="previous 7 days" />
            )
          }
        />
      </dl>
      <Sparkline
        values={stats.days.map((d) => chartValue(metric.unit, d.value))}
        width={480}
        height={48}
        className="w-full"
      />
      {stats.days.length > 0 ? (
        <ul className="border-t border-line text-sm">
          {stats.days.map((d) => (
            <li key={d.date} className="flex justify-between border-b border-line py-1.5">
              <span className="text-fg-3">{d.date}</span>
              <span className="tabular-nums text-fg">
                {fmt(d.value)}
                {d.status && d.status !== 'Valid' ? (
                  <span className="ml-2 text-2xs text-fg-3">tentative</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-3">Roblox reported no numbers for this week.</p>
      )}
      <p className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
        {metric.description}
        {insights.data?.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
      </p>
    </div>
  );
}

function Stat({ label, value, badge }: { label: string; value: string; badge?: ReactNode }) {
  return (
    <div className="rounded-md bg-bg-subtle px-3 py-2 hairline">
      <dt className="text-2xs text-fg-3">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-1.5 text-sm font-medium tabular-nums text-fg">
        {badge ?? value}
      </dd>
    </div>
  );
}
