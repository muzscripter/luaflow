'use client';

import type { ReleaseDetailDto, ReleaseStatusDto } from '@luaflow/contracts';
import { Check, CircleAlert, ListChecks } from 'lucide-react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { FormError } from '@/components/app/form-error';
import { AfterRelease } from '@/components/insights/release-impact';
import { UpdateAutopilot } from '@/components/insights/update-autopilot';
import { LinkedDocs } from '@/components/library/linked-docs';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { ReleaseBar, ReleaseLegend, TargetDate } from '@/components/work/release-parts';
import { TaskList } from '@/components/work/task-list';
import { TaskSheet } from '@/components/work/task-sheet';
import { useWorkLookups } from '@/components/work/task-parts';
import {
  RELEASE_STATUS_LABEL,
  daysFrom,
  localToday,
  useRelease,
  useWorkMutations,
} from '@/lib/work';
import { useConfirm } from '@/components/ui/confirm-dialog';

/** Plain checks a lead would run before shipping; each names its count so it can be verified. */
function readinessChecks(release: ReleaseDetailDto) {
  const r = release.readiness;
  const days = release.targetDate ? daysFrom(localToday(), release.targetDate) : null;
  return [
    {
      ok: r.total > 0 && r.open === 0,
      text:
        r.open === 0
          ? r.total === 0
            ? 'No tasks added yet'
            : 'Every task is done'
          : `${r.open} of ${r.total} tasks still open`,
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
      ok: r.highPriorityOpen === 0,
      text:
        r.highPriorityOpen === 0
          ? 'No urgent or high priority work open'
          : `${r.highPriorityOpen} urgent or high priority open`,
    },
    {
      ok: r.unassigned === 0,
      text:
        r.unassigned === 0
          ? 'Every open task has an owner'
          : `${r.unassigned} open with no one assigned`,
    },
    {
      ok: days === null || days >= 0 || release.status === 'RELEASED',
      text:
        days === null
          ? 'No target date set'
          : days < 0
            ? 'Target date has passed'
            : 'Target date is ahead',
    },
  ];
}

function Summary({ release }: { release: ReleaseDetailDto }) {
  const r = release.readiness;
  if (release.status === 'RELEASED')
    return (
      <>
        Shipped with {r.done} of {r.total} tasks done.
      </>
    );
  if (release.status === 'CANCELED') return <>Canceled. Its tasks stay on the board.</>;
  if (r.total === 0) return <>Add the tasks that make up this update to see how ready it is.</>;
  const days = release.targetDate ? daysFrom(localToday(), release.targetDate) : null;
  const when =
    days === null
      ? ''
      : days < 0
        ? ' and the target date has passed'
        : days === 0
          ? ', due today'
          : `, ${days} ${days === 1 ? 'day' : 'days'} to go`;
  return (
    <>
      {r.percent}% done{when}.{' '}
      {r.blocked || r.overdue
        ? `${[r.blocked ? `${r.blocked} blocked` : '', r.overdue ? `${r.overdue} overdue` : ''].filter(Boolean).join(' and ')}.`
        : 'Nothing is blocked.'}
    </>
  );
}

