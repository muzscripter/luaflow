'use client';

import type { LiveOpsEventDetailDto, LiveOpsEventStatusDto } from '@luaflow/contracts';
import { Check, CircleAlert, ListChecks } from 'lucide-react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { LinkedDocs } from '@/components/library/linked-docs';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { ReleaseBar, ReleaseLegend } from '@/components/work/release-parts';
import { TaskList } from '@/components/work/task-list';
import { TaskSheet } from '@/components/work/task-sheet';
import { useWorkLookups } from '@/components/work/task-parts';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  PHASE_LABEL,
  REMINDER_LABEL,
  eventWhen,
  eventWindow,
  fromLocalInput,
  toLocalInput,
  useEvent,
  useEventMutations,
} from '@/lib/liveops';
import { deadlineClause } from '@/lib/event-progress';
import { useConfirm } from '@/components/ui/confirm-dialog';

const STATUS_LABEL: Record<LiveOpsEventStatusDto, string> = {
  PLANNED: 'Planned',
  COMPLETED: 'Completed',
  CANCELED: 'Canceled',
};

/** The checks a LiveOps lead runs before an event goes live; each names its count. */
function readinessChecks(event: LiveOpsEventDetailDto) {
  const r = event.readiness;
  return [
    {
      ok: r.total > 0 && r.open === 0,
      text:
        r.open === 0
          ? r.total === 0
            ? 'No prep tasks added yet'
            : 'Every prep task is done'
          : `${r.open} of ${r.total} prep tasks still open`,
    },
    {
      ok: r.blocked === 0,
      text: r.blocked === 0 ? 'Nothing is blocked' : `${r.blocked} waiting on other tasks`,
    },
    {
      ok: r.overdue === 0,
      text: r.overdue === 0 ? 'Nothing overdue' : `${r.overdue} past their due date`,
    },
    {
      ok: r.unassigned === 0,
      text:
        r.unassigned === 0
          ? 'Every open task has an owner'
          : `${r.unassigned} open with no one assigned`,
    },
    { ok: event.owner !== null, text: event.owner ? 'The event has an owner' : 'No owner yet' },
    {
      ok: Boolean(event.promotionPlan),
      text: event.promotionPlan ? 'Promotion is planned' : 'No promotion plan yet',
    },
  ];
}

