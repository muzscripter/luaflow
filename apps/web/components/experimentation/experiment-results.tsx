'use client';

import type { ExperimentDto, ExperimentResultsDto } from '@luaflow/contracts';
import { AlertTriangle } from 'lucide-react';
import { useParams } from 'next/navigation';
import { DemoDataBadge } from '@/components/states';
import { Panel, Skeleton, Tag } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format';
import {
  formatLift,
  formatMetric,
  formatPValue,
  METRIC,
  sampleProgress,
  useExperimentResults,
  VERDICT,
} from '@/lib/experimentation';
import { useOrg } from '@/components/app/org-context';
import { readApiError, StatusChip } from './parts';

type VariantResult = ExperimentResultsDto['variants'][number];

/** Places an interval on a shared scale, in percent of the track width. */
function scale(min: number, max: number) {
  const span = max - min || 1;
  return (value: number) => `${((value - min) / span) * 100}%`;
}

function Interval({
  ci,
  point,
  at,
  tone = 'idle',
  zero,
}: {
  ci: [number, number] | null;
  point: number | null;
  at: (value: number) => string;
  tone?: 'idle' | 'ok' | 'danger';
  zero?: number;
}) {
  const bar = { idle: 'bg-fg-3', ok: 'bg-ok', danger: 'bg-danger' }[tone];
  return (
    <div aria-hidden className="relative h-4 min-w-24 flex-1">
      <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
      {zero !== undefined ? (
        <div className="absolute top-0 h-4 w-px bg-fg-4" style={{ left: at(zero) }} />
      ) : null}
      {ci ? (
        <div
          className={cn('absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full opacity-60', bar)}
          style={{ left: at(ci[0]), width: `calc(${at(ci[1])} - ${at(ci[0])})` }}
        />
      ) : null}
      {point !== null ? (
        <div
          className={cn(
            'absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full',
            bar,
          )}
          style={{ left: at(point) }}
        />
      ) : null}
    </div>
  );
}

export function ExperimentResults({ experiment }: { experiment: ExperimentDto }) {
  const { org } = useOrg();
  const { projectId } = useParams<{ projectId: string }>();
  const results = useExperimentResults(org.id, projectId, experiment.id, experiment.status);

  if (experiment.status === 'DRAFT' || experiment.status === 'SCHEDULED') {
    return (
      <Panel title="Results">
        <p className="text-sm text-fg-3">
          Results appear here once the experiment starts and players are enrolled.
        </p>
      </Panel>
    );
  }
  if (results.isPending) {
    return (
      <Panel title="Results">
        <Skeleton className="h-48 w-full" />
      </Panel>
    );
  }
  if (results.isError) {
    return (
      <Panel title="Results">
        <p className="text-sm text-fg-3">
          {readApiError(results.error, 'Results could not be loaded.').message}
        </p>
      </Panel>
    );
  }
  return <ResultsView experiment={experiment} data={results.data} />;
}

