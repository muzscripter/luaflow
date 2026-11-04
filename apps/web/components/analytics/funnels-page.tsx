'use client';

import {
  EVENT_CATEGORIES,
  FunnelDefinitionSchema,
  type EventCategory,
  type FunnelDefinition,
  type FunnelQuery,
  type FunnelResultDto,
  type SdkStatusDto,
} from '@luaflow/contracts';
import { ArrowDown, ArrowUp, Bookmark, Filter, Loader2, Play, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { AnalyticsEmpty } from '@/components/analytics/empty-reason';
import { ChartCard, ChartSkeleton } from '@/components/analytics/chart-card';
import { FunnelAssistant } from '@/components/analytics/funnel-assistant';
import {
  ControlField,
  ControlsRow,
  DateRangeSelect,
} from '@/components/analytics/date-range-select';
import { SaveDialog } from '@/components/analytics/dialog';
import { FeatureIntro } from '@/components/analytics/feature-intro';
import { FunnelList } from '@/components/analytics/funnel-list';
import { FunnelShell } from '@/components/analytics/funnel-shell';
import { Provenance } from '@/components/analytics/provenance';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { SplitSelect } from '@/components/analytics/split-select';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import {
  biggestDrop,
  defaultRange,
  formatDuration,
  formatPercent,
  formatWindow,
  isValidStepName,
  resolveRange,
  useFunnel,
  useSaveAnalysis,
  useSavedAnalyses,
  useSdkStatus,
  useUpdateAnalysis,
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

/**
 * /funnels: the saved funnels of this game with their state, or the intro when there are none.
 * The old `?saved=<id>` links open that funnel's page.
 */
export function FunnelsPage({ projectId }: { orgSlug: string; projectId: string }) {
  const { org, href } = useOrg();
  const router = useRouter();
  const savedParam = useSearchParams().get('saved');
  const saved = useSavedAnalyses(org.id, projectId);
  const savedFunnels = (saved.data ?? []).filter((s) => s.kind === 'FUNNEL');
  const base = href(`/experiences/${projectId}/funnels`);
  useEffect(() => {
    if (savedParam) router.replace(`${base}/${encodeURIComponent(savedParam)}`);
  }, [savedParam, base, router]);
  return (
    <FunnelShell
      projectId={projectId}
      title="Funnels"
      description="Where players drop out between events, step by step."
      actions={
        savedFunnels.length > 0 ? (
          <Button asChild variant="primary">
            <Link href={`${base}/new`}>
              <Plus aria-hidden />
              New funnel
            </Link>
          </Button>
        ) : null
      }
    >
      {savedParam ? (
        <ChartSkeleton height={220} />
      ) : (
        <QueryState
          query={saved}
          loading={<ChartSkeleton height={220} />}
          notFound={NOT_AVAILABLE}
          permission="read analytics"
        >
          {() =>
            savedFunnels.length === 0 ? (
              <FunnelIntro projectId={projectId} newHref={`${base}/new`} />
            ) : (
              <FunnelList projectId={projectId} funnels={savedFunnels} />
            )
          }
        </QueryState>
      )}
    </FunnelShell>
  );
}

/** /funnels/new: build and run a funnel; `?saved=<id>` starts from a saved one. */
export function NewFunnelPage({ projectId }: { projectId: string }) {
  return (
    <FunnelShell
      projectId={projectId}
      nested
      title="New funnel"
      description="Pick two to ten events, run the funnel, then save it to track it here."
    >
      <FunnelBuilder projectId={projectId} />
    </FunnelShell>
  );
}

function FunnelIntro({ projectId, newHref }: { projectId: string; newHref: string }) {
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
      description={
        <>
          Pick two to ten events, like starting the tutorial, opening the shop and buying. shipLua
          shows how many players reach each step and how long it takes them.{' '}
          <LearnMore href="/docs/funnels" />
        </>
      }
      primaryAction={
        <Button asChild variant="primary">
          <Link href={newHref}>
            <Filter aria-hidden />
            Build a funnel
          </Link>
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
      ]}
    />
  );
}

const templateSteps = (): Step[] => [
  newStep('progression', 'Tutorial:Start'),
  newStep('progression', 'Tutorial:Complete'),
];

