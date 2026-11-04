'use client';

import {
  FunnelDefinitionSchema,
  funnelTrackingLuau,
  funnelTrackingPrompt,
  type FunnelDefinition,
  type FunnelQuery,
  type SavedAnalysisDto,
} from '@luaflow/contracts';
import { Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ChartSkeleton } from '@/components/analytics/chart-card';
import { ControlsRow, DateRangeSelect } from '@/components/analytics/date-range-select';
import { FunnelCohorts } from '@/components/analytics/funnel-cohorts';
import { FunnelDropOff } from '@/components/analytics/funnel-dropoff';
import { FUNNEL_STATE, FunnelStateChip } from '@/components/analytics/funnel-list';
import { FunnelPlacement } from '@/components/analytics/funnel-placement';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { FunnelShell } from '@/components/analytics/funnel-shell';
import { FunnelResult } from '@/components/analytics/funnels-page';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { SplitSelect } from '@/components/analytics/split-select';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { InfoTip } from '@/components/dash/hint';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { timeAgo } from '@/lib/format';
import {
  dayCount,
  defaultRange,
  formatWindow,
  resolveRange,
  useFunnel,
  useFunnelStatuses,
  useSavedAnalyses,
  useSdkStatus,
  type DateRangeState,
} from '@/lib/analytics';

const VIEWS = [
  { value: 'conversion', label: 'Conversion' },
  { value: 'dropoff', label: 'Drop-off' },
  { value: 'cohorts', label: 'Cohorts' },
] as const;
type View = (typeof VIEWS)[number]['value'];
const SPLITS = ['none', 'platform', 'country', 'build'] as const;
type Split = (typeof SPLITS)[number];

/** /funnels/<id>: one saved funnel with its state, conversion, drop-off and cohorts. */
export function FunnelDetailPage({ projectId }: { projectId: string }) {
  const { analysisId } = useParams<{ analysisId: string }>();
  const { org } = useOrg();
  const saved = useSavedAnalyses(org.id, projectId);
  const funnel = saved.data?.find((s) => s.id === analysisId && s.kind === 'FUNNEL');
  const definition = FunnelDefinitionSchema.safeParse(funnel?.definition);

  if (saved.isPending || saved.isError) {
    return (
      <FunnelShell projectId={projectId} nested title="Funnel" description="Loading the funnel…">
        <QueryState
          query={saved}
          loading={<ChartSkeleton height={220} />}
          notFound={NOT_AVAILABLE}
          permission="read analytics"
        >
          {() => null}
        </QueryState>
      </FunnelShell>
    );
  }
  if (!funnel || !definition.success) {
    return (
      <FunnelShell projectId={projectId} nested title="Funnel not found" description="">
        <EmptyState title="This funnel is not here">
          It was deleted, is private to someone else, or belongs to another game.
        </EmptyState>
      </FunnelShell>
    );
  }
  return <FunnelDetail projectId={projectId} funnel={funnel} definition={definition.data} />;
}

function FunnelDetail({
  projectId,
  funnel,
  definition,
}: {
  projectId: string;
  funnel: SavedAnalysisDto;
  definition: FunnelDefinition;
}) {
  const { org, csrfToken, href } = useOrg();
  const statuses = useFunnelStatuses(org.id, projectId);
  const status = statuses.data?.get(funnel.id);
  const sdk = useSdkStatus(org.id, projectId);
  const [view, setView] = useState<View>('conversion');
  const [split, setSplit] = useState<Split>('none');
  const [cohort, setCohort] = useState<'start_day' | 'start_week'>('start_day');
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('14d'));
  const days = resolveRange(range);
  const query: FunnelQuery = {
    definition,
    ...days,
    split: view === 'cohorts' ? cohort : view === 'conversion' ? split : 'none',
  };
  const result = useFunnel(org.id, projectId, csrfToken, query);
  const base = href(`/experiences/${projectId}/funnels`);

  return (
    <FunnelShell
      projectId={projectId}
      nested
      title={funnel.name}
      description={`${definition.steps.length} steps, ${definition.ordered ? 'in order' : 'any order'}, within ${formatWindow(definition.windowHours)} of step 1.`}
      meta={
        <>
          <span className="inline-flex items-center gap-1.5">
            <FunnelStateChip status={status} />
            {status ? (
              <InfoTip title={FUNNEL_STATE[status.state].label}>
                {FUNNEL_STATE[status.state].hint}
              </InfoTip>
            ) : null}
          </span>
          <span>
            {status?.lastEventAt
              ? `Last event ${timeAgo(status.lastEventAt)}`
              : 'No event this week'}
          </span>
          <span>Updated {timeAgo(funnel.updatedAt)}</span>
        </>
      }
      actions={
        <Button asChild variant="secondary">
          <Link href={`${base}/new?saved=${funnel.id}`}>
            <Pencil aria-hidden />
            Edit steps
          </Link>
        </Button>
      }
    >
      {status && status.state !== 'active' ? (
        <CollapsiblePanel
          foldKey={`lf:panel-folded:${org.id}:funnel-tracking`}
          title="Track this funnel in your game"
          description={
            status.state === 'created'
              ? 'No live event has reached any step yet.'
              : 'Some steps are not receiving events yet.'
          }
        >
          <FunnelPlacement
            projectId={projectId}
            luau={funnelTrackingLuau(funnel.name, definition)}
            prompt={funnelTrackingPrompt(funnel.name, projectId, definition)}
          />
        </CollapsiblePanel>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SegmentedTabs tabs={VIEWS} value={view} onChange={setView} label="Funnel view" />
        <ControlsRow>
          <DateRangeSelect value={range} onChange={setRange} />
          {view === 'conversion' ? (
            <SplitSelect value={split} options={SPLITS} onChange={setSplit} />
          ) : null}
          {view === 'cohorts' ? (
            <SegmentedTabs
              tabs={[
                { value: 'start_day', label: 'By day' },
                { value: 'start_week', label: 'By week' },
              ]}
              value={cohort}
              onChange={setCohort}
              label="Cohort size"
            />
          ) : null}
        </ControlsRow>
      </div>
      <QueryState
        query={result}
        loading={
          <div role="status" aria-live="polite" className="space-y-3">
            <p className="text-sm text-fg-2">Running the funnel…</p>
            <ChartSkeleton height={220} />
          </div>
        }
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(data) =>
          view === 'dropoff' ? (
            <FunnelDropOff
              projectId={projectId}
              funnelName={funnel.name}
              definition={definition}
              data={data}
              rangeDays={dayCount(days)}
            />
          ) : view === 'cohorts' ? (
            <FunnelCohorts data={data} />
          ) : (
            <FunnelResult
              data={data}
              windowHours={definition.windowHours}
              projectId={projectId}
              sdk={sdk.data}
              sdkPending={sdk.isPending}
              integrationHref={href(`/experiences/${projectId}/integration`)}
            />
          )
        }
      </QueryState>
    </FunnelShell>
  );
}
