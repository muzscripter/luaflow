'use client';

import {
  EVENT_CATEGORIES,
  FunnelDefinitionSchema,
  type EventCategory,
  type FunnelDefinition,
  type FunnelQuery,
  type FunnelResultDto,
} from '@luaflow/contracts';
import { ArrowDown, ArrowUp, Bookmark, Filter, Loader2, Play, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import { FunnelAssistantPanel } from '@/components/analytics/funnel-assistant';
import {
  ControlField,
  ControlsRow,
  DateRangeSelect,
} from '@/components/analytics/date-range-select';
import { SaveDialog } from '@/components/analytics/dialog';
import { FeatureIntro } from '@/components/analytics/feature-intro';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { Provenance } from '@/components/analytics/provenance';
import { SplitSelect } from '@/components/analytics/split-select';
import { useOrg } from '@/components/app/org-context';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { isApiError } from '@/lib/queries';
import {
  biggestDrop,
  defaultRange,
  formatDuration,
  formatPercent,
  formatWindow,
  funnelRunMessage,
  isValidStepName,
  resolveRange,
  useFunnel,
  useSaveAnalysis,
  useSavedAnalyses,
  type DateRangeState,
} from '@/lib/analytics';

interface Step {
  key: number;
  category: EventCategory;
  name: string;
  label: string;
}

const WINDOWS = [1, 6, 24, 72, 168, 720];
const FUNNEL_SPLITS = ['none', 'platform', 'country', 'build'] as const;
type FunnelSplit = (typeof FUNNEL_SPLITS)[number];

let nextKey = 1;
const newStep = (category: EventCategory = 'design', name = ''): Step => ({
  key: nextKey++,
  category,
  name,
  label: '',
});

/** Where players drop out between events, step by step. */
export function FunnelsPage({ projectId }: { orgSlug: string; projectId: string }) {
  const { org } = useOrg();
  const saved = useSavedAnalyses(org.id, projectId);
  const [building, setBuilding] = useState(false);
  const savedFunnels = (saved.data ?? []).filter((s) => s.kind === 'FUNNEL');
  const showIntro = !building && saved.isSuccess && savedFunnels.length === 0;
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Funnels"
      info="A funnel counts players who send each event in turn within a time window, from ShipLua SDK events. Conversion is the share of players from step 1 who reach each step."
    >
      {saved.isPending ? (
        <ChartSkeleton height={220} />
      ) : showIntro ? (
        <FunnelIntro projectId={projectId} onStart={() => setBuilding(true)} />
      ) : (
        <FunnelBuilder projectId={projectId} />
      )}
    </AnalyticsPageShell>
  );
}

