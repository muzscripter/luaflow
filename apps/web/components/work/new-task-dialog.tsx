'use client';

import type { CreateTaskRequest, TaskPriorityDto, TaskStatusDto } from '@luaflow/contracts';
import { Loader2, Plus, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Kbd } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import { formText } from '@/lib/form';
import { PRIORITY_LABEL, PRIORITY_ORDER, STATUS_LABEL, useWorkMutations } from '@/lib/work';
import { useWorkLookups } from './task-parts';

const STATUSES: TaskStatusDto[] = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW'];

const NEW_TASK_EVENT = 'lf:new-task';

/** Opens the shell's new-task dialog from anywhere, e.g. the command palette. */
export function openNewTask() {
  window.dispatchEvent(new Event(NEW_TASK_EVENT));
}

/**
 * Creates a task. Opens from its button or with the C key anywhere outside a text field.
 * `defaults` pre-fills the release, experience or status the user came from.
 */
export function NewTaskDialog({
  defaults = {},
  trigger,
  onCreated,
  hotkey = true,
  openEvent = false,
}: {
  defaults?: Partial<Pick<CreateTaskRequest, 'releaseId' | 'projectId' | 'status' | 'eventId'>>;
  trigger?: ReactNode;
  onCreated?: (number: number) => void;
  hotkey?: boolean;
  /** Also opens on the `lf:new-task` window event, which the command palette sends. */
  openEvent?: boolean;
}) {
  const { org, csrfToken, can } = useOrg();
  const lookups = useWorkLookups();
  const { createTask } = useWorkMutations(org.id, csrfToken);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const allowed = can('task.write');

  useEffect(() => {
    if (!hotkey || !allowed) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]') !==
        null;
      if (event.key === 'c' && !event.metaKey && !event.ctrlKey && !event.altKey && !typing) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkey, allowed]);

  useEffect(() => {
    if (!openEvent || !allowed) return;
    const onOpen = () => setOpen(true);
    window.addEventListener(NEW_TASK_EVENT, onOpen);
    return () => window.removeEventListener(NEW_TASK_EVENT, onOpen);
  }, [openEvent, allowed]);

  if (!allowed) return null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const optional = (name: string) => formText(form, name).trim() || null;
    const labels = formText(form, 'labels')
      .split(',')
      .map((label) => label.trim())
      .filter(Boolean);
    setError(null);
    setFieldErrors({});
    try {
      const { task } = await createTask.mutateAsync({
        title: formText(form, 'title'),
        ...(optional('description') ? { description: optional('description') as string } : {}),
        status: formText(form, 'status') as TaskStatusDto,
        priority: formText(form, 'priority') as TaskPriorityDto,
        assigneeId: optional('assigneeId'),
        dueDate: optional('dueDate'),
        releaseId: optional('releaseId'),
        projectId: optional('projectId'),
        eventId: optional('eventId'),
        ...(labels.length ? { labels } : {}),
      });
      setOpen(false);
      onCreated?.(task.number);
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((d) => [d.path, d.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : caught.body.message);
      } else {
        setError('The task was not saved. Check your connection and try again.');
      }
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setError(null);
          setFieldErrors({});
        }
      }}
    >
      <Dialog.Trigger asChild>
        {trigger ?? (
          <Button variant="primary">
            <Plus aria-hidden />
            New task
            <Kbd>C</Kbd>
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[8vh] left-1/2 z-50 max-h-[86dvh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-y-auto rounded-lg bg-surface shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline">
          <form onSubmit={(event) => void onSubmit(event)} noValidate>
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <Dialog.Title className="text-base font-semibold tracking-tight">
                  New task
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-sm text-fg-3">
                  Everyone in {org.name} can see it.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Close">
                  <X aria-hidden />
                </Button>
              </Dialog.Close>
            </div>
            <div className="space-y-4 px-5 py-5">
              <Field label="Title" htmlFor="task-title" error={fieldErrors.title}>
                <Input
                  id="task-title"
                  name="title"
                  required
                  maxLength={200}
                  autoFocus
                  placeholder="Optimize combat effects"
                  aria-invalid={Boolean(fieldErrors.title)}
                />
              </Field>
              <Field label="Description" htmlFor="task-description" hint="Optional">
                <Textarea
                  id="task-description"
                  name="description"
                  maxLength={10_000}
                  className="font-sans text-sm leading-6"
                  placeholder="What done looks like, links, repro steps"
                />
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Status" htmlFor="task-status">
                  <Select id="task-status" name="status" defaultValue={defaults.status ?? 'TODO'}>
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABEL[status]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Priority" htmlFor="task-priority">
                  <Select id="task-priority" name="priority" defaultValue="NONE">
                    {PRIORITY_ORDER.map((priority) => (
                      <option key={priority} value={priority}>
                        {PRIORITY_LABEL[priority]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Assignee" htmlFor="task-assignee" error={fieldErrors.assigneeId}>
                  <Select id="task-assignee" name="assigneeId" defaultValue="">
                    <option value="">No one</option>
                    {lookups.members.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.displayName}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Due date" htmlFor="task-due" error={fieldErrors.dueDate}>
                  <Input id="task-due" name="dueDate" type="date" className="[color-scheme:dark]" />
                </Field>
                <Field label="Release" htmlFor="task-release" error={fieldErrors.releaseId}>
                  <Select
                    id="task-release"
                    name="releaseId"
                    defaultValue={defaults.releaseId ?? ''}
                  >
                    <option value="">None</option>
                    {lookups.releases
                      .filter((r) => r.status === 'PLANNED' || r.status === 'IN_PROGRESS')
                      .map((release) => (
                        <option key={release.id} value={release.id}>
                          {release.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field label="LiveOps event" htmlFor="task-event" error={fieldErrors.eventId}>
                  <Select id="task-event" name="eventId" defaultValue={defaults.eventId ?? ''}>
                    <option value="">None</option>
                    {lookups.events
                      .filter((event) => event.status === 'PLANNED')
                      .map((event) => (
                        <option key={event.id} value={event.id}>
                          {event.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field label="Experience" htmlFor="task-project" error={fieldErrors.projectId}>
                  <Select
                    id="task-project"
                    name="projectId"
                    defaultValue={defaults.projectId ?? ''}
                  >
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
                label="Labels"
                htmlFor="task-labels"
                hint="Separate with commas, up to 8"
                error={fieldErrors.labels}
              >
                <Input id="task-labels" name="labels" placeholder="combat, vfx" />
              </Field>
              <FormError message={error} />
            </div>
            <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
              <Dialog.Close asChild>
                <Button variant="ghost">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={createTask.isPending}>
                {createTask.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Create task
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
