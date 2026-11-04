'use client';

import type { ExperimentDto } from '@luaflow/contracts';
import { playbookEntry } from '@luaflow/playbook';
import { Loader2, Pencil, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea } from '@/components/ui/field';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format';
import {
  allowedTransitions,
  DECISION_LABEL,
  EXPERIMENT_STATUS,
  METRIC,
  TRANSITION_COPY,
  useExperiment,
  useExperimentationMutations,
  type Decision,
  type TransitionAction,
} from '@/lib/experimentation';
import { previewValue } from '@/lib/experimentation-values';
import { ExperimentResults } from './experiment-results';
import { ExperimentWizard } from './experiment-wizard';
import { ConfirmDialog, ExpHeader, readApiError, StatusChip } from './parts';

export function NewExperimentPage() {
  return <ExperimentWizard />;
}

export function ExperimentDetailPage() {
  return (
    <Suspense>
      <Detail />
    </Suspense>
  );
}

function Detail() {
  const { projectId, experimentId } = useParams<{ projectId: string; experimentId: string }>();
  const { org, href } = useOrg();
  const router = useRouter();
  const editing = useSearchParams().get('edit') === '1';
  const experiment = useExperiment(org.id, projectId, experimentId);
  const self = href(`/experiences/${projectId}/experiments/${experimentId}`);
  return (
    <QueryState
      query={experiment}
      notFound="This experiment doesn’t exist, or it belongs to another experience."
    >
      {(data) =>
        editing && (data.status === 'DRAFT' || data.status === 'SCHEDULED') ? (
          <ExperimentWizard experiment={data} onDone={() => router.replace(self)} />
        ) : (
          <ExperimentView experiment={data} onEdit={() => router.push(`${self}?edit=1`)} />
        )
      }
    </QueryState>
  );
}

function ExperimentView({ experiment, onEdit }: { experiment: ExperimentDto; onEdit: () => void }) {
  const { projectId } = useParams<{ projectId: string }>();
  const { href, can } = useOrg();
  const [action, setAction] = useState<TransitionAction | null>(null);
  const status = EXPERIMENT_STATUS[experiment.status];
  // An AI draft is accepted first; only then can it be scheduled or started.
  const transitions =
    can('experiment.launch') && !experiment.proposalPending ? allowedTransitions(experiment) : [];
  const editable =
    can('experiment.manage') &&
    (experiment.status === 'DRAFT' || experiment.status === 'SCHEDULED');

  return (
    <>
      <ExpHeader
        projectId={projectId}
        crumbs={[{ label: 'Experiments', href: href(`/experiences/${projectId}/experiments`) }]}
        title={experiment.name}
        meta={
          <>
            <StatusChip
              tone={status.tone}
              label={status.label}
              pulse={experiment.status === 'RUNNING'}
            />
            <span className="font-mono">{experiment.key}</span>
            <span>Updated {timeAgo(experiment.updatedAt)}</span>
          </>
        }
        actions={
          <>
            {editable ? (
              <Button variant="ghost" onClick={onEdit}>
                <Pencil aria-hidden />
                Edit
              </Button>
            ) : null}
            {transitions.map((t, index) => (
              <Button
                key={t}
                variant={
                  index === 0 && t !== 'cancel' && t !== 'archive'
                    ? 'primary'
                    : TRANSITION_COPY[t].danger
                      ? 'danger'
                      : 'secondary'
                }
                onClick={() => setAction(t)}
              >
                {TRANSITION_COPY[t].label}
              </Button>
            ))}
          </>
        }
      />
      <PageBody width="wide" className="space-y-6">
        {experiment.proposalPending ? <ProposalPanel experiment={experiment} /> : null}
        {!can('experiment.launch') && experiment.status !== 'ARCHIVED' ? (
          <p className="text-xs text-fg-3">
            Starting, stopping and deciding need an owner, admin or project manager.
          </p>
        ) : null}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Overview experiment={experiment} />
          <VariantsPanel experiment={experiment} />
        </div>
        <ExperimentResults experiment={experiment} />
        {experiment.status === 'COMPLETED' || experiment.decision ? (
          <DecisionPanel experiment={experiment} />
        ) : null}
      </PageBody>
      <TransitionDialog experiment={experiment} action={action} onClose={() => setAction(null)} />
    </>
  );
}