function FunnelBuilder({ projectId }: { projectId: string }) {
  const { org, csrfToken, can, href } = useOrg();
  const id = useId();
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const savedParam = params.get('saved') ?? '';
  const saved = useSavedAnalyses(org.id, projectId);
  const save = useSaveAnalysis(org.id, projectId, csrfToken);
  const updateSaved = useUpdateAnalysis(org.id, projectId, csrfToken);
  const sdk = useSdkStatus(org.id, projectId);
  const [steps, setSteps] = useState<Step[]>(templateSteps);
  const [windowHours, setWindowHours] = useState(24);
  const [ordered, setOrdered] = useState(true);
  const [split, setSplit] = useState<FunnelSplit>('none');
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('14d'));
  const [submitted, setSubmitted] = useState<FunnelQuery | null>(null);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [origin, setOrigin] = useState<'template' | 'saved' | 'draft'>('template');
  const result = useFunnel(org.id, projectId, csrfToken, submitted);
  const savedFunnels = (saved.data ?? []).filter((s) => s.kind === 'FUNNEL');
  const appliedSaved = useRef<string | null>(null);

  function rememberSaved(analysisId: string) {
    const next = new URLSearchParams(params.toString());
    if (analysisId) next.set('saved', analysisId);
    else next.delete('saved');
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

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

  function applyDefinition(def: FunnelDefinition, query: boolean) {
    setSteps(def.steps.map((s) => ({ ...newStep(s.category, s.name), label: s.label ?? '' })));
    setWindowHours(def.windowHours);
    setOrdered(def.ordered);
    setErrors({});
    if (query) setSubmitted({ definition: def, ...resolveRange(range), split });
  }

  function run() {
    const def = definition();
    if (!def) return;
    const next = { definition: def, ...resolveRange(range), split };
    if (submitted && JSON.stringify(submitted) === JSON.stringify(next)) {
      void result.refetch();
      return;
    }
    setSubmitted(next);
  }

  function load(analysisId: string) {
    if (!analysisId) {
      setSteps(templateSteps());
      setWindowHours(24);
      setOrdered(true);
      setErrors({});
      setOrigin('template');
      setSubmitted(null);
      appliedSaved.current = '';
      rememberSaved('');
      return;
    }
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
    applyDefinition(parsed.data, true);
    setOrigin('saved');
    appliedSaved.current = analysisId;
    rememberSaved(analysisId);
  }

  useEffect(() => {
    if (!saved.isSuccess || !savedParam || appliedSaved.current === savedParam) return;
    const parsed = FunnelDefinitionSchema.safeParse(
      saved.data?.find((s) => s.id === savedParam && s.kind === 'FUNNEL')?.definition,
    );
    if (!parsed.success) return;
    applyDefinition(parsed.data, true);
    setOrigin('saved');
    appliedSaved.current = savedParam;
  }, [saved.isSuccess, saved.data, savedParam]);

  const openSaved = savedFunnels.find((s) => s.id === savedParam);
  // Opened from a saved funnel ("Edit steps" or the menu): saving updates it in place.
  const editing = origin === 'saved' ? openSaved : undefined;
  const stepStatus =
    origin === 'draft'
      ? 'Draft from the assistant. Save the funnel to keep it in this menu.'
      : openSaved
        ? `Loaded “${openSaved.name}”.`
        : 'Starting template, not a saved funnel.';

  return (
    <div className="space-y-6">
      <FunnelAssistant
        projectId={projectId}
        savedFunnels={saved.isPending ? null : savedFunnels.length}
        onApply={(def) => {
          applyDefinition(def, false);
          setOrigin('draft');
          appliedSaved.current = '';
          rememberSaved('');
        }}
      />
      <section className="rounded-lg bg-surface hairline shadow-panel" aria-label="Funnel steps">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-4 py-2.5">
          <div>
            <h2 className="text-sm font-medium">Steps</h2>
            <p className="mt-0.5 text-2xs text-fg-3">{stepStatus}</p>
            <p className="mt-0.5 max-w-xl text-xs leading-5 text-fg-3">
              Saving keeps the steps, the time window and whether order matters.{' '}
              <LearnMore href="/docs/saved-funnels" />
            </p>
          </div>
          {savedFunnels.length > 0 ? (
            <ControlField label="Saved funnel" htmlFor={`${id}-saved`} className="w-56">
              <Select
                id={`${id}-saved`}
                aria-describedby={`${id}-saved-hint`}
                value={openSaved ? savedParam : ''}
                onChange={(event) => load(event.target.value)}
              >
                <option value="">Starting template</option>
                {savedFunnels.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </ControlField>
          ) : null}
        </header>
        {savedFunnels.length > 0 ? (
          <p id={`${id}-saved-hint`} className="border-b border-line px-4 py-2 text-xs text-fg-3">
            Saved funnels are definitions you stored for this game. The menu shows which one is
            open. Choosing Starting template puts the tutorial steps back and does not delete a
            save.
          </p>
        ) : null}
        <ol className="divide-y divide-line">
          {steps.map((step, index) => {
            const error = errors[step.key];
            return (
              <li
                key={step.key}
                className="flex flex-wrap items-start gap-2 px-4 py-3 [&_input]:h-8 [&_input]:text-xs [&_.field-select]:h-8 [&_.field-select]:text-xs"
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
              key={editing?.id ?? 'new'}
              title={editing ? 'Save changes' : 'Save funnel'}
              description={
                editing
                  ? `Updates “${editing.name}”. Choose everyone in the studio, or only you.`
                  : 'Choose everyone in the studio, or only you.'
              }
              defaultName={editing?.name ?? ''}
              defaultVisibility={editing?.visibility ?? 'STUDIO'}
              trigger={
                <Button variant="secondary">
                  <Bookmark aria-hidden />
                  {editing ? 'Save changes' : 'Save funnel'}
                </Button>
              }
              onSave={async ({ name, visibility }) => {
                const def = definition();
                if (!def) throw new Error('Fix the steps first');
                const body = { kind: 'FUNNEL' as const, name, visibility, definition: def };
                const created = editing
                  ? await updateSaved.mutateAsync({ id: editing.id, body })
                  : await save.mutateAsync(body);
                toast.success(
                  editing ? 'Funnel updated' : 'Funnel saved',
                  created.name
                    ? `“${created.name}” is in your funnels. Its state shows once events arrive.`
                    : 'It is in your funnels. Its state shows once events arrive.',
                );
                router.push(href(`/experiences/${projectId}/funnels/${created.id}`));
                return created;
              }}
            />
          ) : null}
          <Button
            variant="primary"
            onClick={run}
            disabled={result.isFetching}
            aria-busy={result.isFetching}
          >
            {result.isFetching ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Play aria-hidden />
            )}
            {result.isFetching ? 'Running funnel' : 'Run funnel'}
          </Button>
        </div>
      </div>
      {submitted ? (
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
          {(data) => (
            <div className="space-y-3">
              {result.isFetching ? (
                <p role="status" className="text-sm text-fg-2">
                  Running the funnel…
                </p>
              ) : null}
              <FunnelResult
                data={data}
                windowHours={submitted.definition.windowHours}
                projectId={projectId}
                sdk={sdk.data}
                sdkPending={sdk.isPending}
                integrationHref={href(`/experiences/${projectId}/integration`)}
              />
            </div>
          )}
        </QueryState>
      ) : (
        <p className="text-sm text-fg-3">
          Set up the steps, then run the funnel to see conversion.
        </p>
      )}
    </div>
  );
}

export function FunnelResult({
  data,
  windowHours,
  projectId,
  sdk,
  sdkPending,
  integrationHref,
}: {
  data: FunnelResultDto;
  windowHours: number;
  projectId: string;
  sdk: SdkStatusDto | undefined;
  sdkPending: boolean;
  integrationHref: string;
}) {
  const { href } = useOrg();
  const empty = data.groups.every((g) => (g.steps[0]?.users ?? 0) === 0);
  if (empty) {
    if (sdkPending) return <ChartSkeleton height={220} />;
    if (sdk && (sdk.stage === 'no_key' || sdk.stage === 'waiting_for_first_event')) {
      return <AnalyticsEmpty reason="no_sdk" projectId={projectId} variant="page" />;
    }
    if (sdk?.stage === 'receiving_test_events') {
      return (
        <EmptyState
          icon={Filter}
          title="Install the SDK and publish live events"
          action={
            <Button asChild size="sm">
              <Link href={integrationHref}>Connect your game</Link>
            </Button>
          }
        >
          Funnels count live events. Studio test events are arriving, and no live player has reached
          step 1. Publish with a live key, or install the SDK if this game is not connected yet.
        </EmptyState>
      );
    }
    return (
      <EmptyState
        icon={Filter}
        title="No player reached the first step"
        action={
          <Button asChild size="sm" variant="secondary">
            <Link href={href(`/experiences/${projectId}/realtime?tab=events`)}>
              Open the live debugger
            </Link>
          </Button>
        }
      >
        No live SDK event matched step 1 in this range. Check the event name in the live debugger,
        or try a longer range.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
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
