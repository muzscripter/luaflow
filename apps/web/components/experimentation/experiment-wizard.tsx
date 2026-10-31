'use client';

import { AccessState } from '@/components/app/access-state';
import {
  EXPERIMENT_METRICS,
  type ExperimentDto,
  type ExperimentMetric,
  type SaveExperimentRequest,
} from '@luaflow/contracts';
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';

import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { METRIC, useExperimentationMutations, useSegments } from '@/lib/experimentation';
import {
  allocationTotal,
  CONFIG_KEY_PATTERN,
  evenSplit,
  formatTypedValue,
  inferValueType,
  MAX_VARIANTS,
  parseTypedValue,
  previewValue,
  rebalance,
  toKey,
  VALUE_TYPE_LABEL,
  VARIANT_KEY_PATTERN,
  variantIssues,
  type ValueType,
  type VariantDraft,
} from '@/lib/experimentation-values';
import { ExpHeader, readApiError } from './parts';

const STEPS = ['Basics', 'Audience', 'Variants', 'Metrics', 'Schedule', 'Review'] as const;

interface Draft {
  name: string;
  key: string;
  keyTouched: boolean;
  description: string;
  hypothesis: string;
  targetBuild: string;
  segmentId: string;
  enrollmentPercent: number;
  valueType: ValueType;
  variants: VariantDraft[];
  primaryMetric: ExperimentMetric;
  guardrails: ExperimentMetric[];
  mdePercent: string;
  plannedStartAt: string;
  plannedEndAt: string;
}

/** ISO → the value a datetime-local input shows, in the browser's time zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);

function blankDraft(): Draft {
  const [a = 50, b = 50] = evenSplit(2);
  return {
    name: '',
    key: '',
    keyTouched: false,
    description: '',
    hypothesis: '',
    targetBuild: '',
    segmentId: '',
    enrollmentPercent: 100,
    valueType: 'NUMBER',
    variants: [
      {
        key: 'Control',
        name: 'Control',
        isControl: true,
        allocation: a,
        valueType: 'NUMBER',
        valueText: '1',
      },
      {
        key: 'VariantA',
        name: 'Variant A',
        isControl: false,
        allocation: b,
        valueType: 'NUMBER',
        valueText: '2',
      },
    ],
    primaryMetric: 'd1_retention',
    guardrails: ['error_rate'],
    mdePercent: '5',
    plannedStartAt: '',
    plannedEndAt: '',
  };
}

function draftFrom(experiment: ExperimentDto): Draft {
  const valueType = inferValueType(experiment.variants[0]?.value);
  return {
    name: experiment.name,
    key: experiment.key,
    keyTouched: true,
    description: experiment.description ?? '',
    hypothesis: experiment.hypothesis ?? '',
    targetBuild: experiment.targetBuild ?? '',
    segmentId: experiment.segment?.id ?? '',
    enrollmentPercent: experiment.enrollmentPercent,
    valueType,
    variants: experiment.variants.map((v) => ({
      key: v.key,
      name: v.name,
      isControl: v.isControl,
      allocation: v.allocation,
      valueType,
      valueText: formatTypedValue(valueType, v.value),
    })),
    primaryMetric: experiment.primaryMetric,
    guardrails: experiment.guardrailMetrics,
    mdePercent: experiment.plannedMde === null ? '' : String(experiment.plannedMde * 100),
    plannedStartAt: toLocalInput(experiment.plannedStartAt),
    plannedEndAt: toLocalInput(experiment.plannedEndAt),
  };
}

/** Problems that block leaving a step, keyed by field id. */
function stepIssues(step: number, draft: Draft): Record<string, string> {
  const issues: Record<string, string> = {};
  if (step === 0) {
    if (!draft.name.trim()) issues.name = 'Give the experiment a name.';
    if (!CONFIG_KEY_PATTERN.test(draft.key)) {
      issues.key =
        'Use PascalCase like StartingCoins: 2 to 64 letters, digits or _, starting with a letter.';
    }
  }
  if (step === 1) {
    const p = draft.enrollmentPercent;
    if (!Number.isInteger(p) || p < 1 || p > 100)
      issues.enrollment = 'Enroll 1 to 100% of the audience.';
  }
  if (step === 2) {
    const list = variantIssues(draft.variants);
    if (list.length) issues.variants = list.join(' ');
  }
  if (step === 3) {
    if (draft.guardrails.includes(draft.primaryMetric)) {
      issues.guardrails = 'The primary metric cannot also be a guardrail.';
    }
    if (draft.guardrails.length > 5) issues.guardrails = 'Pick at most five guardrails.';
    if (draft.mdePercent) {
      const mde = Number(draft.mdePercent);
      if (!Number.isFinite(mde) || mde < 0.5 || mde > 100) {
        issues.mde = 'Use a value from 0.5% to 100%.';
      }
    }
  }
  if (step === 4 && draft.plannedStartAt && draft.plannedEndAt) {
    if (new Date(draft.plannedEndAt) <= new Date(draft.plannedStartAt)) {
      issues.end = 'The end must be after the start.';
    }
  }
  return issues;
}

