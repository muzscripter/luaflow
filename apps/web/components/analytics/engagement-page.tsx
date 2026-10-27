'use client';

import {
  EVENT_CATEGORIES,
  type EventCategory,
  type RetentionQuery,
  type RetentionResultDto,
} from '@luaflow/contracts';
import { useDeferredValue, useId, useState } from 'react';
import { AnalyticsTabs, useAnalyticsTab } from '@/components/analytics/analytics-tabs';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import { CohortTable } from '@/components/analytics/cohort-table';
import { ControlsPanel } from '@/components/analytics/controls-panel';
import {
  ControlField,
  ControlsRow,
  DateRangeSelect,
} from '@/components/analytics/date-range-select';
import { AnalyticsEmpty } from '@/components/analytics/empty-reason';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { PillGroup } from '@/components/analytics/pill-group';
import { Provenance, SourceBadge } from '@/components/analytics/provenance';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { ChartTable, TimeChart } from '@/components/analytics/time-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Input, Select } from '@/components/ui/field';
import {
  SINGLE_COLOR,
  defaultRange,
  formatMetricValue,
  formatPercent,
  resolveRange,
  useRetention,
  type ChartData,
  type DateRangeState,
} from '@/lib/analytics';

const TABS = [
  { value: 'retention', label: 'Retention' },
  { value: 'cohorts', label: 'Cohorts' },
] as const;

const RETENTION_DAYS = [1, 3, 7, 14, 30];
const COHORT_DAYS = [1, 2, 3, 4, 5, 6, 7, 14, 30];

type CohortMetric = RetentionQuery['metric'];
const COHORT_METRICS: { value: CohortMetric; label: string }[] = [
  { value: 'retention', label: 'Retention' },
  { value: 'revenue_per_user', label: 'Revenue per user' },
  { value: 'playtime_per_user', label: 'Playtime per user' },
];
const METRIC_UNIT = {
  retention: 'share',
  revenue_per_user: 'robux',
  playtime_per_user: 'seconds',
} as const;

const MODES = [
  { value: 'classic', label: 'Classic' },
  { value: 'rolling', label: 'Rolling' },
] as const;

/** Who comes back: average retention by day after first play, and the cohort grid. */
export function EngagementPage({ projectId }: { orgSlug: string; projectId: string }) {
  const { href } = useOrg();
  const tab = useAnalyticsTab(TABS);
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Engagement"
      info="Retention from ShipLua SDK sessions: of the players who first played on a UTC day, the share who came back on day N. Classic counts a return exactly on day N; rolling counts day N or later. Roblox’s own D1/D7/D30 are shown alongside to cross-check."
      tabs={
        <AnalyticsTabs
          tabs={TABS}
          active={tab}
          base={href(`/experiences/${projectId}/engagement`)}
          label="Engagement"
        />
      }
    >
      {tab === 'retention' ? (
        <Retention projectId={projectId} />
      ) : (
        <Cohorts projectId={projectId} />
      )}
    </AnalyticsPageShell>
  );
}

interface Trigger {
  enabled: boolean;
  category: EventCategory;
  name: string;
}

function TriggerControls({ value, onChange }: { value: Trigger; onChange: (t: Trigger) => void }) {
  const id = useId();
  return (
    <div className="space-y-3">
      <label className="flex cursor-pointer items-center gap-2 text-xs text-fg-2">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(event) => onChange({ ...value, enabled: event.target.checked })}
          className="size-4 accent-[var(--color-accent)]"
        />
        Count a return only when the player sends a specific event
      </label>
      {value.enabled ? (
        <div className="flex flex-wrap items-end gap-3 [&_input]:h-8 [&_input]:text-xs [&_select]:h-8 [&_select]:text-xs">
          <ControlField label="Return event category" htmlFor={`${id}-cat`} className="w-40">
            <Select
              id={`${id}-cat`}
              value={value.category}
              onChange={(event) =>
                onChange({ ...value, category: event.target.value as EventCategory })
              }
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </ControlField>
          <ControlField label="Return event name" htmlFor={`${id}-name`} className="w-52">
            <Input
              id={`${id}-name`}
              value={value.name}
              maxLength={160}
              placeholder="Round:Start"
              onChange={(event) => onChange({ ...value, name: event.target.value })}
            />
          </ControlField>
        </div>
      ) : (
        <p className="text-xs text-fg-3">Start: first session. Return: any later session.</p>
      )}
    </div>
  );
}

function useRetentionControls(initialDays: number[]) {
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('30d'));
  const [rolling, setRolling] = useState(false);
  const [trigger, setTrigger] = useState<Trigger>({ enabled: false, category: 'design', name: '' });
  const name = useDeferredValue(trigger.name.trim());
  const query = (metric: CohortMetric): RetentionQuery => ({
    ...resolveRange(range),
    days: initialDays,
    rolling,
    metric,
    ...(trigger.enabled && name ? { returnEvent: { category: trigger.category, name } } : {}),
  });
  return { range, setRange, rolling, setRolling, trigger, setTrigger, query };
}

