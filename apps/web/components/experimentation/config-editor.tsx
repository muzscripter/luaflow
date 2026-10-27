'use client';

import type { RemoteConfigDto, SaveRemoteConfigRequest } from '@luaflow/contracts';
import { Archive, ArrowDown, ArrowUp, History, Info, Loader2, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Panel, Skeleton, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import {
  useConfig,
  useConfigVersions,
  useExperimentationMutations,
  useSegments,
} from '@/lib/experimentation';
import {
  CONFIG_KEY_PATTERN,
  constraintIssue,
  formatTypedValue,
  moveItem,
  parseTypedValue,
  VALUE_TYPE_LABEL,
  type Constraints,
  type ValueType,
} from '@/lib/experimentation-values';
import { ValueEditor } from './experiment-wizard';
import { ConfirmDialog, Drawer, ExpHeader, readApiError, StatusChip } from './parts';

type JsonValue = SaveRemoteConfigRequest['defaultValue'];

interface RuleDraft {
  segmentId: string;
  rolloutPercent: number;
  valueText: string;
  startsAt: string;
  endsAt: string;
  enabled: boolean;
  active?: boolean;
}

interface Draft {
  key: string;
  description: string;
  valueType: ValueType;
  defaultText: string;
  min: string;
  max: string;
  options: string;
  useTest: boolean;
  testText: string;
  rules: RuleDraft[];
  note: string;
}

const SAMPLE: Record<ValueType, string> = {
  BOOLEAN: 'false',
  NUMBER: '1',
  STRING: '',
  JSON: '{\n  \n}',
};

function toLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const fromLocal = (value: string) => (value ? new Date(value).toISOString() : null);

function draftFrom(config?: RemoteConfigDto): Draft {
  if (!config) {
    return {
      key: '',
      description: '',
      valueType: 'NUMBER',
      defaultText: SAMPLE.NUMBER,
      min: '',
      max: '',
      options: '',
      useTest: false,
      testText: SAMPLE.NUMBER,
      rules: [],
      note: '',
    };
  }
  const type = config.valueType;
  return {
    key: config.key,
    description: config.description ?? '',
    valueType: type,
    defaultText: formatTypedValue(type, config.defaultValue),
    min: config.constraints?.min?.toString() ?? '',
    max: config.constraints?.max?.toString() ?? '',
    options: config.constraints?.options?.join(', ') ?? '',
    useTest: config.testValue !== null && config.testValue !== undefined,
    testText: formatTypedValue(type, config.testValue ?? (type === 'JSON' ? {} : SAMPLE[type])),
    rules: [...config.rules]
      .sort((a, b) => a.priority - b.priority)
      .map((r) => ({
        segmentId: r.segment?.id ?? '',
        rolloutPercent: r.rolloutPercent,
        valueText: formatTypedValue(type, r.value),
        startsAt: toLocal(r.startsAt),
        endsAt: toLocal(r.endsAt),
        enabled: r.enabled,
        active: r.active,
      })),
    note: '',
  };
}

function constraintsOf(draft: Draft): Constraints | null {
  if (draft.valueType === 'NUMBER' && (draft.min || draft.max)) {
    return {
      ...(draft.min ? { min: Number(draft.min) } : {}),
      ...(draft.max ? { max: Number(draft.max) } : {}),
    };
  }
  if (draft.valueType === 'STRING') {
    const options = draft.options
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (options.length) return { options };
  }
  return null;
}

/** Field id → problem, for everything the API would refuse or the constraints forbid. */
function validate(draft: Draft): Record<string, string> {
  const issues: Record<string, string> = {};
  if (!CONFIG_KEY_PATTERN.test(draft.key)) {
    issues.key =
      'Use PascalCase like StartingCoins: 2 to 64 letters, digits or _, starting with a letter.';
  }
  const constraints = constraintsOf(draft);
  if (
    constraints?.min !== undefined &&
    constraints.max !== undefined &&
    constraints.min > constraints.max
  ) {
    issues.max = 'The maximum must be at least the minimum.';
  }
  const check = (id: string, text: string) => {
    const parsed = parseTypedValue(draft.valueType, text);
    if (!parsed.ok) issues[id] = parsed.error;
    else {
      const problem = constraintIssue(draft.valueType, parsed.value, constraints);
      if (problem) issues[id] = problem;
    }
  };
  check('default', draft.defaultText);
  if (draft.useTest) check('test', draft.testText);
  draft.rules.forEach((rule, index) => {
    check(`rule-${index}-value`, rule.valueText);
    if (
      !Number.isInteger(rule.rolloutPercent) ||
      rule.rolloutPercent < 1 ||
      rule.rolloutPercent > 100
    ) {
      issues[`rule-${index}-rollout`] = 'Use 1 to 100%.';
    }
    if (rule.startsAt && rule.endsAt && new Date(rule.endsAt) <= new Date(rule.startsAt)) {
      issues[`rule-${index}-ends`] = 'The end must be after the start.';
    }
  });
  return issues;
}

function toRequest(draft: Draft): SaveRemoteConfigRequest {
  const value = (text: string) => {
    const parsed = parseTypedValue(draft.valueType, text);
    return (parsed.ok ? parsed.value : text) as JsonValue;
  };
  return {
    key: draft.key,
    description: draft.description.trim() || null,
    valueType: draft.valueType,
    defaultValue: value(draft.defaultText),
    constraints: constraintsOf(draft),
    testValue: draft.useTest ? value(draft.testText) : null,
    rules: draft.rules.map((rule) => ({
      segmentId: rule.segmentId || null,
      rolloutPercent: rule.rolloutPercent,
      value: value(rule.valueText),
      startsAt: fromLocal(rule.startsAt),
      endsAt: fromLocal(rule.endsAt),
      enabled: rule.enabled,
    })),
    note: draft.note.trim() || null,
  };
}

export function NewConfigPage() {
  const { projectId } = useParams<{ projectId: string }>();
  return <ConfigEditor projectId={projectId} />;
}

export function ConfigDetailPage() {
  const { projectId, configId } = useParams<{ projectId: string; configId: string }>();
  const { org } = useOrg();
  const config = useConfig(org.id, projectId, configId);
  return (
    <QueryState
      query={config}
      notFound="This config doesn’t exist, or it belongs to another experience."
    >
      {(data) => (
        <ConfigEditor key={`${data.id}-${data.version}`} projectId={projectId} config={data} />
      )}
    </QueryState>
  );
}

function ConfigEditor({ projectId, config }: { projectId: string; config?: RemoteConfigDto }) {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const { saveConfig, archiveConfig } = useExperimentationMutations(org.id, projectId, csrfToken);
  const segments = useSegments(org.id, projectId);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(config));
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const editable = can('remote_config.publish') && config?.status !== 'ARCHIVED';
  const base = href(`/experiences/${projectId}/configs`);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setRule = (index: number, patch: Partial<RuleDraft>) =>
    set({ rules: draft.rules.map((r, i) => (i === index ? { ...r, ...patch } : r)) });
  const constraints = constraintsOf(draft);
  const segmentOptions = (segments.data ?? []).filter(
    (s) => s.status === 'ACTIVE' || draft.rules.some((r) => r.segmentId === s.id),
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(draft);
    setIssues(found);
    setError(null);
    if (Object.keys(found).length) {
      setError('Fix the highlighted fields before saving.');
      return;
    }
    try {
      const saved = await saveConfig.mutateAsync({
        ...(config ? { id: config.id } : {}),
        body: toRequest(draft),
      });
      toast({
        title: config ? `Saved ${draft.key}` : `Created ${draft.key}`,
        description: saved?.version ? `Version ${saved.version} is live.` : undefined,
      });
      if (!config && saved?.id) router.replace(`${base}/${saved.id}`);
    } catch (caught) {
      const read = readApiError(
        caught,
        'The config was not saved. Check your connection and try again.',
      );
      setIssues(read.fields);
      setError(read.message);
    }
  }

  return (
    <>
      <ExpHeader
        projectId={projectId}
        crumbs={[{ label: 'Remote configs', href: base }]}
        title={config ? <span className="font-mono">{config.key}</span> : 'New remote config'}
        meta={
          config ? (
            <>
              <span className="font-mono">v{config.version}</span>
              {config.status === 'ARCHIVED' ? <StatusChip tone="idle" label="Archived" /> : null}
              {config.overriddenBy ? (
                <Link
                  href={href(`/experiences/${projectId}/experiments/${config.overriddenBy.id}`)}
                  className="hover:text-fg"
                >
                  <StatusChip tone="accent" label={`Overridden by ${config.overriddenBy.name}`} />
                </Link>
              ) : null}
              <span>Updated {timeAgo(config.updatedAt)}</span>
            </>
          ) : undefined
        }
        actions={
          config ? (
            <>
              <Button variant="ghost" onClick={() => setVersionsOpen(true)}>
                <History aria-hidden />
                Versions
              </Button>
              {editable ? (
                <Button variant="ghost" onClick={() => setArchiving(true)}>
                  <Archive aria-hidden />
                  Archive
                </Button>
              ) : null}
            </>
          ) : null
        }
      />
      <PageBody width="wide">
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-6">
          <fieldset disabled={!editable} className="min-w-0 space-y-6">
            <Panel title="Value">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Key"
                  htmlFor="config-key"
                  error={issues.key}
                  hint={
                    config
                      ? 'Keys can’t change; your game reads values by key.'
                      : 'PascalCase, e.g. CoinMultiplier'
                  }
                >
                  <Input
                    id="config-key"
                    value={draft.key}
                    readOnly={Boolean(config)}
                    maxLength={64}
                    className="font-mono"
                    placeholder="CoinMultiplier"
                    aria-invalid={Boolean(issues.key)}
                    onChange={(e) => set({ key: e.target.value })}
                  />
                </Field>
                <Field
                  label="Type"
                  htmlFor="config-type"
                  hint={config ? 'The type is fixed once created.' : undefined}
                >
                  <Select
                    id="config-type"
                    value={draft.valueType}
                    disabled={Boolean(config)}
                    onChange={(e) => {
                      const valueType = e.target.value as ValueType;
                      set({
                        valueType,
                        defaultText: SAMPLE[valueType],
                        testText: SAMPLE[valueType],
                        rules: draft.rules.map((r) => ({ ...r, valueText: SAMPLE[valueType] })),
                      });
                    }}
                  >
                    {(Object.keys(VALUE_TYPE_LABEL) as ValueType[]).map((type) => (
                      <option key={type} value={type}>
                        {VALUE_TYPE_LABEL[type]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="sm:col-span-2">
                  <Field
                    label="Description"
                    htmlFor="config-description"
                    hint="Optional. What it controls in the game."
                  >
                    <Input
                      id="config-description"
                      value={draft.description}
                      maxLength={500}
                      onChange={(e) => set({ description: e.target.value })}
                    />
                  </Field>
                </div>
                {draft.valueType === 'NUMBER' ? (
                  <>
                    <Field label="Minimum" htmlFor="config-min" hint="Optional">
                      <Input
                        id="config-min"
                        type="number"
                        value={draft.min}
                        onChange={(e) => set({ min: e.target.value })}
                      />
                    </Field>
                    <Field label="Maximum" htmlFor="config-max" hint="Optional" error={issues.max}>
                      <Input
                        id="config-max"
                        type="number"
                        value={draft.max}
                        aria-invalid={Boolean(issues.max)}
                        onChange={(e) => set({ max: e.target.value })}
                      />
                    </Field>
                  </>
                ) : null}
                {draft.valueType === 'STRING' ? (
                  <div className="sm:col-span-2">
                    <Field
                      label="Allowed values"
                      htmlFor="config-options"
                      hint="Optional, comma-separated. Values outside the list are refused."
                    >
                      <Input
                        id="config-options"
                        value={draft.options}
                        placeholder="easy, normal, hard"
                        onChange={(e) => set({ options: e.target.value })}
                      />
                    </Field>
                  </div>
                ) : null}
                <div className="sm:col-span-2">
                  <ValueEditor
                    id="config-default"
                    label="Default value"
                    type={draft.valueType}
                    text={draft.defaultText}
                    options={constraints?.options}
                    error={issues.default}
                    hint="What every player gets when no rule matches."
                    onChange={(defaultText) => set({ defaultText })}
                  />
                </div>
                <div className="space-y-3 sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm text-fg">
                    <input
                      type="checkbox"
                      checked={draft.useTest}
                      onChange={(e) => set({ useTest: e.target.checked })}
                      className="accent-[var(--color-accent)]"
                    />
                    Use a different value for test keys
                  </label>
                  {draft.useTest ? (
                    <ValueEditor
                      id="config-test"
                      label="Test value"
                      type={draft.valueType}
                      text={draft.testText}
                      options={constraints?.options}
                      error={issues.test}
                      hint="Studio sessions that send with a test key get this value."
                      onChange={(testText) => set({ testText })}
                    />
                  ) : null}
                </div>
              </div>
            </Panel>

            <Panel
              title="Rules"
              description="Checked from top to bottom. The first rule that matches a player wins; players who match none get the default."
              bodyClassName="space-y-3"
            >
              <p className="flex gap-2 rounded-md bg-bg-subtle px-3 py-2 text-xs leading-5 text-fg-2 hairline">
                <Info className="mt-0.5 size-3.5 shrink-0 text-fg-3" aria-hidden />
                Experiments override rules: while an experiment on {draft.key || 'this key'} runs,
                its enrolled players get their variant’s value no matter what the rules say.
              </p>
              {draft.rules.length === 0 ? (
                <p className="py-2 text-sm text-fg-3">No rules. Everyone gets the default value.</p>
              ) : (
                <ol className="space-y-3">
                  {draft.rules.map((rule, index) => {
                    const id = `rule-${index}`;
                    return (
                      <li
                        key={index}
                        className={cn(
                          'rounded-md bg-bg-subtle p-3 hairline',
                          !rule.enabled && 'opacity-70',
                        )}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-fg-3">#{index + 1}</span>
                          {rule.active ? <StatusChip tone="ok" label="Active now" /> : null}
                          {!rule.enabled ? <Tag>Off</Tag> : null}
                          <label className="ml-auto flex items-center gap-2 text-xs text-fg-2">
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              onChange={(e) => setRule(index, { enabled: e.target.checked })}
                              className="accent-[var(--color-accent)]"
                            />
                            Enabled
                          </label>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Move rule ${index + 1} up`}
                            disabled={index === 0}
                            onClick={() => set({ rules: moveItem(draft.rules, index, -1) })}
                          >
                            <ArrowUp aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Move rule ${index + 1} down`}
                            disabled={index === draft.rules.length - 1}
                            onClick={() => set({ rules: moveItem(draft.rules, index, 1) })}
                          >
                            <ArrowDown aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove rule ${index + 1}`}
                            onClick={() =>
                              set({ rules: draft.rules.filter((_, i) => i !== index) })
                            }
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field label="Segment" htmlFor={`${id}-segment`}>
                            <Select
                              id={`${id}-segment`}
                              value={rule.segmentId}
                              onChange={(e) => setRule(index, { segmentId: e.target.value })}
                            >
                              <option value="">All players</option>
                              {segmentOptions.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <Field
                            label="Rollout"
                            htmlFor={`${id}-rollout`}
                            error={issues[`${id}-rollout`]}
                            hint="Share of matching players who get this value."
                          >
                            <div className="flex items-center gap-2">
                              <Input
                                id={`${id}-rollout`}
                                type="number"
                                min={1}
                                max={100}
                                value={rule.rolloutPercent}
                                className="w-24"
                                aria-invalid={Boolean(issues[`${id}-rollout`])}
                                onChange={(e) =>
                                  setRule(index, {
                                    rolloutPercent: Math.round(Number(e.target.value)),
                                  })
                                }
                              />
                              <span className="text-xs text-fg-3">%</span>
                            </div>
                          </Field>
                          <div className="sm:col-span-2">
                            <ValueEditor
                              id={`${id}-value`}
                              type={draft.valueType}
                              text={rule.valueText}
                              options={constraints?.options}
                              error={issues[`${id}-value`]}
                              onChange={(valueText) => setRule(index, { valueText })}
                            />
                          </div>
                          <Field label="Starts" htmlFor={`${id}-starts`} hint="Optional">
                            <Input
                              id={`${id}-starts`}
                              type="datetime-local"
                              value={rule.startsAt}
                              onChange={(e) => setRule(index, { startsAt: e.target.value })}
                            />
                          </Field>
                          <Field
                            label="Ends"
                            htmlFor={`${id}-ends`}
                            hint="Optional"
                            error={issues[`${id}-ends`]}
                          >
                            <Input
                              id={`${id}-ends`}
                              type="datetime-local"
                              value={rule.endsAt}
                              aria-invalid={Boolean(issues[`${id}-ends`])}
                              onChange={(e) => setRule(index, { endsAt: e.target.value })}
                            />
                          </Field>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              {draft.rules.length < 20 ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    set({
                      rules: [
                        ...draft.rules,
                        {
                          segmentId: '',
                          rolloutPercent: 100,
                          valueText: draft.defaultText,
                          startsAt: '',
                          endsAt: '',
                          enabled: true,
                        },
                      ],
                    })
                  }
                >
                  <Plus aria-hidden />
                  Add rule
                </Button>
              ) : (
                <p className="text-xs text-fg-3">A config can have up to 20 rules.</p>
              )}
            </Panel>
          </fieldset>

          {editable ? (
            <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 hairline sm:flex-row sm:items-end">
              <div className="flex-1">
                <Field
                  label="Change note"
                  htmlFor="config-note"
                  hint="Optional. Shown in the version history."
                >
                  <Input
                    id="config-note"
                    value={draft.note}
                    maxLength={300}
                    placeholder="Weekend double coins"
                    onChange={(e) => set({ note: e.target.value })}
                  />
                </Field>
              </div>
              <Button type="submit" variant="primary" disabled={saveConfig.isPending}>
                {saveConfig.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                {config ? 'Publish new version' : 'Create config'}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-fg-3">
              {config?.status === 'ARCHIVED'
                ? 'Archived configs are read-only.'
                : 'Publishing configs needs a developer, project manager, admin or owner.'}
            </p>
          )}
          <FormError message={error} />
          {editable ? (
            <p className="text-xs text-fg-3">
              Publishing changes what live players get on the next refresh. Every publish is a new
              version you can roll back.
            </p>
          ) : null}
        </form>
      </PageBody>
      {config ? (
        <>
          <VersionsDrawer
            projectId={projectId}
            config={config}
            open={versionsOpen}
            onOpenChange={setVersionsOpen}
          />
          <ConfirmDialog
            open={archiving}
            onOpenChange={setArchiving}
            title={`Archive ${config.key}?`}
            confirmLabel="Archive config"
            danger
            pending={archiveConfig.isPending}
            error={
              archiveConfig.error
                ? readApiError(archiveConfig.error, 'The config was not archived.').message
                : null
            }
            onConfirm={() =>
              archiveConfig.mutate(config.id, {
                onSuccess: () => {
                  setArchiving(false);
                  toast({ title: `Archived ${config.key}` });
                  router.push(base);
                },
              })
            }
          >
            <p>
              Live servers stop receiving {config.key}. Make sure the game has its own fallback
              value before you archive it.
            </p>
          </ConfirmDialog>
        </>
      ) : null}
    </>
  );
}

function VersionsDrawer({
  projectId,
  config,
  open,
  onOpenChange,
}: {
  projectId: string;
  config: RemoteConfigDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const versions = useConfigVersions(org.id, projectId, config.id, open);
  const { rollbackConfig } = useExperimentationMutations(org.id, projectId, csrfToken);
  const toast = useToast();
  const [target, setTarget] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        title="Versions"
        description={`Every publish of ${config.key}, newest first.`}
      >
        {versions.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : versions.isError ? (
          <p className="text-sm text-fg-3">
            {readApiError(versions.error, 'Versions could not be loaded.').message}
          </p>
        ) : versions.data.length === 0 ? (
          <p className="text-sm text-fg-3">No earlier versions.</p>
        ) : (
          <ol className="divide-y divide-line">
            {[...versions.data]
              .sort((a, b) => b.version - a.version)
              .map((v) => (
                <li key={v.version} className="flex items-start gap-3 py-3">
                  <span className="font-mono text-xs text-fg">v{v.version}</span>
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="text-fg-2">{v.note ?? 'No note'}</p>
                    <p className="mt-0.5 text-fg-3">
                      {v.changedBy ? `${v.changedBy}, ` : ''}
                      <span title={formatDateTime(v.changedAt)}>{timeAgo(v.changedAt)}</span>
                    </p>
                  </div>
                  {v.version === config.version ? (
                    <StatusChip tone="ok" label="Current" />
                  ) : can('remote_config.publish') && config.status === 'ACTIVE' ? (
                    <Button size="sm" variant="ghost" onClick={() => setTarget(v.version)}>
                      Roll back
                    </Button>
                  ) : null}
                </li>
              ))}
          </ol>
        )}
      </Drawer>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(next) => {
          if (!next) {
            setTarget(null);
            setError(null);
          }
        }}
        title={`Roll back to v${target ?? ''}?`}
        confirmLabel="Roll back"
        pending={rollbackConfig.isPending}
        error={error}
        onConfirm={() => {
          if (target === null) return;
          rollbackConfig.mutate(
            { id: config.id, version: target },
            {
              onSuccess: () => {
                toast({
                  title: `Rolled back ${config.key}`,
                  description: `Now serving v${target}’s values.`,
                });
                setTarget(null);
                onOpenChange(false);
              },
              onError: (caught) =>
                setError(readApiError(caught, 'Nothing changed. Try again.').message),
            },
          );
        }}
      >
        <p>
          The default, rules and test value from v{target ?? ''} are published as a new version.
          Live players get them on the next refresh. Versions in between stay in the history.
        </p>
      </ConfirmDialog>
    </>
  );
}
