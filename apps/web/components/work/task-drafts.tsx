'use client';

import type {
  AcceptTaskDraftRequest,
  TaskDetailDto,
  TaskDraftDto,
  TaskDraftListDto,
  UpdateDetails as UpdateDetailsDto,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Loader2, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useState, type ReactNode } from 'react';
import { Confirmation } from '@/components/ai/confirmation';
import { Plan, PlanSteps, planScope } from '@/components/ai/plan';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDateTime, plural, timeAgo } from '@/lib/format';
import { eventWindow } from '@/lib/liveops';
import { PRIORITY_LABEL, STATUS_LABEL, formatDay, workKeys } from '@/lib/work';
import { AlwaysAllowPlans } from '@/components/settings/plan-settings';
import { PriorityIcon } from './icons';
import {
  PlanDocsReview,
  StepAssignee,
  StepTitleInput,
  acceptRequest,
  toggled,
  usePlanReviews,
  type PlanReview,
} from './plan-review';
import { useWorkLookups } from './task-parts';

export const draftsKey = (orgId: string) => ['orgs', orgId, 'work', 'drafts'] as const;

export function useTaskDrafts(orgId: string) {
  return useQuery({
    queryKey: draftsKey(orgId),
    queryFn: async () => (await apiFetch<TaskDraftListDto>(`/orgs/${orgId}/task-drafts`)).items,
  });
}

/**
 * Proposals from Claude Code, Codex, Cursor or a shipLua agent. Nothing reaches the board until
 * someone who can write tasks accepts it. Text here came from an AI tool, so it is shown as
 * plain text only. Dismissing hides the proposal at once and only tells the server when the
 * Undo toast closes; `onChanged` lets the caller refresh whatever list it came from.
 */