function toRequest(draft: Draft): SaveExperimentRequest {
  return {
    key: draft.key,
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    hypothesis: draft.hypothesis.trim() || null,
    targetBuild: draft.targetBuild.trim() || null,
    segmentId: draft.segmentId || null,
    enrollmentPercent: draft.enrollmentPercent,
    primaryMetric: draft.primaryMetric,
    guardrailMetrics: draft.guardrails.filter((m) => m !== draft.primaryMetric),
    plannedMde: draft.mdePercent ? Number(draft.mdePercent) / 100 : null,
    plannedStartAt: fromLocalInput(draft.plannedStartAt),
    plannedEndAt: fromLocalInput(draft.plannedEndAt),
    variants: draft.variants.map((v) => {
      const parsed = parseTypedValue(draft.valueType, v.valueText);
      return {
        key: v.key,
        name: v.name.trim(),
        isControl: v.isControl,
        allocation: v.allocation,
        value: (parsed.ok
          ? parsed.value
          : v.valueText) as SaveExperimentRequest['variants'][number]['value'],
      };
    }),
  };
}

export function ExperimentWizard({
  experiment,
  onDone,
}: {
  experiment?: ExperimentDto;
  onDone?: () => void;
}) {
  const { projectId } = useParams<{ projectId: string }>();
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const { saveExperiment } = useExperimentationMutations(org.id, projectId, csrfToken);
  const [draft, setDraft] = useState<Draft>(() =>
    experiment ? draftFrom(experiment) : blankDraft(),
  );
  const [step, setStep] = useState(0);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const base = href(`/experiences/${projectId}/experiments`);
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

  if (!can('experiment.manage')) {
    return (
      <PageBody width="wide">
        <AccessState reason="role" action="create or edit experiments" />
      </PageBody>
    );
  }

  function go(target: number) {
    if (target > step) {
      for (let s = step; s < target; s++) {
        const found = stepIssues(s, draft);
        if (Object.keys(found).length) {
          setIssues(found);
          setStep(s);
          return;
        }
      }
    }
    setIssues({});
    setStep(target);
  }

  async function save() {
    for (let s = 0; s < STEPS.length - 1; s++) {
      const found = stepIssues(s, draft);
      if (Object.keys(found).length) {
        setIssues(found);
        setStep(s);
        return;
      }
    }
    setError(null);
    try {
      const saved = await saveExperiment.mutateAsync({
        ...(experiment ? { id: experiment.id } : {}),
        body: toRequest(draft),
      });
      toast({
        title: experiment ? 'Experiment saved' : 'Draft created',
        description: 'Nothing changes for players until it is started.',
      });
      if (onDone) onDone();
      else if (saved?.id) router.push(`${base}/${saved.id}`);
      else router.push(base);
    } catch (caught) {
      const read = readApiError(
        caught,
        'The experiment was not saved. Check your connection and try again.',
      );
      setError(read.message);
    }
  }

  return (
    <>
      <ExpHeader
        projectId={projectId}
        crumbs={[{ label: 'Experiments', href: base }]}
        title={experiment ? `Edit ${experiment.name}` : 'New experiment'}
        description="Saving creates a draft. Players are only affected once someone with update rights starts it."
      />
      <PageBody width="wide">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
          <nav aria-label="Steps">
            <ol className="flex gap-1 overflow-x-auto lg:flex-col">
              {STEPS.map((label, index) => (
                <li key={label} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => go(index)}
                    aria-current={step === index ? 'step' : undefined}
                    className={cn(
                      'flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-sm transition-colors',
                      step === index
                        ? 'bg-surface-3 text-fg hairline'
                        : 'text-fg-3 hover:bg-surface-2 hover:text-fg',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-5 items-center justify-center rounded-full text-2xs tabular-nums',
                        index < step ? 'bg-ok/15 text-ok' : 'bg-surface-2 hairline',
                      )}
                    >
                      {index < step ? <Check className="size-3" aria-hidden /> : index + 1}
                    </span>
                    {label}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (step === STEPS.length - 1) void save();
              else go(step + 1);
            }}
            className="min-w-0 space-y-4"
          >
            <Panel title={`${step + 1}. ${STEPS[step]}`}>
              {step === 0 ? (
                <Basics draft={draft} set={set} issues={issues} locked={Boolean(experiment)} />
              ) : null}
              {step === 1 ? <Audience draft={draft} set={set} issues={issues} /> : null}
              {step === 2 ? <Variants draft={draft} set={set} issues={issues} /> : null}
              {step === 3 ? <Metrics draft={draft} set={set} issues={issues} /> : null}
              {step === 4 ? <Schedule draft={draft} set={set} issues={issues} /> : null}
              {step === 5 ? <Review draft={draft} /> : null}
            </Panel>
            <FormError message={error} />
            <div className="flex flex-wrap justify-between gap-2">
              {step > 0 ? (
                <Button variant="ghost" onClick={() => go(step - 1)}>
                  <ArrowLeft aria-hidden />
                  Back
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => (onDone ? onDone() : router.push(base))}>
                  Cancel
                </Button>
              )}
              <Button type="submit" variant="primary" disabled={saveExperiment.isPending}>
                {step === STEPS.length - 1 ? (
                  <>
                    {saveExperiment.isPending ? (
                      <Loader2 className="animate-spin" aria-hidden />
                    ) : null}
                    {experiment ? 'Save changes' : 'Save as draft'}
                  </>
                ) : (
                  <>
                    Next: {STEPS[step + 1]}
                    <ArrowRight aria-hidden />
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </PageBody>
    </>
  );
}

interface StepProps {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
  issues: Record<string, string>;
}

function Basics({ draft, set, issues, locked }: StepProps & { locked: boolean }) {
  return (
    <div className="grid gap-4">
      <Field label="Name" htmlFor="exp-name" error={issues.name}>
        <Input
          id="exp-name"
          value={draft.name}
          maxLength={100}
          autoFocus
          placeholder="Harder first boss"
          aria-invalid={Boolean(issues.name)}
          onChange={(event) =>
            set({
              name: event.target.value,
              ...(draft.keyTouched ? {} : { key: toKey(event.target.value, 64) }),
            })
          }
        />
      </Field>
      <Field
        label="Config key"
        htmlFor="exp-key"
        error={issues.key}
        hint={
          locked
            ? 'The key can’t change after the draft is created.'
            : 'Your game reads each player’s variant value under this key, the same way it reads a remote config.'
        }
      >
        <Input
          id="exp-key"
          value={draft.key}
          maxLength={64}
          readOnly={locked}
          className="font-mono"
          placeholder="BossDifficulty"
          aria-invalid={Boolean(issues.key)}
          onChange={(event) => set({ key: event.target.value, keyTouched: true })}
        />
      </Field>
      <Field
        label="Hypothesis"
        htmlFor="exp-hypothesis"
        hint="What you expect and why. Optional, but it keeps the decision honest."
      >
        <Textarea
          id="exp-hypothesis"
          value={draft.hypothesis}
          maxLength={1000}
          className="min-h-16 font-sans text-sm"
          placeholder="A harder first boss makes players feel progress and raises day 1 retention."
          onChange={(event) => set({ hypothesis: event.target.value })}
        />
      </Field>
      <Field label="Description" htmlFor="exp-description" hint="Optional">
        <Textarea
          id="exp-description"
          value={draft.description}
          maxLength={1000}
          className="min-h-16 font-sans text-sm"
          onChange={(event) => set({ description: event.target.value })}
        />
      </Field>
    </div>
  );
}

function Audience({ draft, set, issues }: StepProps) {
  const { org } = useOrg();
  const { projectId } = useParams<{ projectId: string }>();
  const segments = useSegments(org.id, projectId);
  const active = (segments.data ?? []).filter(
    (s) => s.status === 'ACTIVE' || s.id === draft.segmentId,
  );
  return (
    <div className="grid gap-4">
      <Field
        label="Target build"
        htmlFor="exp-build"
        hint="Only players on this build label are enrolled. Leave empty for any build."
      >
        <Input
          id="exp-build"
          value={draft.targetBuild}
          maxLength={40}
          className="font-mono"
          placeholder="1.4.0"
          onChange={(event) => set({ targetBuild: event.target.value })}
        />
      </Field>
      <Field
        label="Segment"
        htmlFor="exp-segment"
        hint={
          segments.isError
            ? 'Segments could not be loaded; the experiment can still target all players.'
            : 'Players outside the segment keep the normal config value.'
        }
      >
        <Select
          id="exp-segment"
          value={draft.segmentId}
          onChange={(event) => set({ segmentId: event.target.value })}
        >
          <option value="">All players</option>
          {active.map((segment) => (
            <option key={segment.id} value={segment.id}>
              {segment.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={`Enrollment: ${draft.enrollmentPercent}% of the audience`}
        htmlFor="exp-enrollment"
        error={issues.enrollment}
        hint="The rest of the audience is not in the experiment and keeps the normal value."
      >
        <div className="flex items-center gap-3">
          <input
            id="exp-enrollment"
            type="range"
            min={1}
            max={100}
            value={draft.enrollmentPercent}
            onChange={(event) => set({ enrollmentPercent: Number(event.target.value) })}
            className="flex-1 accent-[var(--color-accent)]"
          />
          <Input
            aria-label="Enrollment percent"
            type="number"
            min={1}
            max={100}
            value={draft.enrollmentPercent}
            onChange={(event) => set({ enrollmentPercent: Math.round(Number(event.target.value)) })}
            className="w-20"
          />
        </div>
      </Field>
    </div>
  );
}

function Variants({ draft, set, issues }: StepProps) {
  const variants = draft.variants;
  const total = allocationTotal(variants.map((v) => v.allocation));
  const update = (index: number, patch: Partial<VariantDraft>) =>
    set({ variants: variants.map((v, i) => (i === index ? { ...v, ...patch } : v)) });
  const setAllocation = (index: number, value: number) => {
    const next = rebalance(
      variants.map((v) => v.allocation),
      index,
      value,
    );
    set({ variants: variants.map((v, i) => ({ ...v, allocation: next[i] ?? v.allocation })) });
  };
  const even = () => {
    const split = evenSplit(variants.length);
    set({ variants: variants.map((v, i) => ({ ...v, allocation: split[i] ?? 1 })) });
  };
  const add = () => {
    const letter = String.fromCharCode(97 + variants.length - 1);
    const next = [
      ...variants,
      {
        key: `variant_${letter}`,
        name: `Variant ${letter.toUpperCase()}`,
        isControl: false,
        allocation: 1,
        valueType: draft.valueType,
        valueText: variants[0]?.valueText ?? '',
      },
    ];
    const split = evenSplit(next.length);
    set({ variants: next.map((v, i) => ({ ...v, allocation: split[i] ?? 1 })) });
  };
  const remove = (index: number) => {
    const next = variants.filter((_, i) => i !== index);
    const split = evenSplit(next.length);
    set({ variants: next.map((v, i) => ({ ...v, allocation: split[i] ?? 1 })) });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field
          label="Value type"
          htmlFor="exp-type"
          hint="Every variant sends a value of this type for the key."
        >
          <Select
            id="exp-type"
            value={draft.valueType}
            onChange={(event) => {
              const valueType = event.target.value as ValueType;
              const sample: Record<ValueType, [string, string]> = {
                BOOLEAN: ['false', 'true'],
                NUMBER: ['1', '2'],
                STRING: ['normal', 'hard'],
                JSON: ['{\n  "hp": 100\n}', '{\n  "hp": 150\n}'],
              };
              set({
                valueType,
                variants: variants.map((v) => ({
                  ...v,
                  valueType,
                  valueText: v.isControl ? sample[valueType][0] : sample[valueType][1],
                })),
              });
            }}
            className="w-40"
          >
            {(Object.keys(VALUE_TYPE_LABEL) as ValueType[]).map((type) => (
              <option key={type} value={type}>
                {VALUE_TYPE_LABEL[type]}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex items-center gap-2">
          <span
            className={cn('text-xs tabular-nums', total === 100 ? 'text-fg-3' : 'text-status-warn')}
            aria-live="polite"
          >
            Total {total}%
          </span>
          <Button size="sm" variant="ghost" onClick={even}>
            Split evenly
          </Button>
        </div>
      </div>
      <ul className="space-y-3">
        {variants.map((variant, index) => {
          const id = `variant-${index}`;
          const parsed = parseTypedValue(draft.valueType, variant.valueText);
          return (
            <li key={index} className="space-y-3 rounded-md bg-bg-subtle p-3 hairline">
              <div className="flex flex-wrap items-center gap-2">
                {variant.isControl ? <Tag>Control</Tag> : <Tag>Variant</Tag>}
                <span className="min-w-0 flex-1 truncate text-sm text-fg">
                  {variant.name || 'Unnamed'}
                </span>
                {!variant.isControl && variants.length > 2 ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${variant.name || 'variant'}`}
                    onClick={() => remove(index)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" htmlFor={`${id}-name`}>
                  <Input
                    id={`${id}-name`}
                    value={variant.name}
                    maxLength={100}
                    onChange={(event) => update(index, { name: event.target.value })}
                  />
                </Field>
                <Field
                  label="Key"
                  htmlFor={`${id}-key`}
                  error={
                    VARIANT_KEY_PATTERN.test(variant.key)
                      ? undefined
                      : 'PascalCase, starting with a letter'
                  }
                >
                  <Input
                    id={`${id}-key`}
                    value={variant.key}
                    maxLength={40}
                    className="font-mono"
                    aria-invalid={!VARIANT_KEY_PATTERN.test(variant.key)}
                    onChange={(event) => update(index, { key: event.target.value })}
                  />
                </Field>
              </div>
              <Field label={`Allocation: ${variant.allocation}%`} htmlFor={`${id}-allocation`}>
                <div className="flex items-center gap-3">
                  <input
                    id={`${id}-allocation`}
                    type="range"
                    min={1}
                    max={100 - (variants.length - 1)}
                    value={variant.allocation}
                    onChange={(event) => setAllocation(index, Number(event.target.value))}
                    className="flex-1 accent-[var(--color-accent)]"
                  />
                  <Input
                    aria-label={`${variant.name || 'Variant'} allocation percent`}
                    type="number"
                    min={1}
                    max={100}
                    value={variant.allocation}
                    onChange={(event) => setAllocation(index, Number(event.target.value))}
                    className="w-20"
                  />
                </div>
              </Field>
              <ValueEditor
                id={`${id}-value`}
                type={draft.valueType}
                text={variant.valueText}
                error={parsed.ok ? undefined : parsed.error}
                onChange={(valueText) => update(index, { valueText })}
              />
            </li>
          );
        })}
      </ul>
      {variants.length < MAX_VARIANTS ? (
        <Button size="sm" variant="secondary" onClick={add}>
          <Plus aria-hidden />
          Add variant
        </Button>
      ) : (
        <p className="text-xs text-fg-3">Up to four variants besides the control.</p>
      )}
      {issues.variants ? <p className="text-xs text-danger">{issues.variants}</p> : null}
    </div>
  );
}

/** Type-aware input for a config value. */
export function ValueEditor({
  id,
  label = 'Value',
  type,
  text,
  error,
  options,
  onChange,
  hint,
}: {
  id: string;
  label?: string;
  type: ValueType;
  text: string;
  error?: string | undefined;
  options?: string[] | undefined;
  onChange: (text: string) => void;
  hint?: ReactNode;
}) {
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint}>
      {type === 'BOOLEAN' ? (
        <Select
          id={id}
          value={text === 'true' ? 'true' : 'false'}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="true">true</option>
          <option value="false">false</option>
        </Select>
      ) : type === 'JSON' ? (
        <Textarea
          id={id}
          value={text}
          spellCheck={false}
          aria-invalid={Boolean(error)}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : type === 'STRING' && options?.length ? (
        <Select id={id} value={text} onChange={(e) => onChange(e.target.value)}>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          id={id}
          value={text}
          type={type === 'NUMBER' ? 'number' : 'text'}
          inputMode={type === 'NUMBER' ? 'decimal' : undefined}
          maxLength={type === 'STRING' ? 2000 : undefined}
          className="font-mono"
          aria-invalid={Boolean(error)}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

function Metrics({ draft, set, issues }: StepProps) {
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="text-xs font-medium text-fg-2">Primary metric</legend>
        <p className="mt-1 text-xs text-fg-3">
          The one number that decides whether the change worked.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {EXPERIMENT_METRICS.map((metric) => (
            <label
              key={metric}
              className={cn(
                'flex cursor-pointer gap-3 rounded-md px-3 py-2.5 hairline',
                draft.primaryMetric === metric ? 'bg-surface-3' : 'bg-bg-subtle hover:bg-surface-2',
              )}
            >
              <input
                type="radio"
                name="primary"
                checked={draft.primaryMetric === metric}
                onChange={() =>
                  set({
                    primaryMetric: metric,
                    guardrails: draft.guardrails.filter((m) => m !== metric),
                  })
                }
                className="mt-1 accent-[var(--color-accent)]"
              />
              <span>
                <span className="block text-sm text-fg">{METRIC[metric].label}</span>
                <span className="block text-xs text-fg-3">{METRIC[metric].description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-xs font-medium text-fg-2">Guardrails</legend>
        <p className="mt-1 text-xs text-fg-3">
          Numbers that must not get worse. shipLua warns if a variant harms one. Up to five.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXPERIMENT_METRICS.filter((m) => m !== draft.primaryMetric).map((metric) => {
            const on = draft.guardrails.includes(metric);
            return (
              <label
                key={metric}
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm hairline',
                  on ? 'bg-surface-3 text-fg' : 'text-fg-2 hover:bg-surface-2',
                )}
                title={METRIC[metric].description}
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && draft.guardrails.length >= 5}
                  className="accent-[var(--color-accent)]"
                  onChange={() =>
                    set({
                      guardrails: on
                        ? draft.guardrails.filter((m) => m !== metric)
                        : [...draft.guardrails, metric],
                    })
                  }
                />
                {METRIC[metric].label}
              </label>
            );
          })}
        </div>
        {issues.guardrails ? <p className="mt-2 text-xs text-danger">{issues.guardrails}</p> : null}
      </fieldset>
      <Field
        label="Smallest change worth detecting (%)"
        htmlFor="exp-mde"
        error={issues.mde}
        hint="Relative to control, e.g. 5 means a 5% lift. Smaller changes need more players to see. Optional; used for the sample size."
      >
        <Input
          id="exp-mde"
          type="number"
          min={0.5}
          max={100}
          step={0.5}
          value={draft.mdePercent}
          className="w-32"
          aria-invalid={Boolean(issues.mde)}
          onChange={(event) => set({ mdePercent: event.target.value })}
        />
      </Field>
    </div>
  );
}

function Schedule({ draft, set, issues }: StepProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field
        label="Planned start"
        htmlFor="exp-start"
        hint="Optional. With a start time you can schedule it instead of starting by hand."
      >
        <Input
          id="exp-start"
          type="datetime-local"
          value={draft.plannedStartAt}
          onChange={(event) => set({ plannedStartAt: event.target.value })}
        />
      </Field>
      <Field
        label="Planned end"
        htmlFor="exp-end"
        error={issues.end}
        hint="Optional. Stop it when the sample size is reached."
      >
        <Input
          id="exp-end"
          type="datetime-local"
          value={draft.plannedEndAt}
          aria-invalid={Boolean(issues.end)}
          onChange={(event) => set({ plannedEndAt: event.target.value })}
        />
      </Field>
      <p className="text-xs text-fg-3 sm:col-span-2">
        Times are in your time zone. Run for at least a full week so weekday and weekend players are
        both counted.
      </p>
    </div>
  );
}

function Review({ draft }: { draft: Draft }) {
  const { org } = useOrg();
  const { projectId } = useParams<{ projectId: string }>();
  const segments = useSegments(org.id, projectId);
  const segmentName = draft.segmentId
    ? (segments.data?.find((s) => s.id === draft.segmentId)?.name ?? 'Selected segment')
    : 'All players';
  const rows: [string, ReactNode][] = [
    ['Name', draft.name || '—'],
    [
      'Key',
      <code key="k" className="font-mono">
        {draft.key}
      </code>,
    ],
    ['Hypothesis', draft.hypothesis || 'None'],
    ['Audience', `${segmentName}, ${draft.enrollmentPercent}% enrolled`],
    ['Target build', draft.targetBuild || 'Any build'],
    ['Primary metric', METRIC[draft.primaryMetric].label],
    ['Guardrails', draft.guardrails.map((m) => METRIC[m].label).join(', ') || 'None'],
    ['Smallest change', draft.mdePercent ? `${draft.mdePercent}%` : 'Not set'],
    [
      'Schedule',
      draft.plannedStartAt
        ? `${new Date(draft.plannedStartAt).toLocaleString()}${draft.plannedEndAt ? ` to ${new Date(draft.plannedEndAt).toLocaleString()}` : ''}`
        : 'Started by hand',
    ],
  ];
  return (
    <div className="space-y-5">
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[160px_minmax(0,1fr)]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-xs text-fg-3 sm:pt-0.5">{label}</dt>
            <dd className="min-w-0 break-words text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      <div>
        <p className="text-xs font-medium text-fg-2">Variants</p>
        <ul className="mt-2 divide-y divide-line rounded-md hairline">
          {draft.variants.map((v) => {
            const parsed = parseTypedValue(draft.valueType, v.valueText);
            return (
              <li key={v.key} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-fg">
                  {v.name} {v.isControl ? <Tag>Control</Tag> : null}
                </span>
                <span className="font-mono text-xs text-fg-2">
                  {parsed.ok ? previewValue(parsed.value) : v.valueText}
                </span>
                <span className="w-12 text-right text-xs text-fg tabular-nums">
                  {v.allocation}%
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="rounded-md bg-bg-subtle px-3 py-2 text-xs leading-5 text-fg-2 hairline">
        This saves a draft. Starting it later changes what live players get, and needs an owner,
        admin or project manager.
      </p>
    </div>
  );
}