function Settings({ release }: { release: ReleaseDetailDto }) {
  const { org, csrfToken, can } = useOrg();
  const lookups = useWorkLookups();
  const { updateRelease } = useWorkMutations(org.id, csrfToken);
  if (!can('release.manage')) return null;
  const save = (body: Parameters<typeof updateRelease.mutate>[0]['body']) =>
    updateRelease.mutate({ id: release.id, body });
  return (
    <Panel title="Update settings" bodyClassName="space-y-3">
      <label className="block text-xs text-fg-3" htmlFor="release-name-edit">
        Name
      </label>
      <Input
        id="release-name-edit"
        defaultValue={release.name}
        maxLength={100}
        onBlur={(event) => {
          const name = event.target.value.trim();
          if (name && name !== release.name) save({ name });
        }}
      />
      <label className="block text-xs text-fg-3" htmlFor="release-date-edit">
        Target date
      </label>
      <Input
        id="release-date-edit"
        type="date"
        defaultValue={release.targetDate ?? ''}

        onChange={(event) => save({ targetDate: event.target.value || null })}
      />
      <label className="block text-xs text-fg-3" htmlFor="release-status-edit">
        Status
      </label>
      <Select
        id="release-status-edit"
        value={release.status}
        onChange={(event) => save({ status: event.target.value as ReleaseStatusDto })}
      >
        {(['PLANNED', 'IN_PROGRESS', 'RELEASED', 'CANCELED'] as const).map((status) => (
          <option key={status} value={status}>
            {RELEASE_STATUS_LABEL[status]}
          </option>
        ))}
      </Select>
      <label className="block text-xs text-fg-3" htmlFor="release-project-edit">
        Experience
      </label>
      <Select
        id="release-project-edit"
        value={release.projectId ?? ''}
        onChange={(event) => save({ projectId: event.target.value || null })}
      >
        <option value="">Whole studio</option>
        {lookups.projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </Select>
      <label className="block text-xs text-fg-3" htmlFor="release-notes-edit">
        Notes
      </label>
      <Textarea
        id="release-notes-edit"
        defaultValue={release.description ?? ''}
        maxLength={5000}
        className="font-sans text-sm leading-6"
        onBlur={(event) => {
          const description = event.target.value.trim();
          if (description !== (release.description ?? ''))
            save({ description: description || null });
        }}
      />
      <FormError
        message={
          updateRelease.error
            ? updateRelease.error instanceof ApiError
              ? updateRelease.error.body.message
              : 'That change was not saved.'
            : null
        }
      />
    </Panel>
  );
}

function ReleaseView() {
  const confirm = useConfirm();
  const { org, href, can, csrfToken } = useOrg();
  const { releaseId } = useParams<{ releaseId: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = useRelease(org.id, releaseId);
  const lookups = useWorkLookups();
  const { updateRelease } = useWorkMutations(org.id, csrfToken);
  const openNumber = Number(params.get('task')) || undefined;
  const setTask = (number: number | null) =>
    router.replace(number ? `${pathname}?task=${number}` : pathname, { scroll: false });

  return (
    <QueryState query={query} notFound="This update does not exist or was removed.">
      {(release) => {
        const checks = readinessChecks(release);
        const shippable = release.status === 'PLANNED' || release.status === 'IN_PROGRESS';
        return (
          <>
            <PageHeader
              crumbs={[{ label: 'Updates', href: href('/updates') }]}
              title={release.name}
              meta={
                <>
                  <span>{lookups.projectName(release.projectId) ?? 'Whole studio'}</span>
                  <TargetDate release={release} />
                  <span>{RELEASE_STATUS_LABEL[release.status]}</span>
                </>
              }
              actions={
                <>
                  <NewTaskDialog
                    defaults={{
                      releaseId: release.id,
                      ...(release.projectId ? { projectId: release.projectId } : {}),
                    }}
                    onCreated={setTask}
                  />
                  {shippable && can('release.manage') ? (
                    <Button
                      onClick={() => {
                        const open = release.readiness.open;
                        const release_ = () =>
                          updateRelease.mutate({ id: release.id, body: { status: 'RELEASED' } });
                        if (open === 0) return release_();
                        void confirm({
                          title: 'Mark this update as released anyway?',
                          description: `${open} ${open === 1 ? 'task is' : 'tasks are'} still open.`,
                          confirmLabel: 'Mark released',
                        }).then((ok) => {
                          if (ok) release_();
                        });
                      }}
                    >
                      Mark as released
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
                      <Summary release={release} />
                    </p>
                    <ReleaseBar tasks={release.tasks} className="mt-4" />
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
                  <UpdateAutopilot release={release} />
                  <AfterRelease release={release} />
                  {release.tasks.length === 0 ? (
                    <EmptyState icon={ListChecks} title="No tasks in this update">
                      Create tasks here, or set the update on existing tasks from their detail
                      panel.
                    </EmptyState>
                  ) : (
                    <TaskList
                      tasks={release.tasks}
                      showRelease={false}
                      activeNumber={openNumber}
                      onOpen={(task) => setTask(task.number)}
                    />
                  )}
                </div>
                <div className="space-y-4">
                  {release.description && !can('release.manage') ? (
                    <Panel title="Notes">
                      <p className="text-sm whitespace-pre-wrap text-fg-2">{release.description}</p>
                    </Panel>
                  ) : null}
                  <LinkedDocs
                    link={{ releaseId: release.id }}
                    projectId={release.projectId}
                    prompt={`Write the spec for the update “${release.name}”: goals, what changes for players, steps, risks and how we measure it.`}
                  />
                  <Settings key={release.id + release.status} release={release} />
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

export default function ReleasePage() {
  return (
    <Suspense>
      <ReleaseView />
    </Suspense>
  );
}