function Overview({ experiment }: { experiment: ExperimentDto }) {
  const rows: [string, ReactNode][] = [
    ['Hypothesis', experiment.hypothesis ?? <span className="text-fg-3">None written</span>],
    [
      'Audience',
      `${experiment.segment?.name ?? 'All players'}, ${experiment.enrollmentPercent}% enrolled`,
    ],
    ['Target build', experiment.targetBuild ?? 'Any build'],
    ['Primary metric', METRIC[experiment.primaryMetric].label],
    [
      'Guardrails',
      experiment.guardrailMetrics.length
        ? experiment.guardrailMetrics.map((m) => METRIC[m].label).join(', ')
        : 'None',
    ],
    [
      'Smallest change',
      experiment.plannedMde === null ? 'Not set' : `${(experiment.plannedMde * 100).toFixed(1)}%`,
    ],
    [
      'Schedule',
      experiment.startedAt
        ? `Started ${formatDateTime(experiment.startedAt)}${experiment.endedAt ? `, ended ${formatDateTime(experiment.endedAt)}` : ''}`
        : experiment.plannedStartAt
          ? `Planned ${formatDateTime(experiment.plannedStartAt)}${experiment.plannedEndAt ? ` to ${formatDateTime(experiment.plannedEndAt)}` : ''}`
          : 'Not scheduled',
    ],
    ['Players exposed', formatNumber(experiment.exposures)],
    ...(experiment.playbookRef
      ? ([['Checklist idea', <PlaybookIdea key="idea" entry={experiment.playbookRef} />]] as [
          string,
          ReactNode,
        ][])
      : []),
    ...(experiment.proposedBy
      ? ([['Drafted by', `${experiment.proposedBy} (AI)`]] as [string, ReactNode][])
      : []),
    ...(experiment.approvedBy
      ? ([['Started by', experiment.approvedBy]] as [string, ReactNode][])
      : []),
  ];
  return (
    <Panel title="Overview">
      {experiment.description ? (
        <p className="mb-4 text-sm leading-6 text-fg-2">{experiment.description}</p>
      ) : null}
      <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-[130px_minmax(0,1fr)]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-xs text-fg-3 sm:pt-0.5">{label}</dt>
            <dd className="min-w-0 break-words text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function PlaybookIdea({ entry }: { entry: string }) {
  const { projectId } = useParams<{ projectId: string }>();
  const { href } = useOrg();
  return (
    <Link
      href={href(`/experiences/${projectId}/checklist`)}
      className="text-fg underline-offset-2 hover:underline"
    >
      {playbookEntry(entry)?.title ?? entry}
    </Link>
  );
}

/** An AI-drafted test waits here until a person accepts it as their draft or dismisses it. */
function ProposalPanel({ experiment }: { experiment: ExperimentDto }) {
  const { org, csrfToken, can, href } = useOrg();
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const toast = useToast();
  const { acceptProposal, dismissProposal } = useExperimentationMutations(
    org.id,
    projectId,
    csrfToken,
  );
  const [error, setError] = useState<string | null>(null);
  const busy = acceptProposal.isPending || dismissProposal.isPending;
  return (
    <CollapsiblePanel
      foldKey={`lf:proposals-folded:${org.id}:experiment:${experiment.id}`}
      title={
        <span className="inline-flex items-center gap-2">
          <Sparkles aria-hidden className="size-3.5 text-fg-3" />
          Proposed by AI
        </span>
      }
      description={`${experiment.proposedBy} drafted this test. Check the variants, metric and dates, edit anything that does not fit the game, then accept it as your draft. Nothing reaches players until someone with update rights starts it.${can('experiment.manage') ? '' : ' Someone who can manage experiments decides on it.'}`}
    >
      <FormError message={error} />
      {can('experiment.manage') ? (
        <div className="mt-1 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => {
              setError(null);
              acceptProposal.mutate(experiment.id, {
                onSuccess: () => toast({ title: 'Accepted as your draft' }),
                onError: (caught) =>
                  setError(readApiError(caught, 'The draft was not accepted.').message),
              });
            }}
          >
            {acceptProposal.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Accept draft
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setError(null);
              dismissProposal.mutate(experiment.id, {
                onSuccess: () => {
                  toast({ title: 'Proposal dismissed', description: experiment.name });
                  router.replace(href(`/experiences/${projectId}/experiments`));
                },
                onError: (caught) =>
                  setError(readApiError(caught, 'The draft was not dismissed.').message),
              });
            }}
          >
            Dismiss
          </Button>
        </div>
      ) : null}
    </CollapsiblePanel>
  );
}

