'use client';

import { INSIGHT_METRICS, type InsightMetricId } from '@luaflow/contracts';
import { AreaChart, BarChart3, LineChart } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { AskAiButton } from '@/components/ai/ask-button';
import {
  DEFAULT_SPREAD_PRESET,
  DistributionsPanel,
  SPREAD_INFO,
  isSpreadPreset,
} from '@/components/analytics/distributions-page';
import { DashCard, ToggleGroup } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useExperience } from '../experience-context';
import {
  AnalyticsGate,
  DailyMetricsTable,
  GameFilterBar,
  GameFilters,
  InsightsStatus,
  MetricTrend,
  useGameInsights,
} from '../game-metrics';
import { SectionPage } from '../section';

const KINDS = [
  { value: 'line', label: 'Line', icon: LineChart },
  { value: 'area', label: 'Area', icon: AreaChart },
  { value: 'spread', label: 'Player spread', icon: BarChart3 },
] as const;
type Kind = (typeof KINDS)[number]['value'];

const isMetric = (value: string): value is InsightMetricId =>
  (INSIGHT_METRICS as readonly string[]).includes(value);

export function ExplorePage() {
  return (
    <GameFilters>
      <Suspense fallback={<PageSkeleton />}>
        <Explore />
      </Suspense>
    </GameFilters>
  );
}

/**
 * Any of the Roblox metrics shipLua stores, side by side over any range. The picked metrics and
 * chart type live in the URL, so a view can be shared or cited. Metrics in different units get
 * their own chart rather than sharing an axis that would mislead.
 */
function Explore() {
  const { project, href } = useExperience();
  const params = useSearchParams();
  const router = useRouter();
  const { data, metric } = useGameInsights();
  const picked = (params.get('m') ?? 'DailyActiveUsers').split(',').filter(isMetric);
  const selected = picked.length > 0 ? picked : (['DailyActiveUsers'] as InsightMetricId[]);
  const kind: Kind =
    params.get('kind') === 'area' ? 'area' : params.get('kind') === 'spread' ? 'spread' : 'line';
  const presetParam = params.get('preset');
  const preset = isSpreadPreset(presetParam) ? presetParam : DEFAULT_SPREAD_PRESET;

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    next.set(key, value);
    router.replace(`${href('explore')}?${next.toString()}`, { scroll: false });
  };
  const setPreset = (value: string) => update('preset', value);
  const toggle = (id: InsightMetricId) => {
    const next = selected.includes(id) ? selected.filter((m) => m !== id) : [...selected, id];
    if (next.length > 0) update('m', next.join(','));
  };

  // One chart per unit, in the order the metrics were picked.
  const groups: InsightMetricId[][] = [];
  for (const id of selected) {
    const unit = metric(id)?.unit;
    const group = groups.find((g) => metric(g[0]!)?.unit === unit);
    if (group) group.push(id);
    else groups.push([id]);
  }
  const names = selected.map((id) => metric(id)?.label ?? id).join(', ');

  if (kind === 'spread') {
    return (
      <SectionPage
        title="Player spread"
        description={SPREAD_INFO}
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link href={href('explore/events')}>Explore your SDK events</Link>
          </Button>
        }
      >
        <ToggleGroup
          label="Chart type"
          options={KINDS}
          value={kind}
          onChange={(value) => update('kind', value)}
          size="xs"
        />
        <DistributionsPanel projectId={project.id} preset={preset} onPreset={setPreset} />
      </SectionPage>
    );
  }

  return (
    <SectionPage
      title="Explore"
      analyticsGated
      description="Pick Roblox metrics and a range; compare them day by day."
      actions={
        <Button asChild variant="secondary" size="sm">
          <Link href={href('explore/events')}>Explore your SDK events</Link>
        </Button>
      }
      filters={
        <GameFilterBar
          right={
            <>
              <InsightsStatus data={data} />
              <AskAiButton
                question={`Looking at ${names} for ${project.name}: what stands out, and why?`}
                projectId={project.id}
              >
                Ask about this view
              </AskAiButton>
            </>
          }
        />
      }
    >
      <AnalyticsGate>
        <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <DashCard title="Metrics" padding="sm" className="self-start">
            <fieldset>
              <legend className="sr-only">Metrics to chart</legend>
              <ul className="space-y-px">
                {INSIGHT_METRICS.map((id) => {
                  const m = metric(id);
                  const on = selected.includes(id);
                  const empty = !m || m.points.length === 0;
                  return (
                    <li key={id}>
                      <label
                        className={cn(
                          'flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] text-fg-2 hover:bg-surface-2 hover:text-fg',
                          on && 'text-fg',
                          empty && 'cursor-not-allowed opacity-50',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={empty || (on && selected.length === 1)}
                          onChange={() => toggle(id)}
                          className="size-3.5 accent-[var(--color-accent)]"
                        />
                        <span className="min-w-0 flex-1 truncate">{m?.label ?? id}</span>
                        {empty ? <span className="text-2xs text-fg-4">No data</span> : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <div className="mt-3 border-t border-line pt-3">
              <ToggleGroup
                label="Chart type"
                options={KINDS}
                value={kind}
                onChange={(value) => update('kind', value)}
                size="xs"
              />
            </div>
          </DashCard>
          <div className="min-w-0 space-y-6">
            {groups.map((group) => (
              <MetricTrend
                key={group.join(',')}
                metrics={group}
                kind={kind === 'area' ? 'area' : 'line'}
                height={groups.length > 1 ? 220 : 320}
                {...(group.length > 1
                  ? { title: group.map((id) => metric(id)?.label ?? id).join(' and ') }
                  : {})}
              />
            ))}
            <DailyMetricsTable id="explore-daily" metrics={selected} />
          </div>
        </div>
      </AnalyticsGate>
    </SectionPage>
  );
}
