'use client';

import { ListChecks, Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Input, Select } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { TaskBoard } from '@/components/work/task-board';
import { TaskList } from '@/components/work/task-list';
import { TaskDrafts } from '@/components/work/task-drafts';
import { TaskSheet } from '@/components/work/task-sheet';
import { useWorkLookups } from '@/components/work/task-parts';
import { cn } from '@/lib/cn';
import { useTasks } from '@/lib/work';

const VIEWS = [
  { value: 'list', label: 'List' },
  { value: 'board', label: 'Board' },
] as const;

function TasksView() {
  const { org } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const lookups = useWorkLookups();
  const view = params.get('view') === 'board' ? 'board' : 'list';
  const assignee = params.get('assignee') ?? undefined;
  const releaseId = params.get('release') ?? undefined;
  const projectId = params.get('experience') ?? undefined;
  const q = params.get('q') ?? '';
  const openNumber = Number(params.get('task')) || undefined;

  const tasks = useTasks(org.id, { assignee, releaseId, projectId });
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return tasks.data ?? [];
    return (tasks.data ?? []).filter(
      (task) =>
        task.title.toLowerCase().includes(needle) ||
        String(task.number) === needle.replace(/^[a-z]+-/, '') ||
        task.labels.some((label) => label.includes(needle)),
    );
  }, [tasks.data, q]);

  function setParam(name: string, value: string | null | undefined) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(name, value);
    else next.delete(name);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const filtered = Boolean(assignee || releaseId || projectId || q);

  return (
    <>
      <PageHeader
        title="Tasks"
        help={{
          title: 'Tasks',
          body: 'Work across every experience. Filter to Assigned to me when you only want yours.',
          href: '/docs/update-planner',
        }}
        description="Everything the studio is working on, across every experience and update."
        actions={
          <NewTaskDialog
            defaults={{
              ...(releaseId && releaseId !== 'none' ? { releaseId } : {}),
              ...(projectId ? { projectId } : {}),
            }}
            onCreated={(number) => setParam('task', String(number))}
          />
        }
      />
      <PageBody className="space-y-4">
        <TaskDrafts onAccepted={(number) => setParam('task', String(number))} />
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div
            role="radiogroup"
            aria-label="View"
            className="inline-flex h-9 shrink-0 self-start rounded-md bg-bg-subtle p-0.5 hairline"
          >
            {VIEWS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={view === option.value}
                onClick={() => setParam('view', option.value === 'list' ? null : option.value)}
                className={cn(
                  'rounded-[5px] px-3 text-sm text-fg-3 hover:text-fg',
                  view === option.value && 'bg-surface-3 text-fg',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-fg-3"
            />
            <Input
              type="search"
              aria-label="Search tasks"
              placeholder="Search by title, number or label"
              defaultValue={q}
              onChange={(event) => setParam('q', event.target.value || null)}
              className="pl-8"
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex">
            <Select
              aria-label="Assignee"
              value={assignee ?? ''}
              onChange={(event) => setParam('assignee', event.target.value || null)}
              className="lg:w-40"
            >
              <option value="">Anyone</option>
              <option value="me">Assigned to me</option>
              <option value="none">Unassigned</option>
              {lookups.members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.displayName}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Update"
              value={releaseId ?? ''}
              onChange={(event) => setParam('release', event.target.value || null)}
              className="lg:w-44"
            >
              <option value="">Any update</option>
              <option value="none">No update</option>
              {lookups.releases.map((release) => (
                <option key={release.id} value={release.id}>
                  {release.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Experience"
              value={projectId ?? ''}
              onChange={(event) => setParam('experience', event.target.value || null)}
              className="lg:w-44"
            >
              <option value="">All experiences</option>
              {lookups.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <QueryState query={tasks} loading={<Skeleton className="h-80 w-full" />}>
          {() =>
            visible.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title={filtered ? 'No tasks match these filters' : 'No tasks yet'}
              >
                {filtered
                  ? 'Clear a filter or search for something else.'
                  : 'Add the work for your next update, or turn a code review finding into a task from its review report.'}
              </EmptyState>
            ) : view === 'board' ? (
              <TaskBoard tasks={visible} onOpen={(task) => setParam('task', String(task.number))} />
            ) : (
              <TaskList
                tasks={visible}
                activeNumber={openNumber}
                onOpen={(task) => setParam('task', String(task.number))}
              />
            )
          }
        </QueryState>
      </PageBody>
      <TaskSheet number={openNumber} onClose={() => setParam('task', null)} />
    </>
  );
}

export default function TasksPage() {
  return (
    <Suspense>
      <TasksView />
    </Suspense>
  );
}
