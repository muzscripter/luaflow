'use client';

import type { AnomalyDto, MetricDefinitionDto } from '@luaflow/contracts';
import { ArrowDownRight, ArrowUpRight, Radar } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ChartSkeleton } from '@/components/analytics/chart-card';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { PillGroup } from '@/components/analytics/pill-group';
import { SourceBadge } from '@/components/analytics/provenance';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { errorText } from '@/components/analytics/dialog';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { formatValue } from '@/lib/chart';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import {
  anomalyWindow,
  bucketLabel,
  exploreHref,
  formatMetricValue,
  useAnomalies,
  useMetricCatalog,
  useUpdateAnomaly,
} from '@/lib/analytics';

type Status = AnomalyDto['status'] | 'ALL';

const STATUS_LABEL: Record<AnomalyDto['status'], string> = {
  OPEN: 'Open',
  ACKNOWLEDGED: 'Acknowledged',
  RESOLVED: 'Resolved',
};

/** Days where a metric moved far from what its recent history predicted. */
export function AnomaliesPage({ projectId }: { orgSlug: string; projectId: string }) {
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Anomalies"
      info="ShipLua compares each day of every tracked metric with what its recent history predicted, and lists the days that moved much more than usual. A move lines up in time with a change; it does not prove a cause."
    >
      <AnomalyList projectId={projectId} />
    </AnalyticsPageShell>
  );
}

/** The detected anomalies with a status filter, for any page that shows them. */
export function AnomalyList({ projectId }: { projectId: string }) {
  const { org } = useOrg();
  const anomalies = useAnomalies(org.id, projectId);
  const catalog = useMetricCatalog(org.id, projectId);
  const [status, setStatus] = useState<Status>('OPEN');
  return (
    <QueryState
      query={anomalies}
      loading={<ChartSkeleton height={180} />}
      notFound={NOT_AVAILABLE}
      permission="read analytics"
    >
      {(items) => {
        const count = (s: AnomalyDto['status']) => items.filter((a) => a.status === s).length;
        const shown = items
          .filter((a) => status === 'ALL' || a.status === status)
          .sort((a, b) => (a.day === b.day ? b.score - a.score : a.day < b.day ? 1 : -1));
        return (
          <div className="space-y-4">
            {items.length === 0 ? null : (
              <PillGroup
                label="Anomaly status"
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'OPEN', label: 'Open', count: count('OPEN') },
                  { value: 'ACKNOWLEDGED', label: 'Acknowledged', count: count('ACKNOWLEDGED') },
                  { value: 'RESOLVED', label: 'Resolved', count: count('RESOLVED') },
                  { value: 'ALL', label: 'All', count: items.length },
                ]}
              />
            )}
            {shown.length === 0 ? (
              <EmptyState
                icon={Radar}
                title={items.length === 0 ? 'No anomalies found yet' : 'Nothing here'}
              >
                {items.length === 0
                  ? 'ShipLua checks every metric once a day. Unusual days show up here with a link to explore them.'
                  : status === 'OPEN'
                    ? 'Every anomaly has been looked at.'
                    : 'No anomalies with this status.'}
              </EmptyState>
            ) : (
              <ul className="overflow-hidden rounded-lg bg-surface hairline">
                {shown.map((anomaly) => (
                  <AnomalyRow
                    key={anomaly.id}
                    anomaly={anomaly}
                    projectId={projectId}
                    metric={catalog.data?.find((m) => m.id === anomaly.metric)}
                  />
                ))}
              </ul>
            )}
          </div>
        );
      }}
    </QueryState>
  );
}

function AnomalyRow({
  anomaly,
  projectId,
  metric,
}: {
  anomaly: AnomalyDto;
  projectId: string;
  metric: MetricDefinitionDto | undefined;
}) {
  const { org, csrfToken, can, href } = useOrg();
  const toast = useToast();
  const update = useUpdateAnomaly(org.id, projectId, csrfToken);
  const fmt = (v: number) => (metric ? formatMetricValue(metric.unit, v) : formatValue(v));
  const around = anomalyWindow(anomaly.day);
  const Arrow = anomaly.direction === 'up' ? ArrowUpRight : ArrowDownRight;
  const tone =
    anomaly.impact === 'good' ? 'text-ok' : anomaly.impact === 'bad' ? 'text-danger' : 'text-fg-2';
  const change =
    anomaly.expected !== 0
      ? `${anomaly.value > anomaly.expected ? '+' : '−'}${Math.abs(Math.round(((anomaly.value - anomaly.expected) / anomaly.expected) * 100))}%`
      : null;

  function setStatus(status: AnomalyDto['status']) {
    update.mutate(
      { id: anomaly.id, status },
      {
        onError: (error) =>
          toast({ title: 'The anomaly was not updated', description: errorText(error) }),
      },
    );
  }

  return (
    <li className="relative flex flex-col gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-surface-2 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          className={cn(
            'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-3 hairline',
            tone,
          )}
        >
          <Arrow aria-hidden className="size-4" />
          <span className="sr-only">
            {anomaly.direction === 'up' ? 'Up' : 'Down'},{' '}
            {anomaly.impact === 'good'
              ? 'good for the game'
              : anomaly.impact === 'bad'
                ? 'bad for the game'
                : 'neutral'}
          </span>
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href={exploreHref(href(`/experiences/${projectId}`), {
                metric: anomaly.metric,
                ...around,
              })}
              className="text-fg after:absolute after:inset-0 hover:underline"
            >
              {anomaly.label}
            </Link>
            <span className="text-xs text-fg-3">{bucketLabel(anomaly.day, 'day')} (UTC)</span>
            <SourceBadge source={anomaly.source} />
          </p>
          <p className="mt-0.5 text-xs text-fg-2 tabular-nums">
            <span className={cn('font-medium', tone)}>{fmt(anomaly.value)}</span> against an
            expected {fmt(anomaly.expected)}
            {change ? ` (${change})` : ''} · score {anomaly.score.toFixed(1)}
          </p>
          <p className="mt-0.5 text-2xs text-fg-3" title={formatDateTime(anomaly.detectedAt)}>
            Found {timeAgo(anomaly.detectedAt)} · {STATUS_LABEL[anomaly.status]}
          </p>
        </div>
      </div>
      {can('analytics.save') ? (
        <div className="relative z-10 flex shrink-0 gap-2 pl-10 sm:pl-0">
          {anomaly.status === 'OPEN' ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={update.isPending}
              onClick={() => setStatus('ACKNOWLEDGED')}
            >
              Acknowledge
            </Button>
          ) : null}
          {anomaly.status !== 'RESOLVED' ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={update.isPending}
              onClick={() => setStatus('RESOLVED')}
            >
              Resolve
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              disabled={update.isPending}
              onClick={() => setStatus('OPEN')}
            >
              Reopen
            </Button>
          )}
        </div>
      ) : null}
    </li>
  );
}