function Settings({ event }: { event: LiveOpsEventDetailDto }) {
  const confirm = useConfirm();
  const { org, csrfToken, can, href } = useOrg();
  const router = useRouter();
  const lookups = useWorkLookups();
  const { update, remove } = useEventMutations(org.id, csrfToken);
  if (!can('liveops.manage')) return null;
  const save = (body: Parameters<typeof update.mutate>[0]['body']) =>
    update.mutate({ id: event.id, body });
  const failure = update.error ?? remove.error;
  return (
    <Panel title="Event settings" bodyClassName="space-y-3">
      <label className="block text-xs text-fg-3" htmlFor="event-name-edit">
        Name
      </label>
      <Input
        id="event-name-edit"
        defaultValue={event.name}
        maxLength={100}
        onBlur={(e) => {
          const name = e.target.value.trim();
          if (name && name !== event.name) save({ name });
        }}
      />
      <label className="block text-xs text-fg-3" htmlFor="event-start-edit">
        Starts
      </label>
      <Input
        id="event-start-edit"
        type="datetime-local"
        defaultValue={toLocalInput(event.startsAt)}

        onBlur={(e) => {
          const startsAt = fromLocalInput(e.target.value);
          if (startsAt && startsAt !== event.startsAt) save({ startsAt });
        }}
      />
      <label className="block text-xs text-fg-3" htmlFor="event-end-edit">
        Ends
      </label>
      <Input
        id="event-end-edit"
        type="datetime-local"
        defaultValue={toLocalInput(event.endsAt)}

        onBlur={(e) => {
          const endsAt = fromLocalInput(e.target.value);
          if (endsAt && endsAt !== event.endsAt) save({ endsAt });
        }}
      />
      <label className="block text-xs text-fg-3" htmlFor="event-owner-edit">
        Owner
      </label>
      <Select
        id="event-owner-edit"
        value={event.owner?.userId ?? ''}
        onChange={(e) => save({ ownerId: e.target.value || null })}
      >
        <option value="">No owner</option>
        {lookups.members.map((member) => (
          <option key={member.userId} value={member.userId}>
            {member.displayName}
          </option>
        ))}
      </Select>
      <label className="block text-xs text-fg-3" htmlFor="event-reminder-edit">
        Reminder on the Overview
      </label>
      <Select
        id="event-reminder-edit"
        value={event.remindBeforeMinutes ? String(event.remindBeforeMinutes) : ''}
        onChange={(e) =>
          save({ remindBeforeMinutes: e.target.value ? Number(e.target.value) : null })
        }
      >
        <option value="">One day before (default)</option>
        {Object.entries(REMINDER_LABEL).map(([minutes, label]) => (
          <option key={minutes} value={minutes}>
            {label}
          </option>
        ))}
      </Select>
      <label className="block text-xs text-fg-3" htmlFor="event-status-edit">
        Status
      </label>
      <Select
        id="event-status-edit"
        value={event.status}
        onChange={(e) => save({ status: e.target.value as LiveOpsEventStatusDto })}
      >
        {(['PLANNED', 'COMPLETED', 'CANCELED'] as const).map((status) => (
          <option key={status} value={status}>
            {STATUS_LABEL[status]}
          </option>
        ))}
      </Select>
      <label className="block text-xs text-fg-3" htmlFor="event-project-edit">
        Experience
      </label>
      <Select
        id="event-project-edit"
        value={event.project?.id ?? ''}
        onChange={(e) => save({ projectId: e.target.value || null })}
      >
        <option value="">Whole studio</option>
        {lookups.projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </Select>
      <label className="block text-xs text-fg-3" htmlFor="event-release-edit">
        Ships with update
      </label>
      <Select
        id="event-release-edit"
        value={event.release?.id ?? ''}
        onChange={(e) => save({ releaseId: e.target.value || null })}
      >
        <option value="">None</option>
        {lookups.releases.map((release) => (
          <option key={release.id} value={release.id}>
            {release.name}
          </option>
        ))}
      </Select>
      <label className="block text-xs text-fg-3" htmlFor="event-description-edit">
        Description
      </label>
      <Textarea
        id="event-description-edit"
        defaultValue={event.description ?? ''}
        maxLength={5000}
        className="font-sans text-sm leading-6"
        onBlur={(e) => {
          const description = e.target.value.trim();
          if (description !== (event.description ?? '')) save({ description: description || null });
        }}
      />
      <FormError
        message={
          failure
            ? failure instanceof ApiError
              ? failure.body.message
              : 'That change was not saved.'
            : null
        }
      />
      <div className="border-t border-line pt-3">
        <Button
          variant="ghost"
          size="sm"
          className="text-danger"
          disabled={remove.isPending}
          onClick={() => {
            void confirm({
              title: `Delete ${event.name}?`,
              description: `Its ${event.tasks.length} ${event.tasks.length === 1 ? 'task stays' : 'tasks stay'} on the board.`,
              confirmLabel: 'Delete',
              tone: 'danger',
            }).then((ok) => {
              if (ok) remove.mutate(event.id, { onSuccess: () => router.push(href('/liveops')) });
            });
          }}
        >
          Delete event
        </Button>
      </div>
    </Panel>
  );
}

/** Long text the team writes: the promotion plan before, the review after. */
function Writeup({
  event,
  field,
  title,
  hint,
}: {
  event: LiveOpsEventDetailDto;
  field: 'promotionPlan' | 'review';
  title: string;
  hint: string;
}) {
  const { org, csrfToken, can } = useOrg();
  const { update } = useEventMutations(org.id, csrfToken);
  const value = event[field] ?? '';
  if (!can('liveops.manage')) {
    return value ? (
      <Panel title={title}>
        <p className="text-sm whitespace-pre-wrap text-fg-2">{value}</p>
      </Panel>
    ) : null;
  }
  return (
    <Panel title={title}>
      <Textarea
        aria-label={title}
        defaultValue={value}
        maxLength={5000}
        placeholder={hint}
        className="min-h-28 font-sans text-sm leading-6"
        onBlur={(e) => {
          const next = e.target.value.trim();
          if (next !== value) update.mutate({ id: event.id, body: { [field]: next || null } });
        }}
      />
    </Panel>
  );
}

function EventView() {
  const confirm = useConfirm();
  const { org, href, can, csrfToken } = useOrg();
  const { eventId } = useParams<{ eventId: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = useEvent(org.id, eventId);
  const { update, shift } = useEventMutations(org.id, csrfToken);
  const openNumber = Number(params.get('task')) || undefined;
  const setTask = (number: number | null) =>
    router.replace(number ? `${pathname}?task=${number}` : pathname, { scroll: false });

  return (
    <QueryState query={query} notFound="This event does not exist or was removed.">
      {(event) => {
        const checks = readinessChecks(event);
        const planned = event.status === 'PLANNED';
        const r = event.readiness;
        const reviewDue = event.phase === 'ended' || event.phase === 'completed';
        return (
          <>
            <PageHeader
              crumbs={[{ label: 'LiveOps', href: href('/liveops') }]}
              title={event.name}
              meta={
                <>
                  <span>{event.project?.name ?? 'Whole studio'}</span>
                  <span>{eventWindow(event)}</span>
                  <span className={cn(event.phase === 'ended' && 'text-status-warn')}>
                    {PHASE_LABEL[event.phase]}
                  </span>
                </>
              }
              actions={
                <>
                  {planned ? (
                    <NewTaskDialog
                      defaults={{
                        eventId: event.id,
                        ...(event.project ? { projectId: event.project.id } : {}),
                      }}
                      onCreated={setTask}
                    />
                  ) : null}
                  {planned && can('liveops.manage') && event.phase === 'upcoming' ? (
                    <Button
                      disabled={shift.isPending}
                      onClick={() => {
                        void confirm({
                          title: 'Move this event a week later?',
                          description: 'Due dates of its unfinished tasks move with it.',
                          confirmLabel: 'Move',
                        }).then((ok) => {
                          if (ok) shift.mutate({ id: event.id, days: 7 });
                        });
                      }}
                    >
                      Push back a week
                    </Button>
                  ) : null}
                  {planned && can('liveops.manage') && event.phase !== 'upcoming' ? (
                    <Button
                      onClick={() => update.mutate({ id: event.id, body: { status: 'COMPLETED' } })}
                    >
                      Mark complete
                    </Button>
                  ) : null}
                </>
              }
            />
            <PageBody>
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
                <div className="min-w-0 space-y-6">
                  <section aria-label="Readiness" className="rounded-lg bg-surface p-5 hairline">
                    <p className="text-lg font-medium tracking-[-0.01em] text-fg">
                      {eventWhen(event)}.{' '}
                      {r.total === 0
                        ? 'Add the prep tasks to see how ready it is.'
                        : `${r.percent}% of prep done${event.nextDeadline ? `, ${deadlineClause(event.nextDeadline, new Date())}` : ''}.`}
                    </p>
                    {event.owner ? (
                      <p className="mt-1 text-sm text-fg-3">Owner: {event.owner.displayName}</p>
                    ) : null}
                    <ReleaseBar tasks={event.tasks} className="mt-4" />
                    <div className="mt-3">
                      <ReleaseLegend />
                    </div>
                    <ul className="mt-5 grid grid-cols-1 gap-x-6 gap-y-2 border-t border-line pt-4 sm:grid-cols-2">
                      {checks.map((check) => (
                        <li key={check.text} className="flex items-start gap-2 text-sm">
                          {check.ok ? (
                            <Check aria-label="Passed" className="mt-0.5 size-4 shrink-0 text-ok" />
                          ) : (
                            <CircleAlert
                              aria-label="Needs attention"
                              className="mt-0.5 size-4 shrink-0 text-status-warn"
                            />
                          )}
                          <span className={cn(check.ok ? 'text-fg-2' : 'text-fg')}>
                            {check.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                  {event.tasks.length === 0 ? (
                    <EmptyState icon={ListChecks} title="No prep tasks yet">
                      Create tasks here, or link existing tasks to this event from their detail
                      panel.
                    </EmptyState>
                  ) : (
                    <TaskList
                      tasks={event.tasks}
                      activeNumber={openNumber}
                      onOpen={(task) => setTask(task.number)}
                    />
                  )}
                  {reviewDue ? (
                    <Writeup
                      key={`review-${event.id}`}
                      event={event}
                      field="review"
                      title="Review"
                      hint="What happened, what players said, what to do differently next time."
                    />
                  ) : null}
                </div>
                <div className="space-y-4">
                  <Writeup
                    key={`promo-${event.id}`}
                    event={event}
                    field="promotionPlan"
                    title="Promotion plan"
                    hint="Thumbnail and icon swaps, group shouts, social posts, update log."
                  />
                  <LinkedDocs
                    link={{ eventId: event.id }}
                    projectId={event.project?.id}
                    prompt={`Write the plan for the LiveOps event “${event.name}”: theme, rewards, schedule, promotion and what to watch.`}
                  />
                  <Settings key={event.id + event.status + event.startsAt} event={event} />
                </div>
              </div>
            </PageBody>
            <TaskSheet number={openNumber} onClose={() => setTask(null)} />
          </>
        );
      }}
    </QueryState>
  );
}

export default function EventPage() {
  return (
    <Suspense>
      <EventView />
    </Suspense>
  );
}