export function ResultsView({
  experiment,
  data,
}: {
  experiment: Pick<ExperimentDto, 'status' | 'guardrailMetrics'>;
  data: ExperimentResultsDto;
}) {
  const verdict = VERDICT[data.verdict];
  const metric = METRIC[data.primaryMetric];
  const control = data.variants.find((v) => v.isControl);
  const means = data.variants.flatMap((v) =>
    v.primary.ci ? v.primary.ci : v.primary.mean !== null ? [v.primary.mean] : [],
  );
  const low = means.length ? Math.min(...means) : 0;
  const high = means.length ? Math.max(...means) : 1;
  const pad = (high - low) * 0.15 || Math.abs(high) * 0.1 || 1;
  const meanAt = scale(low - pad, high + pad);
  const lifts = data.variants.flatMap((v) => v.liftCi ?? []);
  const reach = Math.max(0.01, ...lifts.map(Math.abs));
  const liftAt = scale(-reach, reach);

  return (
    <Panel
      title="Results"
      description={`${metric.label} · updated ${timeAgo(data.computedAt)}`}
      actions={data.isDemo ? <DemoDataBadge label="Demo data" /> : null}
    >
      <div className="space-y-5">
        {data.srm.mismatch ? (
          <div
            role="alert"
            className="flex gap-3 rounded-md border border-status-warn/30 bg-status-warn/[0.06] px-3 py-2.5 text-sm"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-warn" aria-hidden />
            <p className="text-fg">
              Players are not split the way you planned
              {data.srm.pValue !== null ? ` (p = ${formatPValue(data.srm.pValue)})` : ''}. Something
              may be enrolling or logging exposures unevenly, so treat these results with caution
              until you find the cause.
            </p>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <StatusChip tone={verdict.tone} label={verdict.label} />
          <p className="text-sm leading-6 text-fg-2">{data.summary}</p>
        </div>

        {data.caveats.length > 0 ? (
          <div className="rounded-md bg-bg-subtle px-3 py-2.5 hairline">
            <h3 className="text-xs font-medium text-fg-2">Before you trust this result</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-6 text-fg-2">
              {data.caveats.map((caveat) => (
                <li key={caveat}>{caveat}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {data.suggestedDecision ? (
          <p className="text-sm leading-6 text-fg-2">
            <span className="font-medium text-fg">What the numbers support: </span>
            {data.suggestedDecision.reason} You make the call below.
          </p>
        ) : null}

        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <caption className="sr-only">{metric.label} by variant</caption>
            <thead className="text-xs text-fg-3">
              <tr>
                <th className="py-1.5 pr-3 font-normal">Variant</th>
                <th className="py-1.5 pr-3 text-right font-normal">Players</th>
                <th className="py-1.5 pr-3 font-normal">{metric.label} (95% interval)</th>
                <th className="py-1.5 pr-3 font-normal">Change vs control</th>
                <th className="py-1.5 text-right font-normal">p-value</th>
              </tr>
            </thead>
            <tbody>
              {data.variants.map((v) => (
                <VariantRow
                  key={v.key}
                  variant={v}
                  metric={data.primaryMetric}
                  meanAt={meanAt}
                  liftAt={liftAt}
                  verdict={data.verdict}
                />
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-2xs text-fg-3">
            Bars show the 95% interval: the range the true value likely falls in. Overlapping bars
            mean the difference may be chance.
          </p>
        </div>

        {data.requiredPerVariant ? (
          <section aria-label="Sample size">
            <h3 className="text-xs font-medium text-fg-2">Sample size</h3>
            <p className="mt-0.5 text-xs text-fg-3">
              {formatNumber(data.requiredPerVariant)} players per variant are needed to detect the
              planned change reliably.
            </p>
            <ul className="mt-3 space-y-2">
              {data.variants.map((v) => {
                const progress = sampleProgress(v.users, data.requiredPerVariant) ?? 0;
                return (
                  <li key={v.key} className="flex items-center gap-3 text-xs">
                    <span className="w-24 truncate text-fg-2">{v.name}</span>
                    <div
                      role="progressbar"
                      aria-label={`${v.name} sample`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress * 100)}
                      className="h-1.5 flex-1 rounded-full bg-surface-3"
                    >
                      <div
                        className={cn('h-1.5 rounded-full', progress >= 1 ? 'bg-ok' : 'bg-accent')}
                        style={{ width: `${progress * 100}%` }}
                      />
                    </div>
                    <span className="w-28 text-right text-fg-3 tabular-nums">
                      {formatNumber(v.users)} / {formatNumber(data.requiredPerVariant ?? 0)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {experiment.guardrailMetrics.length && control ? (
          <section aria-label="Guardrails">
            <h3 className="text-xs font-medium text-fg-2">Guardrails</h3>
            <div className="relative mt-2 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs text-fg-3">
                  <tr>
                    <th className="py-1.5 pr-3 font-normal">Metric</th>
                    <th className="py-1.5 pr-3 font-normal">Variant</th>
                    <th className="py-1.5 pr-3 text-right font-normal">Value</th>
                    <th className="py-1.5 pr-3 text-right font-normal">Change</th>
                    <th className="py-1.5 pr-3 text-right font-normal">p-value</th>
                    <th className="py-1.5 font-normal">
                      <span className="sr-only">Status</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.variants
                    .filter((v) => !v.isControl)
                    .flatMap((v) =>
                      v.guardrails.map((g) => (
                        <tr key={`${v.key}-${g.metric}`} className="border-t border-line">
                          <td className="py-2 pr-3 text-fg-2">{METRIC[g.metric].label}</td>
                          <td className="py-2 pr-3 text-fg">{v.name}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            {formatMetric(g.metric, g.estimate.mean)}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            {formatLift(g.lift)}
                          </td>
                          <td className="py-2 pr-3 text-right text-fg-2 tabular-nums">
                            {formatPValue(g.pValue)}
                          </td>
                          <td className="py-2">
                            {g.harmed ? (
                              <StatusChip tone="danger" label="Worse than control" />
                            ) : (
                              <span className="text-xs text-fg-3">No harm detected</span>
                            )}
                          </td>
                        </tr>
                      )),
                    )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
        <p className="text-2xs text-fg-3">Computed {formatDateTime(data.computedAt)}.</p>
      </div>
    </Panel>
  );
}

function VariantRow({
  variant,
  metric,
  meanAt,
  liftAt,
  verdict,
}: {
  variant: VariantResult;
  metric: ExperimentResultsDto['primaryMetric'];
  meanAt: (value: number) => string;
  liftAt: (value: number) => string;
  verdict: ExperimentResultsDto['verdict'];
}) {
  // Colour a lift only when the verdict itself claims a difference.
  const tone =
    variant.isControl || variant.lift === null
      ? 'idle'
      : verdict === 'variant_better' && variant.lift > 0
        ? 'ok'
        : verdict === 'variant_worse' && variant.lift < 0
          ? 'danger'
          : 'idle';
  return (
    <tr className="border-t border-line align-middle">
      <td className="py-2.5 pr-3">
        <span className="flex items-center gap-2 text-fg">
          {variant.name}
          {variant.isControl ? <Tag>Control</Tag> : null}
        </span>
        <span className="text-2xs text-fg-3 tabular-nums">
          {formatNumber(variant.exposed)} exposed
        </span>
      </td>
      <td className="py-2.5 pr-3 text-right tabular-nums">{formatNumber(variant.users)}</td>
      <td className="py-2.5 pr-3">
        <div className="flex items-center gap-3">
          <span className="w-16 shrink-0 tabular-nums">
            {formatMetric(metric, variant.primary.mean)}
          </span>
          <Interval ci={variant.primary.ci} point={variant.primary.mean} at={meanAt} />
        </div>
      </td>
      <td className="py-2.5 pr-3">
        {variant.isControl ? (
          <span className="text-xs text-fg-3">Baseline</span>
        ) : (
          <div className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-xs tabular-nums">
              <span
                className={cn(
                  tone === 'ok' && 'text-ok',
                  tone === 'danger' && 'text-danger',
                  'text-sm',
                )}
              >
                {formatLift(variant.lift)}
              </span>
              {variant.liftCi ? (
                <span className="block text-2xs text-fg-3">
                  {formatLift(variant.liftCi[0])} to {formatLift(variant.liftCi[1])}
                </span>
              ) : null}
            </span>
            <Interval ci={variant.liftCi} point={variant.lift} at={liftAt} tone={tone} zero={0} />
          </div>
        )}
      </td>
      <td className="py-2.5 text-right text-fg-2 tabular-nums">
        {variant.isControl ? '—' : formatPValue(variant.pValue)}
      </td>
    </tr>
  );
}
