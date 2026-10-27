'use client';

import type { ReleaseDto, TaskSummaryDto } from '@luaflow/contracts';
import { Loader2, Plus, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formText } from '@/lib/form';
import { daysFrom, formatDay, localToday, taskPrefix, useWorkMutations } from '@/lib/work';
import { useWorkLookups } from './task-parts';

type Segment = 'done' | 'active' | 'open' | 'blocked';

function segmentOf(task: TaskSummaryDto): Segment {
  if (task.status === 'DONE') return 'done';
  if (task.openBlockers > 0) return 'blocked';
  if (task.status === 'IN_PROGRESS' || task.status === 'IN_REVIEW') return 'active';
  return 'open';
}

const SEGMENT_CLASS: Record<Segment, string> = {
  done: 'bg-fg-2',
  active: 'bg-accent/70',
  open: 'bg-surface-3 shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
  blocked: 'bg-warn/80',
};

const SEGMENT_LABEL: Record<Segment, string> = {
  done: 'Done',
  active: 'In progress',
  open: 'Not started',
  blocked: 'Waiting on another task',
};

/**
 * A release drawn as the tasks it is made of: one segment per task, ordered done, in progress,
 * not started, blocked. Above 48 tasks segments merge into proportional runs.
 */
export function ReleaseBar({
  tasks,
  className,
  size = 'md',
}: {
  tasks: TaskSummaryDto[];
  className?: string;
  size?: 'sm' | 'md';
}) {
  const { org } = useOrg();
  const counted = tasks.filter((task) => task.status !== 'CANCELED');
  const order: Segment[] = ['done', 'active', 'open', 'blocked'];
  const sorted = [...counted].sort(
    (a, b) => order.indexOf(segmentOf(a)) - order.indexOf(segmentOf(b)) || a.number - b.number,
  );
  const height = size === 'sm' ? 'h-1.5' : 'h-2.5';
  if (sorted.length === 0) {
    return <div className={cn('rounded-[2px] bg-surface-3', height, className)} aria-hidden />;
  }
  const summary = order
    .map(
      (segment) => [segment, sorted.filter((task) => segmentOf(task) === segment).length] as const,
    )
    .filter(([, count]) => count > 0);
  const label = summary
    .map(([segment, count]) => `${count} ${SEGMENT_LABEL[segment].toLowerCase()}`)
    .join(', ');

  if (sorted.length > 48) {
    return (
      <div role="img" aria-label={label} className={cn('flex gap-[2px]', height, className)}>
        {summary.map(([segment, count]) => (
          <span
            key={segment}
            className={cn('rounded-[2px]', SEGMENT_CLASS[segment])}
            style={{ flexGrow: count }}
          />
        ))}
      </div>
    );
  }
  return (
    <div role="img" aria-label={label} className={cn('flex gap-[2px]', height, className)}>
      {sorted.map((task) => (
        <span
          key={task.id}
          title={`${taskPrefix(org.slug)}-${task.number} ${task.title} (${SEGMENT_LABEL[segmentOf(task)]})`}
          className={cn('flex-1 rounded-[2px]', SEGMENT_CLASS[segmentOf(task)])}
        />
      ))}
    </div>
  );
}

export function ReleaseLegend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-3">
      {(['done', 'active', 'open', 'blocked'] as const).map((segment) => (
        <li key={segment} className="flex items-center gap-1.5">
          <span aria-hidden className={cn('size-2 rounded-[2px]', SEGMENT_CLASS[segment])} />
          {SEGMENT_LABEL[segment]}
        </li>
      ))}
    </ul>
  );
}

/** "Ships Friday, Oct 30 · 4 days left" style line, without the middle dot. */
export function TargetDate({ release }: { release: ReleaseDto }) {
  if (release.status === 'RELEASED') {
    return (
      <span>Released {release.releasedAt ? formatDay(release.releasedAt.slice(0, 10)) : ''}</span>
    );
  }
  if (release.status === 'CANCELED') return <span>Canceled</span>;
  if (!release.targetDate) return <span className="text-fg-3">No target date</span>;
  const days = daysFrom(localToday(), release.targetDate);
  const when =
    days < 0
      ? `${-days} ${days === -1 ? 'day' : 'days'} late`
      : days === 0
        ? 'today'
        : days === 1
          ? 'tomorrow'
          : `in ${days} days`;
  return (
    <span>
      Target {formatDay(release.targetDate)},{' '}
      <span className={cn(days < 0 ? 'text-danger' : days <= 3 ? 'text-warn' : undefined)}>
        {when}
      </span>
    </span>
  );
}

export function NewReleaseDialog({
  trigger,
  onCreated,
}: {
  trigger?: ReactNode;
  onCreated?: (id: string) => void;
}) {
  const { org, csrfToken, can } = useOrg();
  const lookups = useWorkLookups();
  const { createRelease } = useWorkMutations(org.id, csrfToken);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  if (!can('release.manage')) return null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});
    try {
      const description = formText(form, 'description').trim();
      const { release } = await createRelease.mutateAsync({
        name: formText(form, 'name'),
        targetDate: formText(form, 'targetDate') || null,
        projectId: formText(form, 'projectId') || null,
        ...(description ? { description } : {}),
      });
      setOpen(false);
      onCreated?.(release.id);
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((d) => [d.path, d.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : caught.body.message);
      } else {
        setError('The release was not saved. Check your connection and try again.');
      }
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        {trigger ?? (
          <Button variant="primary">
            <Plus aria-hidden />
            New release
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[10vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-lg bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline">
          <form onSubmit={(event) => void onSubmit(event)} noValidate>
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <Dialog.Title className="text-base font-semibold tracking-tight">
                  New release
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-sm text-fg-3">
                  An update, event build or milestone. Add tasks to it after.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Close">
                  <X aria-hidden />
                </Button>
              </Dialog.Close>
            </div>
            <div className="space-y-4 px-5 py-5">
              <Field label="Name" htmlFor="release-name" error={fieldErrors.name}>
                <Input
                  id="release-name"
                  name="name"
                  required
                  maxLength={100}
                  autoFocus
                  placeholder="Combat Update"
                />
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Target date" htmlFor="release-date" error={fieldErrors.targetDate}>
                  <Input
                    id="release-date"
                    name="targetDate"
                    type="date"
                    className="[color-scheme:dark]"
                  />
                </Field>
                <Field label="Experience" htmlFor="release-project" error={fieldErrors.projectId}>
                  <Select id="release-project" name="projectId" defaultValue="">
                    <option value="">Whole studio</option>
                    {lookups.projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field
                label="Notes"
                htmlFor="release-description"
                hint="Goals, scope, what players will see"
              >
                <Textarea
                  id="release-description"
                  name="description"
                  maxLength={5000}
                  className="font-sans text-sm leading-6"
                />
              </Field>
              <FormError message={error} />
            </div>
            <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
              <Dialog.Close asChild>
                <Button variant="ghost">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={createRelease.isPending}>
                {createRelease.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Create release
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