function Retention({ projectId }: { projectId: string }) {
  const { org, csrfToken } = useOrg();
  const c = useRetentionControls(RETENTION_DAYS);
  const result = useRetention(org.id, projectId, csrfToken, c.query('retention'));
  return (
    <div className="space-y-4">
      <ControlsRow>
        <DateRangeSelect value={c.range} onChange={c.setRange} allowToday={false} />
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-fg-2">Counting</span>
          <PillGroup
            label="Counting"
            options={MODES}
            value={c.rolling ? 'rolling' : 'classic'}
            onChange={(v) => c.setRolling(v === 'rolling')}
          />
        </div>
      </ControlsRow>
      <ControlsPanel
        sections={[
          {
            id: 'triggers',
            title: 'Triggers',
            count: c.trigger.enabled ? 1 : 0,
            content: <TriggerControls value={c.trigger} onChange={c.setTrigger} />,
          },
        ]}
      />
      <QueryState
        query={result}
        loading={<ChartSkeleton height={220} />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(data) =>
          data.cohorts.length === 0 ? (
            <AnalyticsEmpty reason="no_events" projectId={projectId} />
          ) : (
            <RetentionView data={data} rolling={c.rolling} />
          )
        }
      </QueryState>
    </div>
  );
}

function RetentionView({ data, rolling }: { data: RetentionResultDto; rolling: boolean }) {
  const chart: ChartData = {
    labels: data.days.map((d) => `Day ${d}`),
    tentative: data.days.map(() => false),
    series: [
      {
        key: 'average',
        label: rolling ? 'Rolling retention' : 'Retention',
        color: SINGLE_COLOR,
        values: data.average,
        total: null,
      },
    ],
  };
  const players = data.cohorts.reduce((sum, cohort) => sum + cohort.size, 0);
  const at = (day: number) => {
    const index = data.days.indexOf(day);
    return index >= 0 ? (data.average[index] ?? null) : null;
  };
  return (
    <div className="space-y-4">
      <ChartCard
        title={`Average ${rolling ? 'rolling ' : ''}retention by day`}
        totalLabel="New players"
        total={players.toLocaleString('en')}
        table={<ChartTable data={chart} unit="share" />}
        footer={
          <Provenance
            source="sdk"
            isDemo={data.meta.isDemo}
            definition="Size-weighted average across cohorts that have reached each day."
            notes={data.meta.notes}
          />
        }
      >
        <TimeChart
          data={chart}
          unit="share"
          kind="line"
          height={220}
          label="Average retention by day"
        />
      </ChartCard>
      <section aria-label="Cross-check with Roblox" className="rounded-lg bg-surface p-4 hairline">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-medium">
          Cross-check with Roblox <SourceBadge source="roblox" />
        </h2>
        {data.roblox ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ['D1', 1, data.roblox.d1],
                ['D7', 7, data.roblox.d7],
                ['D30', 30, data.roblox.d30],
              ] as const
            ).map(([label, day, roblox]) => (
              <li
                key={label}
                className="flex items-baseline gap-2 rounded-md bg-surface-2 px-3 py-1.5 text-xs hairline"
              >
                <span className="font-medium text-fg">{label}</span>
                <span className="text-fg-2 tabular-nums">
                  Roblox {roblox === null ? '—' : formatPercent(roblox)}
                </span>
                <span className="text-fg-3 tabular-nums">
                  ShipLua {formatMetricValue('share', at(day))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-fg-3">
            Roblox’s ForwardD1/D7/D30 retention isn’t available for this range. Connect Roblox on
            Integrations to compare.
          </p>
        )}
        <p className="mt-2 text-2xs text-fg-3">
          Roblox counts every visitor and ShipLua counts players the SDK saw, so small differences
          are normal. A big gap usually means the SDK is not in every place.
        </p>
      </section>
    </div>
  );
}

function Cohorts({ projectId }: { projectId: string }) {
  const { org, csrfToken } = useOrg();
  const id = useId();
  const c = useRetentionControls(COHORT_DAYS);
  const [metric, setMetric] = useState<CohortMetric>('retention');
  const result = useRetention(org.id, projectId, csrfToken, c.query(metric));
  const unit = METRIC_UNIT[metric];
  return (
    <div className="space-y-4">
      <ControlsRow>
        <DateRangeSelect value={c.range} onChange={c.setRange} allowToday={false} />
        <ControlField label="Metric" htmlFor={`${id}-metric`} className="w-44">
          <Select
            id={`${id}-metric`}
            value={metric}
            onChange={(event) => setMetric(event.target.value as CohortMetric)}
          >
            {COHORT_METRICS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </ControlField>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-fg-2">Counting</span>
          <PillGroup
            label="Counting"
            options={MODES}
            value={c.rolling ? 'rolling' : 'classic'}
            onChange={(v) => c.setRolling(v === 'rolling')}
          />
        </div>
      </ControlsRow>
      <ControlsPanel
        sections={[
          {
            id: 'triggers',
            title: 'Triggers',
            count: c.trigger.enabled ? 1 : 0,
            content: <TriggerControls value={c.trigger} onChange={c.setTrigger} />,
          },
        ]}
      />
      <QueryState
        query={result}
        loading={<ChartSkeleton height={260} />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(data) =>
          data.cohorts.length === 0 ? (
            <AnalyticsEmpty reason="no_events" projectId={projectId} />
          ) : (
            <div className="space-y-3">
              <CohortTable
                days={data.days}
                cohorts={data.cohorts}
                average={data.average}
                format={(v) => formatMetricValue(unit, v)}
                caption={`${COHORT_METRICS.find((m) => m.value === data.metric)?.label} by cohort day`}
              />
              <Provenance
                source="sdk"
                isDemo={data.meta.isDemo}
                definition={
                  metric === 'retention'
                    ? `Share of each day’s new players who returned ${c.rolling ? 'on or after' : 'exactly on'} day N.`
                    : metric === 'revenue_per_user'
                      ? 'Robux spent per new player, cumulative up to day N.'
                      : 'Playtime per new player, cumulative up to day N.'
                }
                notes={data.meta.notes}
              />
            </div>
          )
        }
      </QueryState>
    </div>
  );
}