function FunnelIntro({ projectId, onStart }: { projectId: string; onStart: () => void }) {
  const { href } = useOrg();
  const preview = [
    ['Tutorial:Start', 100],
    ['Tutorial:Complete', 72],
    ['Shop:Open', 41],
    ['Purchase:Any', 9],
  ] as const;
  return (
    <FeatureIntro
      title="See where players drop out"
      description="Pick two to ten events, like starting the tutorial, opening the shop and buying. ShipLua shows how many players reach each step and how long it takes them."
      primaryAction={
        <Button variant="primary" onClick={onStart}>
          <Filter aria-hidden />
          Build a funnel
        </Button>
      }
      secondaryAction={
        <Button asChild variant="ghost">
          <Link href={href(`/experiences/${projectId}/realtime?tab=events`)}>
            See which events arrive
          </Link>
        </Button>
      }
      preview={
        <div className="space-y-2.5">
          {preview.map(([name, pct]) => (
            <div key={name}>
              <div className="flex justify-between text-2xs text-fg-3">
                <span className="font-mono">{name}</span>
                <span className="tabular-nums">{pct}%</span>
              </div>
              <div className="mt-1 h-2 rounded-sm bg-surface-3">
                <div className="h-2 rounded-sm bg-accent" style={{ width: `${pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      }
      bullets={[
        'Ordered or any-order steps, within a window from 1 hour to 30 days',
        'Split by platform, country or build to compare who converts',
        'Median time between steps shows where players hesitate',
        'Describe a funnel to get Luau you can paste. Nothing is added to the live game until you put it there.',
      ]}
    />
  );
}

function FunnelBuilder({ projectId }: { projectId: string }) {
  const { org, csrfToken, can } = useOrg();
  const id = useId();
  const toast = useToast();
  const saved = useSavedAnalyses(org.id, projectId);
  const save = useSaveAnalysis(org.id, projectId, csrfToken);
  const [steps, setSteps] = useState<Step[]>(() => [
    newStep('progression', 'Tutorial:Start'),
    newStep('progression', 'Tutorial:Complete'),
  ]);
  const [windowHours, setWindowHours] = useState(24);
  const [ordered, setOrdered] = useState(true);
  const [split, setSplit] = useState<FunnelSplit>('none');
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('14d'));
  const [submitted, setSubmitted] = useState<FunnelQuery | null>(null);
  const [runToken, setRunToken] = useState(0);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const result = useFunnel(org.id, projectId, csrfToken, submitted, runToken);
  const running = submitted !== null && (result.isPending || result.isFetching);
  const savedFunnels = (saved.data ?? []).filter((s) => s.kind === 'FUNNEL');

  const update = (key: number, patch: Partial<Step>) =>
    setSteps((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const move = (index: number, by: number) =>
    setSteps((list) => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      if (item) next.splice(index + by, 0, item);
      return next;
    });

  function definition(): FunnelDefinition | null {
    const found: Record<number, string> = {};
    for (const step of steps) {
      if (!isValidStepName(step.name)) {
        found[step.key] = 'Use an event name like Shop:Open, or a prefix like Shop:*';
      }
    }
    setErrors(found);
    if (Object.keys(found).length > 0) {
      const key = steps.find((s) => found[s.key])?.key;
      requestAnimationFrame(() => document.getElementById(`${id}-${key}-name`)?.focus());
      return null;
    }
    return {
      steps: steps.map((s) => ({
        category: s.category,
        name: s.name.trim(),
        ...(s.label.trim() ? { label: s.label.trim() } : {}),
      })),
      windowHours,
      ordered,
    };
  }

  function run() {
    const def = definition();
    if (!def) return;
    setSubmitted({ definition: def, ...resolveRange(range), split });
    setRunToken((token) => token + 1);
  }

  function applyDraft(definition: FunnelDefinition) {
    setSteps(
      definition.steps.map((step) => ({
        ...newStep(step.category, step.name),
        label: step.label ?? '',
      })),
    );
    setWindowHours(definition.windowHours);
    setOrdered(definition.ordered);
    setErrors({});
    setSubmitted(null);
  }

  function load(analysisId: string) {
    const parsed = FunnelDefinitionSchema.safeParse(
      savedFunnels.find((s) => s.id === analysisId)?.definition,
    );
    if (!parsed.success) {
      toast({
        title: 'That funnel could not be opened',
        description: 'Its steps are not valid any more.',
      });
      return;
    }
    setSteps(
      parsed.data.steps.map((s) => ({ ...newStep(s.category, s.name), label: s.label ?? '' })),
    );
    setWindowHours(parsed.data.windowHours);
    setOrdered(parsed.data.ordered);
    setErrors({});
    setSubmitted({ definition: parsed.data, ...resolveRange(range), split });
    setRunToken((token) => token + 1);
  }

  return (
    <div className="space-y-6">
      <FunnelAssistantPanel projectId={projectId} onApply={applyDraft} />
      <section className="rounded-lg bg-surface hairline shadow-panel" aria-label="Funnel steps">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
          <div>
            <h2 className="text-sm font-medium">Steps</h2>
            <p className="mt-0.5 max-w-md text-xs text-fg-3">
              A saved funnel recalls these steps, the window and the order. It is not a copy of the
              results.
            </p>
          </div>
          {savedFunnels.length > 0 ? (
            <Select
              aria-label="Open a saved funnel"
              value=""
              className="w-48 [&>select]:h-7 [&>select]:text-xs"
              onChange={(event) => load(event.target.value)}
            >
              <option value="">Saved funnels…</option>
              {savedFunnels.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          ) : null}
        </header>
        <ol className="divide-y divide-line">
          {steps.map((step, index) => {
            const error = errors[step.key];
            return (
              <li
                key={step.key}
                className="flex flex-wrap items-start gap-2 px-4 py-3 [&_input]:h-8 [&_input]:text-xs [&_select]:h-8 [&_select]:text-xs"
              >
                <span className="mt-1.5 flex size-5 shrink-0 items-center justify-center rounded-sm bg-surface-3 font-mono text-2xs text-fg-2">
                  {index + 1}
                </span>
                <Select
                  aria-label={`Step ${index + 1} category`}
                  value={step.category}
                  className="w-32"
                  onChange={(event) =>
                    update(step.key, { category: event.target.value as EventCategory })
                  }
                >
                  {EVENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
                <div className="min-w-44 flex-1">
                  <Input
                    id={`${id}-${step.key}-name`}
                    aria-label={`Step ${index + 1} event name`}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-${step.key}-error` : undefined}
                    value={step.name}
                    maxLength={160}
                    placeholder="Shop:Open or Shop:*"
                    className="font-mono"
                    onChange={(event) => update(step.key, { name: event.target.value })}
                  />
                  {error ? (
                    <p id={`${id}-${step.key}-error`} className="mt-1 text-xs text-danger">
                      {error}
                    </p>
                  ) : null}
                </div>
                <Input
                  aria-label={`Step ${index + 1} label (optional)`}
                  value={step.label}
                  maxLength={60}
                  placeholder="Label (optional)"
                  className="w-40"
                  onChange={(event) => update(step.key, { label: event.target.value })}
                />
                <span className="flex gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move step ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Move step ${index + 1} down`}
                    disabled={index === steps.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove step ${index + 1}`}
                    disabled={steps.length <= 2}
                    onClick={() => setSteps((list) => list.filter((s) => s.key !== step.key))}
                  >
                    <X aria-hidden />
                  </Button>
                </span>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={steps.length >= 10}
            onClick={() => setSteps((list) => [...list, newStep()])}
          >
            <Plus aria-hidden />
            Add step
          </Button>
          <span className="text-2xs text-fg-3">{steps.length} of 10 steps</span>
        </div>
      </section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <ControlsRow>
          <DateRangeSelect value={range} onChange={setRange} />
          <ControlField label="Window" htmlFor={`${id}-window`} className="w-28">
            <Select
              id={`${id}-window`}
              value={windowHours}
              onChange={(event) => setWindowHours(Number(event.target.value))}
            >
              {WINDOWS.map((w) => (
                <option key={w} value={w}>
                  {formatWindow(w)}
                </option>
              ))}
            </Select>
          </ControlField>
          <SplitSelect value={split} options={FUNNEL_SPLITS} onChange={setSplit} />
          <label className="flex h-8 cursor-pointer items-center gap-2 text-xs text-fg-2">
            <input
              type="checkbox"
              checked={ordered}
              onChange={(event) => setOrdered(event.target.checked)}
              className="size-4 accent-[var(--color-accent)]"
            />
            Steps in this order
          </label>
        </ControlsRow>
        <div className="flex gap-2">
          {can('analytics.save') ? (
            <SaveDialog
              title="Save funnel"
              description="Saves the steps, window and order. Running it later counts players again; the results are not stored."
              trigger={
                <Button variant="secondary">
                  <Bookmark aria-hidden />
                  Save funnel
                </Button>
              }
              onSave={async ({ name, visibility }) => {
                const def = definition();
                if (!def) throw new Error('Fix the steps first');
                return save.mutateAsync({ kind: 'FUNNEL', name, visibility, definition: def });
              }}
            />
          ) : null}
          <Button variant="primary" onClick={run} disabled={running} aria-busy={running}>
            {running ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />}
            {running ? 'Running…' : 'Run funnel'}
          </Button>
        </div>
      </div>
      <div aria-live="polite">
        {submitted === null ? (
          <p className="text-sm text-fg-3">
            Set up the steps, then run the funnel to see conversion.
          </p>
        ) : running ? (
          <LoadingState label="Running funnel…" />
        ) : result.isError ? (
          <ErrorState
            title="The funnel could not be run"
            requestId={isApiError(result.error) ? result.error.body.requestId : undefined}
            action={
              <Button size="sm" onClick={() => void result.refetch()}>
                Try again
              </Button>
            }
          >
            {result.error.message}
          </ErrorState>
        ) : result.data ? (
          <FunnelResult data={result.data} windowHours={submitted.definition.windowHours} />
        ) : null}
      </div>
    </div>
  );
}

function FunnelResult({ data, windowHours }: { data: FunnelResultDto; windowHours: number }) {
  const outcome = funnelRunMessage(data.groups);
  if (outcome.empty) {
    return (
      <div role="status">
        <EmptyState icon={Filter} title="No player reached the first step">
          No SDK event matched step 1 in this range. Check the event name in the live debugger, or
          try a longer range.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p role="status" className="text-sm text-ok">
        {outcome.message}
      </p>
      {data.groups.map((group) => {
        const drop = biggestDrop(group.steps);
        const first = group.steps[0]?.users ?? 0;
        const last = group.steps.at(-1);
        return (
          <ChartCard
            key={group.key}
            title={data.groups.length > 1 ? group.label : 'Conversion by step'}
            totalLabel="Unique users"
            total={formatNumber(first)}
            footer={
              <Provenance
                source="sdk"
                isDemo={data.meta.isDemo}
                definition={`Players who sent step 1, then each later step within ${formatWindow(windowHours)}. Overall conversion ${last ? formatPercent(last.conversion) : '—'}.`}
                notes={data.meta.notes}
              />
            }
            table={<FunnelTable steps={group.steps} />}
          >
            <ol className="space-y-3">
              {group.steps.map((step, index) => (
                <li key={`${step.label}${index}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                    <span className="min-w-0 truncate text-fg">
                      <span className="mr-2 font-mono text-2xs text-fg-3">{index + 1}</span>
                      {step.label}
                    </span>
                    <span className="flex gap-3 text-fg-2 tabular-nums">
                      <span>{formatNumber(step.users)} players</span>
                      <span className="font-medium text-fg">{formatPercent(step.conversion)}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-3 rounded-sm bg-surface-3" role="presentation">
                    <div
                      className="h-3 rounded-sm bg-accent"
                      style={{
                        width: `${Math.max(step.conversion * 100, step.users > 0 ? 0.5 : 0)}%`,
                      }}
                    />
                  </div>
                  {index > 0 ? (
                    <p
                      className={cn(
                        'mt-1 text-2xs tabular-nums',
                        index === drop ? 'text-danger' : 'text-fg-3',
                      )}
                    >
                      {formatPercent(step.dropOff)} dropped from step {index}
                      {index === drop ? ' · biggest drop' : ''}
                      {step.medianSecondsFromPrevious !== null
                        ? ` · median ${formatDuration(step.medianSecondsFromPrevious)} after the step before`
                        : ''}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </ChartCard>
        );
      })}
    </div>
  );
}

function FunnelTable({ steps }: { steps: FunnelResultDto['groups'][number]['steps'] }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[480px] text-xs">
        <thead>
          <tr className="text-left text-fg-3">
            <th className="py-1 pr-3 font-normal">Step</th>
            <th className="py-1 pl-3 text-right font-normal">Players</th>
            <th className="py-1 pl-3 text-right font-normal">Conversion</th>
            <th className="py-1 pl-3 text-right font-normal">Drop-off</th>
            <th className="py-1 pl-3 text-right font-normal">Median time</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step, index) => (
            <tr key={`${step.label}${index}`} className="border-t border-line">
              <td className="py-1 pr-3 text-fg-2">
                {index + 1}. {step.label}
              </td>
              <td className="py-1 pl-3 text-right text-fg tabular-nums">
                {formatNumber(step.users)}
              </td>
              <td className="py-1 pl-3 text-right text-fg tabular-nums">
                {formatPercent(step.conversion)}
              </td>
              <td className="py-1 pl-3 text-right text-fg tabular-nums">
                {index === 0 ? '—' : formatPercent(step.dropOff)}
              </td>
              <td className="py-1 pl-3 text-right text-fg tabular-nums">
                {step.medianSecondsFromPrevious === null
                  ? '—'
                  : formatDuration(step.medianSecondsFromPrevious)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
