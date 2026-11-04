'use client';

import type { SegmentDefinition, SegmentDto } from '@luaflow/contracts';
import { Archive, Camera, Copy, Loader2, RefreshCw, Sparkles, Users } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { Panel, Skeleton } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format';
import {
  formatEstimate,
  useDebounced,
  useExperimentationMutations,
  useRecountSegmentSize,
  useSegment,
  useSegmentEstimate,
  useSegments,
  useSegmentSize,
  useSegmentSnapshots,
} from '@/lib/experimentation';
import { decodeSegmentDraft } from '@/lib/segment-draft';
import {
  cleanDefinition,
  countConditions,
  definitionIssues,
  describeNode,
  newDefinition,
  type GroupNode,
} from '@/lib/experimentation-tree';
import { ConditionEditor } from './condition-editor';
import { ConfirmDialog, ExpHeader, readApiError, StatusChip } from './parts';
import { SEGMENTS_HELP, usedByText } from './segments-page';

/**
 * /segments/new, optionally `?from=<id>` to duplicate or `?draft=<encoded>` to start from a
 * suggestion (a funnel drop-off). Nothing is saved until the person creates it.
 */
export function NewSegmentPage() {
  return (
    <Suspense>
      <NewSegment />
    </Suspense>
  );
}

function NewSegment() {
  const { projectId } = useParams<{ projectId: string }>();
  const { org } = useOrg();
  const params = useSearchParams();
  const from = params.get('from') ?? undefined;
  const draft = useMemo(() => decodeSegmentDraft(params.get('draft')), [params]);
  const source = useSegment(org.id, projectId, from);
  if (from) {
    return (
      <QueryState query={source} notFound="The segment to duplicate no longer exists.">
        {(segment) => (
          <SegmentBuilder
            projectId={projectId}
            initial={{
              name: `Copy of ${segment.name}`.slice(0, 100),
              description: segment.description,
              definition: segment.definition,
            }}
          />
        )}
      </QueryState>
    );
  }
  return (
    <SegmentBuilder
      projectId={projectId}
      suggested={Boolean(draft)}
      initial={draft ?? { name: '', description: null, definition: newDefinition() }}
    />
  );
}

export function SegmentDetailPage() {
  const { projectId, segmentId } = useParams<{ projectId: string; segmentId: string }>();
  const { org } = useOrg();
  const segment = useSegment(org.id, projectId, segmentId);
  return (
    <QueryState
      query={segment}
      notFound="This segment doesn’t exist, or it belongs to another experience."
    >
      {(data) => (
        <SegmentBuilder
          key={data.id}
          projectId={projectId}
          segment={data}
          initial={{ name: data.name, description: data.description, definition: data.definition }}
        />
      )}
    </QueryState>
  );
}