function VariantsPanel({ experiment }: { experiment: ExperimentDto }) {
  return (
    <Panel title="Variants" description={`Values sent for ${experiment.key}`} bodyClassName="p-0">
      <ul className="divide-y divide-line">
        {experiment.variants.map((variant) => (
          <li key={variant.key} className="space-y-2 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-fg">{variant.name}</span>
              {variant.isControl ? <Tag>Control</Tag> : null}
              <span className="text-xs text-fg tabular-nums">{variant.allocation}%</span>
            </div>
            <div className="h-1 rounded-full bg-surface-3" aria-hidden>
              <div
                className={
                  variant.isControl ? 'h-1 rounded-full bg-fg-3' : 'h-1 rounded-full bg-accent'
                }
                style={{ width: `${variant.allocation}%` }}
              />
            </div>
            <p className="flex justify-between gap-3 text-xs">
              <span className="font-mono text-fg-3">{variant.key}</span>
              <span className="min-w-0 truncate font-mono text-fg-2">
                {previewValue(variant.value, 60)}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function TransitionDialog({
  experiment,
  action,
  onClose,
}: {
  experiment: ExperimentDto;
  action: TransitionAction | null;
  onClose: () => void;
}) {
  const { org, csrfToken } = useOrg();
  const { projectId } = useParams<{ projectId: string }>();
  const { transition } = useExperimentationMutations(org.id, projectId, csrfToken);
  const toast = useToast();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const copy = action ? TRANSITION_COPY[action] : null;
  return (
    <ConfirmDialog
      open={action !== null}
      onOpenChange={(open) => {
        if (!open) {
          setNote('');
          setError(null);
          onClose();
        }
      }}
      title={copy?.title ?? ''}
      confirmLabel={copy?.confirm ?? 'Confirm'}
      danger={copy?.danger ?? false}
      pending={transition.isPending}
      error={error}
      onConfirm={() => {
        if (!action) return;
        transition.mutate(
          { id: experiment.id, action, ...(note.trim() ? { note: note.trim() } : {}) },
          {
            onSuccess: () => {
              toast({ title: `${copy?.label ?? 'Updated'}: ${experiment.name}` });
              setNote('');
              onClose();
            },
            onError: (caught) =>
              setError(readApiError(caught, 'Nothing changed. Try again.').message),
          },
        );
      }}
    >
      <p>{copy?.body}</p>
      {action === 'start' || action === 'schedule' ? (
        <p>
          Audience: {experiment.segment?.name ?? 'all players'}, {experiment.enrollmentPercent}%
          enrolled
          {experiment.targetBuild ? `, build ${experiment.targetBuild}` : ''}.
        </p>
      ) : null}
      <Field label="Note for the activity log" htmlFor="transition-note" hint="Optional">
        <Textarea
          id="transition-note"
          value={note}
          maxLength={1000}
          className="min-h-16 font-sans text-sm"
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
    </ConfirmDialog>
  );
}

function DecisionPanel({ experiment }: { experiment: ExperimentDto }) {
  const { org, csrfToken, can } = useOrg();
  const { projectId } = useParams<{ projectId: string }>();
  const { decide } = useExperimentationMutations(org.id, projectId, csrfToken);
  const toast = useToast();
  const candidates = experiment.variants.filter((v) => !v.isControl);
  const [decision, setDecision] = useState<Decision>('INCONCLUSIVE');
  const [variantKey, setVariantKey] = useState(candidates[0]?.key ?? '');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (experiment.decision) {
    const shipped = experiment.variants.find((v) => v.key === experiment.decisionVariant);
    return (
      <Panel title="Decision">
        <p className="text-sm text-fg">
          {DECISION_LABEL[experiment.decision]}
          {shipped ? `: ${shipped.name}` : ''}
        </p>
        {experiment.decisionNote ? (
          <p className="mt-1 text-sm leading-6 text-fg-2">{experiment.decisionNote}</p>
        ) : null}
      </Panel>
    );
  }
  if (!can('experiment.launch')) {
    return (
      <Panel title="Decision">
        <p className="text-sm text-fg-3">No decision recorded yet.</p>
      </Panel>
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    decide.mutate(
      {
        id: experiment.id,
        body: {
          decision,
          variantKey: decision === 'SHIP_VARIANT' ? variantKey : null,
          note: note.trim() || null,
        },
      },
      {
        onSuccess: () => toast({ title: 'Decision recorded' }),
        onError: (caught) => setError(readApiError(caught, 'The decision was not saved.').message),
      },
    );
  }

  return (
    <Panel
      title="Record a decision"
      description="What the studio will do with this result. It is kept with the experiment for later."
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:max-w-lg">
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-fg-2">Decision</legend>
          {(Object.keys(DECISION_LABEL) as Decision[]).map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm text-fg">
              <input
                type="radio"
                name="decision"
                checked={decision === value}
                onChange={() => setDecision(value)}
                className="accent-[var(--color-accent)]"
              />
              {DECISION_LABEL[value]}
            </label>
          ))}
        </fieldset>
        {decision === 'SHIP_VARIANT' ? (
          <Field
            label="Variant to ship"
            htmlFor="decision-variant"
            hint="Recording this does not change any config. Update the remote config to roll it out."
          >
            <Select
              id="decision-variant"
              value={variantKey}
              onChange={(e) => setVariantKey(e.target.value)}
            >
              {candidates.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Note" htmlFor="decision-note" hint="Optional. Why, in a sentence or two.">
          <Textarea
            id="decision-note"
            value={note}
            maxLength={1000}
            className="min-h-16 font-sans text-sm"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <FormError message={error} />
        <div>
          <Button type="submit" variant="primary" disabled={decide.isPending}>
            Record decision
          </Button>
        </div>
      </form>
    </Panel>
  );
}
