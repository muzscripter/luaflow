'use client';

import { EVENT_CATEGORIES, type SdkStatusDto } from '@luaflow/contracts';
import Link from 'next/link';
import { ChartSkeleton } from '@/components/analytics/chart-card';
import { KpiCard, KpiRow } from '@/components/analytics/kpi-card';
import { Provenance } from '@/components/analytics/provenance';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format';
import { useSdkStatus } from '@/lib/analytics';

const STAGE: Record<
  SdkStatusDto['stage'],
  { tone: 'ok' | 'warn' | 'danger' | 'idle' | 'accent'; title: string; body: string }
> = {
  no_key: {
    tone: 'idle',
    title: 'No ingest key yet',
    body: 'Create an ingest key and add the SDK to your place to start sending events.',
  },
  waiting_for_first_event: {
    tone: 'accent',
    title: 'Waiting for the first event',
    body: 'The key exists but no event has arrived. Play-test in Studio with the Test key.',
  },
  receiving_test_events: {
    tone: 'accent',
    title: 'Receiving test events',
    body: 'Studio play-tests are arriving. Publish with the Live key to see real players.',
  },
  receiving_events: {
    tone: 'ok',
    title: 'Receiving events',
    body: 'Live servers are sending events.',
  },
  stale: {
    tone: 'warn',
    title: 'No recent events',
    body: 'Live events stopped arriving. Check that servers are running and the key is valid.',
  },
};

const CATEGORY_LABEL: Record<string, string> = {
  session_start: 'Session start',
  session_end: 'Session end',
  design: 'Design',
  progression: 'Progression',
  resource: 'Resource',
  purchase: 'Purchase',
  error: 'Error',
  performance: 'Performance',
  funnel: 'Funnel',
  exposure: 'Exposure',
};

/** SDK setup health: stage, volume, which categories are tracked and why events were refused. */
export function SdkStatusPanel({ projectId }: { projectId: string }) {
  const { org } = useOrg();
  const status = useSdkStatus(org.id, projectId);
  return (
    <QueryState
      query={status}
      loading={<ChartSkeleton height={120} />}
      notFound={NOT_AVAILABLE}
      permission="read analytics"
    >
      {(data) => <SdkStatusView data={data} projectId={projectId} />}
    </QueryState>
  );
}

function SdkStatusView({ data, projectId }: { data: SdkStatusDto; projectId: string }) {
  const { href } = useOrg();
  const stage = STAGE[data.stage];
  const outdated = data.sdkVersion !== null && data.sdkVersion !== data.latestSdkVersion;
  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 rounded-lg bg-surface p-4 hairline shadow-panel sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-medium text-fg">
            <StatusDot tone={stage.tone} pulse={data.stage === 'receiving_events'} />
            {stage.title}
          </h2>
          <p className="mt-1 text-sm text-fg-2">{stage.body}</p>
        </div>
        <Button
          asChild
          size="sm"
          variant={data.stage === 'receiving_events' ? 'secondary' : 'primary'}
        >
          <Link href={href(`/experiences/${projectId}/integration`)}>
            {data.stage === 'no_key' ? 'Set up the SDK' : 'Keys and setup'}
          </Link>
        </Button>
      </section>
      <KpiRow>
        <KpiCard label="Events today (UTC)" value={formatNumber(data.eventsToday)} source="sdk" />
        <KpiCard
          label="Total events sent yesterday"
          value={formatNumber(data.eventsYesterday)}
          source="sdk"
        />
        <KpiCard
          label="SDK version"
          value={data.sdkVersion ?? '—'}
          hint={
            outdated
              ? `Latest is ${data.latestSdkVersion}`
              : data.sdkVersion
                ? 'Up to date'
                : 'Shown after the first batch'
          }
          change={outdated ? 'Update available' : null}
          changeTone="neutral"
        />
        <KpiCard
          label="Last event"
          value={data.lastEventAt ? timeAgo(data.lastEventAt) : 'None yet'}
          hint={
            data.lastTestEventAt ? `Last test event ${timeAgo(data.lastTestEventAt)}` : undefined
          }
        />
      </KpiRow>
      <section>
        <header className="mb-3">
          <h2 className="text-[15px] font-semibold tracking-tight text-fg">Event categories</h2>
          <p className="mt-0.5 text-xs text-fg-3">
            Live events in the last 24 hours, per category.
          </p>
        </header>
        <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-lg bg-line hairline min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          {EVENT_CATEGORIES.map((category) => {
            const row = data.categories.find((c) => c.category === category);
            const tracking = (row?.count ?? 0) > 0;
            return (
              <li key={category} className="bg-surface px-4 py-3">
                <p className="text-xs text-fg-3">{CATEGORY_LABEL[category]}</p>
                <p
                  className={cn(
                    'mt-1 text-lg font-semibold tabular-nums',
                    tracking ? 'text-fg' : 'text-fg-4',
                  )}
                >
                  {formatNumber(row?.count ?? 0)}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-2xs text-fg-3">
                  <StatusDot tone={tracking ? 'ok' : 'idle'} />
                  {tracking
                    ? row?.lastAt
                      ? `Tracking · ${timeAgo(row.lastAt)}`
                      : 'Tracking'
                    : 'Not tracking'}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <header className="mb-3">
          <h2 className="text-[15px] font-semibold tracking-tight text-fg">Rejected events</h2>
          <p className="mt-0.5 text-xs text-fg-3">
            Events the API refused, grouped by reason. One bad event never drops its batch.
          </p>
        </header>
        {data.rejections.length === 0 ? (
          <p className="rounded-lg bg-surface px-4 py-4 text-sm text-fg-3 hairline">
            Nothing rejected. Every event that arrived passed validation.
          </p>
        ) : (
          <div className="relative overflow-x-auto rounded-lg bg-surface hairline">
            <table className="w-full min-w-[520px] text-xs">
              <thead>
                <tr className="text-left text-fg-3">
                  <th className="px-3 py-2 font-normal">Reason</th>
                  <th className="px-3 py-2 text-right font-normal">Count</th>
                  <th className="px-3 py-2 font-normal">Last seen</th>
                  <th className="px-3 py-2 font-normal">Sample</th>
                </tr>
              </thead>
              <tbody>
                {data.rejections.map((r) => (
                  <tr key={r.reason} className="border-t border-line align-top">
                    <td className="px-3 py-2 text-fg">{r.reason}</td>
                    <td className="px-3 py-2 text-right text-fg tabular-nums">
                      {formatNumber(r.count)}
                    </td>
                    <td
                      className="px-3 py-2 whitespace-nowrap text-fg-2"
                      title={formatDateTime(r.lastAt)}
                    >
                      {timeAgo(r.lastAt)}
                    </td>
                    <td className="max-w-72 px-3 py-2">
                      {r.sample ? (
                        <code className="block truncate font-mono text-[11px] text-fg-3">
                          {JSON.stringify(r.sample)}
                        </code>
                      ) : (
                        <span className="text-fg-3">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Provenance
        source="sdk"
        freshAt={data.lastEventAt}
        freshLabel="Last event"
        isDemo={false}
        definition={`First event ${data.firstEventAt ? formatDateTime(data.firstEventAt) : 'not received yet'}. ${data.keys.filter((k) => !k.revokedAt).length} active ingest keys.`}
      />
    </div>
  );
}
