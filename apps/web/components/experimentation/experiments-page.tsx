'use client';

import type { ExperimentDto } from '@luaflow/contracts';
import { FlaskConical, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Skeleton, Tag } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import {
  EXPERIMENT_STATUS,
  EXPERIMENT_STATUSES,
  METRIC,
  useDebounced,
  useExperimentResults,
  useExperiments,
  VERDICT,
  type ExperimentFilter,
} from '@/lib/experimentation';
import { FeatureIntro } from './feature-intro';
import { ExpHeader, StatusChip, TableFrame, td, th } from './parts';
import { ExperimentPreview } from './previews';

const TABS = [
  { value: 'ALL', label: 'All' },
  ...EXPERIMENT_STATUSES.map((status) => ({
    value: status,
    label: EXPERIMENT_STATUS[status].label,
  })),
] as { value: ExperimentFilter; label: string }[];

const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const day = (iso: string | null) => (iso ? shortDate.format(new Date(iso)) : '—');

export function ExperimentsPage() {
  return (
    <Suspense>
      <Experiments />
    </Suspense>
  );
}

function Experiments() {
  const { projectId } = useParams<{ projectId: string }>();
  const { org, href, can } = useOrg();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get('status') ?? 'ALL';
  const status = (TABS.some((t) => t.value === requested) ? requested : 'ALL') as ExperimentFilter;
  const [search, setSearch] = useState('');
  const q = useDebounced(search, 300);
  const experiments = useExperiments(org.id, projectId, status, q);
  const base = href(`/experiences/${projectId}/experiments`);
  const create = can('experiment.manage') ? (
    <Button asChild variant="primary">
      <Link href={`${base}/new`}>
        <Plus aria-hidden />
        Create experiment
      </Link>
    </Button>
  ) : null;
  const firstRun = status === 'ALL' && !q && experiments.data?.length === 0;

  return (
    <>
      <ExpHeader
        projectId={projectId}
        title="Experiments"
        description="Test a change on part of your players and see whether it helps before everyone gets it."
        actions={firstRun ? null : create}
      />
      <PageBody width="wide" className="space-y-4">
        {firstRun ? null : (
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <SegmentedTabs
              tabs={TABS}
              value={status}
              label="Experiment status"
              onChange={(next) =>
                router.replace(next === 'ALL' ? base : `${base}?status=${next}`, { scroll: false })
              }
            />
            <div className="relative md:w-64">
              <label htmlFor="experiment-search" className="sr-only">
                Search experiments
              </label>
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
              />
              <Input
                id="experiment-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name or key"
                className="pl-8"
              />
            </div>
          </div>
        )}
        <QueryState
          query={experiments}
          loading={<Skeleton className="h-64 w-full" />}
          notFound="Experiments aren’t available for this experience yet."
          permission="view experiments"
        >
          {(items) =>
            firstRun ? (
              <FeatureIntro
                title="Welcome to A/B Testing"
                description="Does game difficulty affect playtime? Would a cheaper starter pack sell more? Split your players, give each group a different value, and let the numbers answer."
                bullets={[
                  'Variants are remote config values; the SDK hands each player theirs on join.',
                  'Judge on retention, playtime or Robux per player, with guardrails that warn when something gets worse.',
                  'Results show confidence intervals and only call a winner when the data supports it.',
                ]}
                preview={<ExperimentPreview />}
                primaryAction={
                  create ?? (
                    <p className="text-xs text-fg-3">
                      Your role can view experiments. Ask a developer, analyst or manager to create
                      one.
                    </p>
                  )
                }
                secondaryAction={
                  <Button asChild variant="ghost">
                    <Link href={href(`/experiences/${projectId}/integration`)}>
                      Check SDK setup
                    </Link>
                  </Button>
                }
              />
            ) : items.length === 0 ? (
              <EmptyState icon={FlaskConical} title="No experiments match">
                {q ? `Nothing matches “${q}”.` : 'No experiments have this status.'}
              </EmptyState>
            ) : (
              <>
                <div className="hidden md:block">
                  <ExperimentTable experiments={items} base={base} />
                </div>
                <ExperimentCards experiments={items} base={base} />
              </>
            )
          }
        </QueryState>
      </PageBody>
    </>
  );
}