export function DraftList({
  items,
  onAccepted,
  onChanged,
  confirmDecisions = false,
}: {
  items: TaskDraftDto[];
  onAccepted?: (number: number) => void;
  onChanged?: () => void;
  /** The Approvals inbox: Approve and Reject, each confirmed first; Reject has no undo. */
  confirmDecisions?: boolean;
}) {
  const { org, can, csrfToken, href } = useOrg();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  // What the person changed on each plan: every step starts ticked, docs kept, picks suggested.
  const reviews = usePlanReviews();
  const stepsOf = (draft: TaskDraftDto) => {
    const count = planTasks(draft)?.length ?? 0;
    const off = reviews.of(draft.id).skipped;
    return Array.from({ length: count }, (_, index) => index + 1).filter((n) => !off.includes(n));
  };
  const toggleStep = (draftId: string, step: number) =>
    reviews.change(draftId, (review) => ({ skipped: toggled(review.skipped, step) }));
  const canDecide = (draft: TaskDraftDto) =>
    can('agent.approval.decide.development') &&
    can('task.write') &&
    (draft.kind !== 'RELEASE_PLAN' || can('release.manage')) &&
    (draft.kind !== 'EVENT_PLAN' || can('liveops.manage')) &&
    // A game update with a lead-up event creates that event too.
    (!gameUpdate(draft)?.preUpdateEvent || can('liveops.manage'));
  const refresh = () => {
    onChanged?.();
    return queryClient.invalidateQueries({ queryKey: workKeys.all(org.id) });
  };
  const fail = (caught: unknown) =>
    setError(caught instanceof ApiError ? caught.message : 'That did not work. Try again.');

  const accept = useMutation({
    mutationFn: ({ id, body }: { id: string; body: AcceptTaskDraftRequest }) =>
      apiFetch<{ draft: TaskDraftDto; task: TaskDetailDto | null }>(
        `/orgs/${org.id}/task-drafts/${id}/accept`,
        { method: 'POST', body, csrfToken },
      ),
    onSuccess: ({ draft, task }) => {
      setError(null);
      if (task && draft.kind === 'TASK') onAccepted?.(task.number);
      if (draft.kind === 'WORK_PLAN') {
        toast({
          title: 'Plan accepted',
          description: plural(draft.createdTasks.filter(Boolean).length, 'task') + ' created',
        });
      }
      if (draft.created) {
        toast({
          title: draft.created.type === 'release' ? 'Update created' : 'Event created',
          description: draft.created.name,
        });
      }
    },
    onError: fail,
    onSettled: refresh,
  });
  const reject = async (draft: TaskDraftDto) => {
    const ok = await confirm({
      title: 'Reject this proposal?',
      description:
        'Nothing changes. The proposal closes, and the audit log records that you rejected it.',
      confirmLabel: 'Reject',
      tone: 'danger',
    });
    if (!ok) return;
    setHidden((ids) => [...ids, draft.id]);
    apiFetch(`/orgs/${org.id}/task-drafts/${draft.id}/dismiss`, { method: 'POST', csrfToken })
      .then(
        () => {
          setError(null);
          toast({ title: 'Proposal rejected', description: draft.title });
        },
        (caught: unknown) => {
          setHidden((ids) => ids.filter((id) => id !== draft.id));
          fail(caught);
        },
      )
      .finally(() => void refresh());
  };
  const approve = async (draft: TaskDraftDto, body: AcceptTaskDraftRequest) => {
    if (confirmDecisions) {
      const ok = await confirm({
        title: 'Approve this proposal?',
        description: `${APPROVE_EFFECT[draft.kind]} It is done as you, and the audit log records that you approved it.`,
        confirmLabel: 'Approve',
      });
      if (!ok) return;
    }
    accept.mutate({ id: draft.id, body });
  };
  const dismiss = (draft: TaskDraftDto) => {
    if (confirmDecisions) {
      void reject(draft);
      return;
    }
    setHidden((ids) => [...ids, draft.id]);
    toast({
      title: 'Proposal dismissed',
      description: draft.title,
      undo: () => setHidden((ids) => ids.filter((id) => id !== draft.id)),
      commit: () => {
        apiFetch(`/orgs/${org.id}/task-drafts/${draft.id}/dismiss`, { method: 'POST', csrfToken })
          .then(() => setError(null), fail)
          .finally(() => void refresh());
      },
    });
  };

  const yes = confirmDecisions ? 'Approved' : 'Accepted';
  const [minimized, setMinimized] = useState<string[]>([]);
  const visible = items.filter((draft) => !hidden.includes(draft.id));
  const toggleMinimized = (id: string) =>
    setMinimized((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <>
      <FormError message={error} />
      <ul className="space-y-2">
        {visible.map((draft) => {
          const busy = accept.isPending && accept.variables?.id === draft.id;
          const plan = planTasks(draft);
          const chosen = stepsOf(draft);
          const review = reviews.of(draft.id);
          const decided = draft.status !== 'PENDING';
          const collapsed = minimized.includes(draft.id);
          const createdHref = draft.created
            ? href(
                draft.created.type === 'release'
                  ? `/updates/${draft.created.id}`
                  : `/liveops/${draft.created.id}`,
              )
            : null;
          const requester = `${draft.source} ${gameUpdate(draft) ? 'proposes a game update' : ASKS[draft.kind]} for ${draft.proposedBy.displayName}, ${timeAgo(draft.createdAt)}`;
          const actions = decided ? (
            <span className="text-xs text-fg-3">
              {draft.status === 'ACCEPTED' ? (
                draft.created && createdHref ? (
                  <>
                    {yes}.{' '}
                    <Link
                      href={createdHref}
                      className="text-fg-2 underline-offset-2 hover:underline"
                    >
                      Open {draft.created.name}
                    </Link>
                  </>
                ) : draft.kind === 'WORK_PLAN' ? (
                  `${yes}, ${plural(draft.createdTasks.filter(Boolean).length, 'task')} created`
                ) : (
                  `${yes}${draft.taskNumber ? ` as task #${draft.taskNumber}` : ''}`
                )
              ) : confirmDecisions ? (
                'Rejected'
              ) : (
                'Dismissed'
              )}
            </span>
          ) : canDecide(draft) ? (
            <>
              <Button
                variant={confirmDecisions ? 'primary' : 'secondary'}
                size="sm"
                disabled={busy || (plan !== null && plan.length > 0 && chosen.length === 0)}
                onClick={() =>
                  void approve(draft, plan ? acceptRequest(draft, plan, chosen, review) : {})
                }
              >
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                {plan && chosen.length < plan.length
                  ? `${confirmDecisions ? 'Approve' : ACCEPT_LABEL[draft.kind]} with ${plural(chosen.length, 'step')}`
                  : confirmDecisions
                    ? 'Approve'
                    : ACCEPT_LABEL[draft.kind]}
              </Button>
              {plan && plan.length > 0 && !collapsed ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  aria-pressed={review.editing}
                  onClick={() =>
                    reviews.change(draft.id, (current) => ({ editing: !current.editing }))
                  }
                >
                  {review.editing ? 'Done editing' : 'Edit'}
                </Button>
              ) : null}
              <Button
                variant={confirmDecisions ? 'danger' : 'ghost'}
                size="sm"
                disabled={busy}
                onClick={() => dismiss(draft)}
              >
                {confirmDecisions ? 'Reject' : plan ? 'Skip' : 'Dismiss'}
              </Button>
            </>
          ) : draft.kind === 'RELEASE_PLAN' || draft.kind === 'EVENT_PLAN' ? (
            <span className="text-xs text-fg-3">
              {draft.kind === 'RELEASE_PLAN'
                ? 'Someone who manages updates decides on this.'
                : 'Someone who manages LiveOps decides on this.'}
            </span>
          ) : null;
          const onToggle =
            !decided && canDecide(draft) ? (step: number) => toggleStep(draft.id, step) : undefined;
          const minimize = (
            <MinimizeToggle
              collapsed={collapsed}
              onToggle={() => toggleMinimized(draft.id)}
              label={draft.title}
            />
          );
          if (collapsed) {
            return (
              <li key={draft.id}>
                <MinimizedProposal
                  title={draft.title}
                  meta={requester}
                  kind={gameUpdate(draft) ? 'Game update' : PLAN_KIND[draft.kind]}
                  actions={
                    <>
                      {minimize}
                      {actions}
                    </>
                  }
                />
              </li>
            );
          }
          if (plan && draft.payload && draft.payload.kind !== 'TASK_UPDATE') {
            return (
              <li key={draft.id}>
                <Plan
                  kind={
                    <span className="flex min-w-0 items-center gap-1.5">
                      {minimize}
                      <span className="min-w-0 truncate">
                        {gameUpdate(draft) ? 'Game update' : PLAN_KIND[draft.kind]}
                      </span>
                    </span>
                  }
                  title={draft.title}
                  objective={
                    'objective' in draft.payload.plan ? draft.payload.plan.objective : undefined
                  }
                  meta={[planWhen(draft), planScope(plan)].filter(Boolean).join(' ')}
                  state={
                    draft.status === 'PENDING'
                      ? 'review'
                      : draft.status === 'ACCEPTED'
                        ? 'accepted'
                        : 'dismissed'
                  }
                  requester={requester}
                  actions={actions}
                >
                  <PlanBody
                    draft={draft}
                    selected={chosen}
                    onToggle={onToggle}
                    review={review}
                    onReview={
                      onToggle ? (patch) => reviews.change(draft.id, () => patch) : undefined
                    }
                  />
                </Plan>
              </li>
            );
          }
          return (
            <li key={draft.id}>
              <Confirmation
                requester={
                  <span className="flex items-center gap-1.5">
                    {minimize}
                    <span className="min-w-0 truncate">{requester}</span>
                  </span>
                }
                title={
                  <span className="flex items-start gap-2">
                    {draft.kind === 'TASK' ? (
                      <PriorityIcon priority={draft.priority} title className="mt-0.5 shrink-0" />
                    ) : null}
                    <span className="min-w-0">{draft.title}</span>
                  </span>
                }
                actions={actions}
              >
                <DraftBody draft={draft} selected={chosen} onToggle={onToggle} />
              </Confirmation>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function MinimizeToggle({
  collapsed,
  onToggle,
  label,
}: {
  collapsed: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={!collapsed}
      aria-label={collapsed ? `Expand proposal: ${label}` : `Minimize proposal: ${label}`}
      onClick={onToggle}
      className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-3 hover:bg-surface-3 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    >
      <ChevronDown
        aria-hidden
        className={cn('size-3.5 transition-transform duration-200', collapsed && '-rotate-90')}
      />
    </button>
  );
}

/** One-line view of a proposal: title, who asked, and accept/dismiss still reachable. */
function MinimizedProposal({
  title,
  meta,
  kind,
  actions,
}: {
  title: ReactNode;
  meta: ReactNode;
  kind: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md bg-bg-subtle px-3 py-2 hairline shadow-[inset_2px_0_0_0_var(--color-accent)]">
      <div className="min-w-0 flex-1">
        <p className="truncate text-2xs text-fg-3">
          {kind}
          <span className="mx-1.5 text-fg-4">·</span>
          {meta}
        </p>
        <p className="truncate text-sm text-fg">{title}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

const ASKS: Record<TaskDraftDto['kind'], string> = {
  TASK: 'wants to add a task',
  TASK_UPDATE: 'wants to change a task',
  RELEASE_PLAN: 'proposes an update plan',
  EVENT_PLAN: 'proposes a LiveOps event plan',
  WORK_PLAN: 'proposes a plan of tasks',
};

const PLAN_KIND: Record<TaskDraftDto['kind'], string> = {
  TASK: 'Task',
  TASK_UPDATE: 'Task change',
  RELEASE_PLAN: 'Update plan',
  EVENT_PLAN: 'LiveOps event plan',
  WORK_PLAN: 'Work plan',
};

/** The go-live details when a release plan is a planned game update. */
export function gameUpdate(draft: TaskDraftDto): UpdateDetailsDto | null {
  return draft.payload?.kind === 'RELEASE_PLAN' ? (draft.payload.plan.update ?? null) : null;
}

/** The plan's date line, e.g. "Target Oct 31." */
function planWhen(draft: TaskDraftDto): string | null {
  const payload = draft.payload;
  if (!payload || payload.kind === 'TASK_UPDATE') return null;
  if (payload.kind === 'RELEASE_PLAN' && payload.plan.update)
    return `Goes live ${formatDateTime(payload.plan.update.releaseAt)}.`;
  if (payload.kind === 'RELEASE_PLAN')
    return payload.plan.targetDate
      ? `Target ${formatDay(payload.plan.targetDate)}.`
      : 'No target date.';
  if (payload.kind === 'EVENT_PLAN') return `${eventWindow(payload.plan)}.`;
  return null;
}

/** A plan's steps inside the Plan card; the header already carries objective and scope. */
function PlanBody({
  draft,
  selected,
  onToggle,
  review,
  onReview,
}: {
  draft: TaskDraftDto;
  selected: number[];
  onToggle: ((step: number) => void) | undefined;
  review: PlanReview;
  /** Set while the person may still change the plan. */
  onReview: ((patch: Partial<PlanReview>) => void) | undefined;
}) {
  const payload = draft.payload;
  if (!payload || payload.kind === 'TASK_UPDATE') return null;
  const decided = draft.status !== 'PENDING';
  const description = 'description' in payload.plan ? payload.plan.description : undefined;
  const tasks = payload.plan.tasks;
  return (
    <>
      {description ? (
        <p className="mt-1.5 line-clamp-3 text-xs whitespace-pre-line text-fg-2">{description}</p>
      ) : null}
      {tasks.length > 0 ? (
        <PlanSteps
          steps={tasks}
          selected={selected}
          onToggle={onToggle}
          created={draft.createdTasks}
          decided={decided}
          renderTitle={
            onReview && review.editing
              ? (step, title) => (
                  <StepTitleInput
                    step={step}
                    title={title}
                    value={review.titles[step]}
                    onChange={(next) => onReview({ titles: { ...review.titles, [step]: next } })}
                  />
                )
              : (step, title) => review.titles[step]?.trim() || title
          }
          aside={
            onReview
              ? (step) => (
                  <StepAssignee
                    step={step}
                    suggested={tasks[step - 1]?.assigneeId}
                    value={review.assignees[step]}
                    noAssign={review.noAssign}
                    onChange={(assigneeId) => {
                      const next = { ...review.assignees };
                      if (assigneeId === undefined) delete next[step];
                      else next[step] = assigneeId;
                      onReview({ assignees: next });
                    }}
                  />
                )
              : undefined
          }
        />
      ) : null}
      {!decided && onReview && tasks.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-2xs text-fg-3">
          <span>
            {tasks.length > 1 ? 'Untick any step you do not want. ' : ''}Accepted steps become real
            tasks.
          </span>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={review.noAssign}
              onChange={(event) => onReview({ noAssign: event.target.checked })}
              className="size-3.5 accent-[var(--color-accent)]"
            />
            Don’t assign anyone
          </label>
        </div>
      ) : null}
      <PlanDocsReview
        draft={draft}
        skipped={review.skippedDocs}
        onToggle={
          onReview
            ? (doc) => onReview({ skippedDocs: toggled(review.skippedDocs, doc) })
            : undefined
        }
      />
      {payload.kind === 'EVENT_PLAN' && payload.plan.promotionPlan ? (
        <p className="mt-1.5 line-clamp-2 text-xs text-fg-3">
          Promotion: {payload.plan.promotionPlan}
        </p>
      ) : null}
      {payload.kind === 'RELEASE_PLAN' && payload.plan.update ? (
        <UpdateDetails update={payload.plan.update} />
      ) : null}
      <Links draft={draft} />
      {!decided && onReview && draft.agentRunId ? <AlwaysAllowPlans /> : null}
    </>
  );
}

/** When a planned game update goes live and why, its codes, lead-up event and evidence. */
function UpdateDetails({ update }: { update: UpdateDetailsDto }) {
  const lead = update.preUpdateEvent;
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
      <dt className="text-fg-3">Goes live</dt>
      <dd className="text-fg">
        {formatDateTime(update.releaseAt)}
        <span className="block text-fg-3">{update.timingReason}</span>
      </dd>
      {lead ? (
        <>
          <dt className="text-fg-3">Lead-up</dt>
          <dd className="text-fg">
            {lead.name}, {formatDateTime(lead.startsAt)} to {formatDateTime(lead.endsAt)}
            {lead.promotionPlan ? (
              <span className="block text-fg-3">{lead.promotionPlan}</span>
            ) : null}
          </dd>
        </>
      ) : null}
      {update.codes && update.codes.length > 0 ? (
        <>
          <dt className="text-fg-3">Codes</dt>
          <dd className="flex flex-wrap gap-1">
            {update.codes.map((code) => (
              <Tag key={code.code} className="font-mono">
                {code.code}
                <span className="font-sans text-fg-3">{code.reward}</span>
              </Tag>
            ))}
          </dd>
        </>
      ) : null}
      {update.evidence && update.evidence.length > 0 ? (
        <>
          <dt className="text-fg-3">Based on</dt>
          <dd>
            <ul className="list-disc space-y-0.5 pl-4 text-fg-2 marker:text-fg-3">
              {update.evidence.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </dd>
        </>
      ) : null}
    </dl>
  );
}

/** What approving does, for the confirm dialog. */
const APPROVE_EFFECT: Record<TaskDraftDto['kind'], string> = {
  TASK: 'This adds the task to the board.',
  TASK_UPDATE: 'This changes the task as shown.',
  RELEASE_PLAN: 'This creates the update and its tasks in shipLua.',
  EVENT_PLAN: 'This creates the LiveOps event and its tasks in shipLua.',
  WORK_PLAN: 'This creates the ticked tasks.',
};

const ACCEPT_LABEL: Record<TaskDraftDto['kind'], string> = {
  TASK: 'Accept',
  TASK_UPDATE: 'Apply change',
  RELEASE_PLAN: 'Create update',
  EVENT_PLAN: 'Create event',
  WORK_PLAN: 'Create tasks',
};

/** The steps of a plan proposal, or null for a single task or a task change. */
function planTasks(draft: TaskDraftDto) {
  const payload = draft.payload;
  if (!payload || payload.kind === 'TASK_UPDATE') return null;
  return payload.plan.tasks;
}

/** What accepting would do, in plain text. Everything here came from an AI tool. */
function DraftBody({
  draft,
  selected,
  onToggle,
}: {
  draft: TaskDraftDto;
  selected: number[];
  onToggle: ((step: number) => void) | undefined;
}) {
  const lookups = useWorkLookups();
  const payload = draft.payload;
  if (!payload) {
    return (
      <>
        {draft.description ? (
          <p className="line-clamp-2 text-xs whitespace-pre-line text-fg-2">{draft.description}</p>
        ) : null}
        <Links draft={draft} />
      </>
    );
  }
  if (payload.kind === 'TASK_UPDATE') {
    const c = payload.changes;
    const rows: [string, string][] = [];
    if (c.status) rows.push(['Status', STATUS_LABEL[c.status]]);
    if (c.priority) rows.push(['Priority', PRIORITY_LABEL[c.priority]]);
    if (c.assigneeId !== undefined)
      rows.push([
        'Assignee',
        c.assigneeId
          ? (lookups.members.find((m) => m.userId === c.assigneeId)?.displayName ?? 'A member')
          : 'No one',
      ]);
    if (c.dueDate !== undefined) rows.push(['Due date', c.dueDate ? formatDay(c.dueDate) : 'None']);
    if (c.releaseId !== undefined)
      rows.push(['Update', lookups.releaseName(c.releaseId ?? null) ?? 'None']);
    if (c.eventId !== undefined)
      rows.push(['Event', lookups.eventName(c.eventId ?? null) ?? 'None']);
    return (
      <>
        <p className="text-xs whitespace-pre-line text-fg-2">{payload.reason}</p>
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {rows.map(([label, value]) => (
            <Fragment key={label}>
              <dt className="text-fg-3">{label}</dt>
              <dd className="text-fg">{value}</dd>
            </Fragment>
          ))}
        </dl>
      </>
    );
  }
  const decided = draft.status !== 'PENDING';
  const objective = 'objective' in payload.plan ? payload.plan.objective : undefined;
  const description = 'description' in payload.plan ? payload.plan.description : undefined;
  const when =
    payload.kind === 'RELEASE_PLAN'
      ? payload.plan.targetDate
        ? `Target ${formatDay(payload.plan.targetDate)}`
        : 'No target date'
      : payload.kind === 'EVENT_PLAN'
        ? eventWindow(payload.plan)
        : null;
  const tasks = payload.plan.tasks;
  return (
    <>
      {objective ? <p className="text-xs text-fg-2">{objective}</p> : null}
      <p className="mt-0.5 text-xs text-fg-3">
        {when ? `${when}, ` : ''}
        {plural(tasks.length, 'step')}
        {!decided && onToggle && tasks.length > 1 ? '. Untick any step you do not want.' : ''}
      </p>
      {description ? (
        <p className="mt-1 line-clamp-3 text-xs whitespace-pre-line text-fg-2">{description}</p>
      ) : null}
      {tasks.length > 0 ? (
        <PlanSteps
          steps={tasks}
          selected={selected}
          onToggle={onToggle}
          created={draft.createdTasks}
          decided={decided}
        />
      ) : null}
      {payload.kind === 'EVENT_PLAN' && payload.plan.promotionPlan ? (
        <p className="mt-1.5 line-clamp-2 text-xs text-fg-3">
          Promotion: {payload.plan.promotionPlan}
        </p>
      ) : null}
      <Links draft={draft} />
    </>
  );
}

function Links({ draft }: { draft: TaskDraftDto }) {
  if (!draft.project && !draft.release && !draft.event) return null;
  return (
    <p className="mt-1.5 flex flex-wrap gap-1">
      {draft.project ? <Tag>{draft.project.name}</Tag> : null}
      {draft.release && (draft.kind === 'TASK' || draft.kind === 'WORK_PLAN') ? (
        <Tag>{draft.release.name}</Tag>
      ) : null}
      {draft.event && (draft.kind === 'TASK' || draft.kind === 'WORK_PLAN') ? (
        <Tag>{draft.event.name}</Tag>
      ) : null}
    </p>
  );
}

/** The proposals waiting on the Tasks page. Hidden when there are none. */
export function TaskDrafts({ onAccepted }: { onAccepted?: (number: number) => void }) {
  const { org, can } = useOrg();
  const drafts = useTaskDrafts(org.id);
  const items = drafts.data ?? [];
  if (items.length === 0) return null;

  return (
    <CollapsiblePanel
      id="drafts"
      foldKey={`lf:proposals-folded:${org.id}:tasks`}
      title={
        <span className="inline-flex items-center gap-2">
          <Sparkles aria-hidden className="size-3.5 text-fg-3" />
          Proposed by AI
          <span className="text-fg-3 tabular-nums">{items.length}</span>
        </span>
      }
      description={
        can('task.write')
          ? 'Accept a proposal to add it to the board as your work, or dismiss it. Minimize a card to keep the list short.'
          : 'Someone who can create tasks decides on these.'
      }
      bodyClassName="space-y-0 pt-3"
    >
      <DraftList items={items} onAccepted={onAccepted} />
    </CollapsiblePanel>
  );
}