function SegmentBuilder({
  projectId,
  segment,
  initial,
  suggested = false,
}: {
  projectId: string;
  segment?: SegmentDto;
  initial: { name: string; description: string | null; definition: SegmentDefinition };
  /** Prefilled from a suggestion (for example a funnel drop-off), not typed by the person. */
  suggested?: boolean;
}) {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const { saveSegment, archiveSegment } = useExperimentationMutations(org.id, projectId, csrfToken);
  const editable = can('segment.manage') && segment?.status !== 'ARCHIVED';
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description ?? '');
  const [tree, setTree] = useState<GroupNode>(initial.definition);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [archiving, setArchiving] = useState(false);
  const issues = useMemo(() => definitionIssues(tree), [tree]);
  const base = href(`/experiences/${projectId}/segments`);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    if (!name.trim()) {
      setFieldErrors({ name: 'Give the segment a name.' });
      return;
    }
    if (issues.length) {
      setError(issues[0] ?? null);
      return;
    }
    try {
      const saved = await saveSegment.mutateAsync({
        ...(segment ? { id: segment.id } : {}),
        body: {
          name: name.trim(),
          description: description.trim() || null,
          definition: cleanDefinition(tree),
        },
      });
      toast.success(
        segment ? 'Segment saved' : 'Segment created',
        segment ? name.trim() : `${name.trim()} is in your segments. Counting members now.`,
      );
      if (!segment && saved?.id) router.replace(`${base}/${saved.id}`);
    } catch (caught) {
      const read = readApiError(
        caught,
        'The segment was not saved. Check your connection and try again.',
      );
      setFieldErrors(read.fields);
      setError(read.message);
    }
  }

  return (
    <>
      <ExpHeader
        projectId={projectId}
        crumbs={[{ label: 'Segments', href: base }]}
        help={SEGMENTS_HELP}
        title={segment ? segment.name : 'New segment'}
        description={
          segment
            ? (segment.description ?? undefined)
            : 'Describe a group of players once, then target experiments and remote configs at it.'
        }
        meta={
          segment ? (
            <>
              {segment.status === 'ARCHIVED' ? <StatusChip tone="idle" label="Archived" /> : null}
              <span>{usedByText(segment)}</span>
              <span>Updated {timeAgo(segment.updatedAt)}</span>
            </>
          ) : undefined
        }
        actions={
          segment && can('segment.manage') ? (
            <>
              <Button variant="ghost" onClick={() => router.push(`${base}/new?from=${segment.id}`)}>
                <Copy aria-hidden />
                Duplicate
              </Button>
              {segment.status === 'ACTIVE' ? (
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
        <form
          onSubmit={(event) => void onSubmit(event)}
          noValidate
          className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start"
        >
          <div className="min-w-0 space-y-6">
            {segment ? <SegmentSummary projectId={projectId} segment={segment} /> : null}
            {suggested ? (
              <p className="flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-fg-2 hairline">
                <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0 text-brand" />
                Suggested from a funnel drop-off: players who did the earlier step but not the next
                one. Check the conditions and the size, then create it.
              </p>
            ) : null}
            <Panel title={segment ? 'Edit details' : 'Details'}>
              <fieldset disabled={!editable} className="grid gap-4">
                <Field label="Name" htmlFor="segment-name" error={fieldErrors.name}>
                  <Input
                    id="segment-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={100}
                    required
                    placeholder="Engaged non-payers"
                    aria-invalid={Boolean(fieldErrors.name)}
                  />
                </Field>
                <Field label="Description" htmlFor="segment-description" hint="Optional">
                  <Textarea
                    id="segment-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    maxLength={500}
                    className="min-h-16 font-sans text-sm"
                    placeholder="Players with 5+ sessions who have not bought anything yet"
                  />
                </Field>
              </fieldset>
            </Panel>
            <Panel
              title="Conditions"
              description="Built from each player’s shipLua totals and the events your game sends."
            >
              <ConditionEditor root={tree} onChange={setTree} disabled={!editable} />
              {issues.length ? (
                <ul className="mt-4 space-y-1 text-xs text-status-warn">
                  {issues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          </div>
          <div className="space-y-4 lg:sticky lg:top-6">
            <EstimateCard projectId={projectId} tree={tree} issues={issues} />
            {editable ? (
              <div className="space-y-3">
                <FormError message={error} />
                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={saveSegment.isPending}
                >
                  {saveSegment.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  {segment ? 'Save changes' : 'Create segment'}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-fg-3">
                {segment?.status === 'ARCHIVED'
                  ? 'Archived segments are read-only. Duplicate it to make changes.'
                  : 'Your role can view segments but not change them.'}
              </p>
            )}
            {segment ? <Snapshots projectId={projectId} segment={segment} /> : null}
            <OtherSegments projectId={projectId} currentId={segment?.id} />
          </div>
        </form>
      </PageBody>
      {segment ? (
        <ConfirmDialog
          open={archiving}
          onOpenChange={setArchiving}
          title={`Archive ${segment.name}?`}
          confirmLabel="Archive segment"
          pending={archiveSegment.isPending}
          error={
            archiveSegment.error
              ? readApiError(archiveSegment.error, 'The segment was not archived.').message
              : null
          }
          onConfirm={() =>
            archiveSegment.mutate(segment.id, {
              onSuccess: () => {
                setArchiving(false);
                toast.success('Segment archived', segment.name);
                router.push(base);
              },
            })
          }
        >
          <p>
            It leaves the list of segments you can pick for new experiments and rules.{' '}
            {segment.usedBy.experiments || segment.usedBy.configRules
              ? `It is still used by ${usedByText(segment).toLowerCase()}, which keep working.`
              : 'Nothing uses it right now.'}
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function EstimateCard({
  projectId,
  tree,
  issues,
}: {
  projectId: string;
  tree: GroupNode;
  issues: string[];
}) {
  const { org, csrfToken } = useOrg();
  const ready = issues.length === 0 ? cleanDefinition(tree) : null;
  const settled = useDebounced(ready ? JSON.stringify(ready) : null, 600);
  const definition = useMemo(
    () => (settled ? (JSON.parse(settled) as SegmentDefinition) : null),
    [settled],
  );
  const estimate = useSegmentEstimate(org.id, projectId, definition, csrfToken);
  const conditions = countConditions(tree);

  return (
    <Panel title="Estimated size" actions={<Users className="size-4 text-fg-3" aria-hidden />}>
      <div aria-live="polite">
        {!ready ? (
          <p className="text-sm text-fg-3">Finish the conditions to see how many players match.</p>
        ) : estimate.isError ? (
          <p className="text-sm text-fg-3">
            {readApiError(estimate.error, 'The estimate could not be loaded.').message}
          </p>
        ) : !estimate.data ? (
          <LoadingState label="Estimating…" className="p-0" />
        ) : (
          <>
            <p className="text-lg font-semibold tracking-[-0.02em] text-fg tabular-nums">
              {formatEstimate(estimate.data)}
            </p>
            <p className="mt-1 text-xs text-fg-3">
              Out of {formatNumber(estimate.data.activePlayers)} players seen in the last 30 days.
              {estimate.isFetching
                ? ' Updating…'
                : ` Estimated ${timeAgo(estimate.data.estimatedAt)}.`}
            </p>
          </>
        )}
      </div>
      <p className="mt-3 border-t border-line pt-3 text-2xs text-fg-3">
        {conditions} {conditions === 1 ? 'condition' : 'conditions'}. Membership is worked out on
        shipLua’s servers; your game never sees segment rules or other players’ data.
      </p>
    </Panel>
  );
}

function Snapshots({ projectId, segment }: { projectId: string; segment: SegmentDto }) {
  const { org, csrfToken, can } = useOrg();
  const snapshots = useSegmentSnapshots(org.id, projectId, segment.id);
  const { takeSnapshot } = useExperimentationMutations(org.id, projectId, csrfToken);
  const toast = useToast();
  return (
    <Panel
      title="Snapshots"
      description="Who was in the segment at a moment in time."
      actions={
        can('segment.manage') && segment.status === 'ACTIVE' ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={takeSnapshot.isPending}
            onClick={() =>
              takeSnapshot.mutate(segment.id, {
                onSuccess: () => toast.success('Snapshot taken'),
                onError: (caught) =>
                  toast.error(
                    'No snapshot taken',
                    readApiError(caught, 'Try again in a moment.').message,
                  ),
              })
            }
          >
            <Camera aria-hidden />
            Take
          </Button>
        ) : null
      }
    >
      {snapshots.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : snapshots.isError ? (
        <p className="text-sm text-fg-3">
          {readApiError(snapshots.error, 'Snapshots could not be loaded.').message}
        </p>
      ) : snapshots.data.length === 0 ? (
        <p className="text-sm text-fg-3">No snapshots yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {snapshots.data.map((snap, index) => {
            const at = snap.takenAt ?? snap.createdAt;
            return (
              <li key={snap.id ?? index} className="flex justify-between gap-3 py-2 text-xs">
                <span className="text-fg-2">{at ? formatDateTime(at) : 'Unknown time'}</span>
                <span className="text-fg tabular-nums">
                  {typeof snap.size === 'number' ? `${formatNumber(snap.size)} players` : '—'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** Member count (cached on the server, counted again on request) and the rule in plain words. */
function SegmentSummary({ projectId, segment }: { projectId: string; segment: SegmentDto }) {
  const { org } = useOrg();
  const size = useSegmentSize(org.id, projectId, segment.id);
  const recount = useRecountSegmentSize(org.id, projectId, segment.id);
  const counting = size.isFetching || recount.isPending;
  return (
    <Panel
      title="Members"
      description="Who is in this segment now. The count is reused for 15 minutes, then counted again."
      actions={
        <Button
          size="sm"
          variant="ghost"
          aria-label="Count again"
          disabled={counting}
          onClick={() => recount.mutate()}
        >
          <RefreshCw aria-hidden className={counting ? 'animate-spin' : undefined} />
        </Button>
      }
    >
      <div aria-live="polite">
        {size.isPending ? (
          <Skeleton className="h-10 w-48" />
        ) : size.isError ? (
          <p className="text-sm text-fg-3">
            {readApiError(size.error, 'The member count could not be loaded.').message}
          </p>
        ) : (
          <>
            <p className="text-2xl font-semibold tracking-[-0.02em] text-fg tabular-nums">
              {formatEstimate(size.data)}
            </p>
            <p className="mt-1 text-xs text-fg-3">
              Out of {formatNumber(size.data.activePlayers)} players seen in the last 30 days.
              Counted {timeAgo(size.data.estimatedAt)}.
            </p>
            {recount.isError ? (
              <p role="alert" className="mt-1 text-xs text-warn">
                {
                  readApiError(recount.error, 'Counting again did not work. Try in a minute.')
                    .message
                }
              </p>
            ) : null}
          </>
        )}
      </div>
      <div className="mt-4 border-t border-line pt-3">
        <p className="text-xs font-medium text-fg-2">
          Players where {segment.definition.op === 'and' ? 'all' : 'any'} of these are true
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg marker:text-fg-4">
          {segment.definition.conditions.map((node, index) => (
            <li key={index} className="break-words">
              {describeNode(node)}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

/** The experience's other segments, so the create page shows what already exists. */
function OtherSegments({ projectId, currentId }: { projectId: string; currentId?: string }) {
  const { org, href } = useOrg();
  const segments = useSegments(org.id, projectId);
  const others = (segments.data ?? []).filter((s) => s.id !== currentId);
  if (segments.isPending) return <Skeleton className="h-24 w-full" />;
  if (others.length === 0) return null;
  return (
    <CollapsiblePanel
      foldKey={`lf:panel-folded:${org.id}:other-segments`}
      title={currentId ? 'Other segments' : 'Existing segments'}
    >
      <ul className="divide-y divide-line">
        {others.slice(0, 8).map((s) => (
          <li key={s.id} className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
            <Link
              href={href(`/experiences/${projectId}/segments/${s.id}`)}
              className="min-w-0 truncate text-fg hover:underline"
            >
              {s.name}
            </Link>
            <span className="shrink-0 text-fg-3 tabular-nums">
              {s.lastSize === null ? '—' : `~${formatNumber(s.lastSize)}`}
            </span>
          </li>
        ))}
      </ul>
      {others.length > 8 ? (
        <Link
          href={href(`/experiences/${projectId}/segments`)}
          className="mt-2 inline-block text-xs text-fg-2 underline underline-offset-2"
        >
          All {others.length} segments
        </Link>
      ) : null}
    </CollapsiblePanel>
  );
}