function ExperimentTable({ experiments, base }: { experiments: ExperimentDto[]; base: string }) {
  const { can } = useOrg();
  return (
    <TableFrame label="Experiments">
      <thead>
        <tr>
          <th className={th}>Name</th>
          <th className={th}>Key</th>
          <th className={th}>Status</th>
          <th className={th}>Target build</th>
          <th className={th}>Start</th>
          <th className={th}>End</th>
          <th className={th}>Audience</th>
          <th className={cn(th, 'text-right')}>Enrollment</th>
          <th className={th}>Primary metric</th>
          <th className={th}>Result</th>
          <th className={cn(th, 'text-right')}>
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {experiments.map((experiment) => {
          const status = EXPERIMENT_STATUS[experiment.status];
          return (
            <tr key={experiment.id} className="border-t border-line hover:bg-surface-2">
              <td className={cn(td, 'max-w-56')}>
                <Link
                  href={`${base}/${experiment.id}`}
                  className="block truncate text-fg hover:underline"
                >
                  {experiment.name}
                </Link>
              </td>
              <td className={cn(td, 'font-mono text-xs text-fg-2')}>{experiment.key}</td>
              <td className={cn(td, 'whitespace-nowrap')}>
                <StatusChip
                  tone={status.tone}
                  label={status.label}
                  pulse={experiment.status === 'RUNNING'}
                />
                {experiment.proposalPending ? <Tag className="ml-1.5">AI draft</Tag> : null}
              </td>
              <td className={cn(td, 'font-mono text-xs text-fg-2')}>
                {experiment.targetBuild ?? 'Any'}
              </td>
              <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                {day(experiment.startedAt ?? experiment.plannedStartAt)}
              </td>
              <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                {day(experiment.endedAt ?? experiment.plannedEndAt)}
              </td>
              <td className={cn(td, 'max-w-40 truncate text-xs text-fg-2')}>
                {experiment.segment?.name ?? 'All players'}
              </td>
              <td className={cn(td, 'text-right text-xs tabular-nums')}>
                {experiment.enrollmentPercent}%
              </td>
              <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                {METRIC[experiment.primaryMetric].label}
              </td>
              <td className={td}>
                <VerdictCell experiment={experiment} />
              </td>
              <td className={cn(td, 'text-right whitespace-nowrap')}>
                {(experiment.status === 'DRAFT' || experiment.status === 'SCHEDULED') &&
                can('experiment.manage') ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`${base}/${experiment.id}?edit=1`}>Edit</Link>
                  </Button>
                ) : null}
                <Button asChild variant="ghost" size="sm">
                  <Link href={`${base}/${experiment.id}`}>Open</Link>
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableFrame>
  );
}

/** Phones get one card per experiment instead of an eleven-column table. */
function ExperimentCards({ experiments, base }: { experiments: ExperimentDto[]; base: string }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface hairline md:hidden">
      {experiments.map((experiment) => {
        const status = EXPERIMENT_STATUS[experiment.status];
        return (
          <li key={experiment.id} className="relative space-y-2 px-4 py-3 hover:bg-surface-2">
            <div className="flex items-start justify-between gap-3">
              <Link
                href={`${base}/${experiment.id}`}
                className="min-w-0 truncate text-sm text-fg after:absolute after:inset-0"
              >
                {experiment.name}
              </Link>
              <span className="flex shrink-0 items-center gap-1.5">
                {experiment.proposalPending ? <Tag>AI draft</Tag> : null}
                <StatusChip
                  tone={status.tone}
                  label={status.label}
                  pulse={experiment.status === 'RUNNING'}
                />
              </span>
            </div>
            <p className="truncate font-mono text-xs text-fg-3">{experiment.key}</p>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-2">
              <span>{experiment.segment?.name ?? 'All players'}</span>
              <span>{experiment.enrollmentPercent}% enrolled</span>
              <span>{METRIC[experiment.primaryMetric].label}</span>
              <span>
                {day(experiment.startedAt ?? experiment.plannedStartAt)} to{' '}
                {day(experiment.endedAt ?? experiment.plannedEndAt)}
              </span>
            </p>
            <VerdictCell experiment={experiment} />
          </li>
        );
      })}
    </ul>
  );
}

/** Results only exist once an experiment has started. */
function VerdictCell({ experiment }: { experiment: ExperimentDto }) {
  const { org } = useOrg();
  const { projectId } = useParams<{ projectId: string }>();
  const started = Boolean(experiment.startedAt) && experiment.status !== 'CANCELED';
  const results = useExperimentResults(
    org.id,
    projectId,
    experiment.id,
    started ? experiment.status : 'DRAFT',
  );
  if (!started) return <span className="text-xs text-fg-3">—</span>;
  if (results.isPending) return <Skeleton className="h-5 w-20" />;
  if (results.isError) return <span className="text-xs text-fg-3">Unavailable</span>;
  const verdict = VERDICT[results.data.verdict];
  return <StatusChip tone={verdict.tone} label={verdict.label} />;
}
