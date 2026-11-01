'use client';

import type { TaskSummaryDto } from '@luaflow/contracts';
import { ChevronRight, Copy, ExternalLink, Trash2 } from 'lucide-react';
import { ContextMenu } from 'radix-ui';
import type { ReactElement } from 'react';
import { menuContent, menuItem } from '@/components/app/sidebar';
import { useOrg } from '@/components/app/org-context';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { taskPrefix, useDeleteTaskWithUndo } from '@/lib/work';
import { Avatar } from './icons';
import type { PickerOption } from './picker';
import {
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  memberOptions,
  useTaskEditors,
  useWorkLookups,
} from './task-parts';

const sub = cn(menuItem, 'data-[state=open]:bg-surface-3 data-[state=open]:text-fg');

/**
 * Right-click on a task in the list or board: open it, change status, priority or assignee, copy
 * its link, or delete it (with a few seconds to undo). Controls follow the person's role.
 */
export function TaskContextMenu({
  task,
  onOpen,
  children,
}: {
  task: TaskSummaryDto;
  onOpen: (task: TaskSummaryDto) => void;
  /** One element; it becomes the right-click target. */
  children: ReactElement;
}) {
  const { org, href, csrfToken, can } = useOrg();
  const editors = useTaskEditors(task);
  const lookups = useWorkLookups();
  const toast = useToast();
  const deleteWithUndo = useDeleteTaskWithUndo(org.id, csrfToken);
  const label = `${taskPrefix(org.slug)}-${task.number}`;

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent} aria-label={`${label} actions`}>
          <ContextMenu.Label className="truncate px-2 py-1.5 text-2xs font-medium text-fg-3">
            {label} · {task.title}
          </ContextMenu.Label>
          <ContextMenu.Item className={menuItem} onSelect={() => onOpen(task)}>
            <ExternalLink aria-hidden className="size-3.5" />
            Open
          </ContextMenu.Item>
          {editors.setStatus ? (
            <Choice
              label="Status"
              value={task.status}
              options={STATUS_OPTIONS}
              onChange={editors.setStatus}
            />
          ) : null}
          {editors.setPriority ? (
            <Choice
              label="Priority"
              value={task.priority}
              options={PRIORITY_OPTIONS}
              onChange={editors.setPriority}
            />
          ) : null}
          {editors.setAssignee ? (
            <Choice
              label="Assign"
              value={task.assignee?.userId ?? 'none'}
              options={memberOptions(lookups.members)}
              onChange={editors.setAssignee}
            />
          ) : null}
          <ContextMenu.Item
            className={menuItem}
            onSelect={() => {
              const url = `${window.location.origin}${href('/tasks')}?task=${task.number}`;
              void navigator.clipboard
                ?.writeText(url)
                .then(() => toast({ title: `Link to ${label} copied` }));
            }}
          >
            <Copy aria-hidden className="size-3.5" />
            Copy link
          </ContextMenu.Item>
          {can('task.delete') ? (
            <>
              <ContextMenu.Separator className="my-1 h-px bg-line" />
              <ContextMenu.Item
                className={cn(menuItem, 'text-danger data-[highlighted]:text-danger')}
                onSelect={() => deleteWithUndo(task, label)}
              >
                <Trash2 aria-hidden className="size-3.5" />
                Delete
              </ContextMenu.Item>
            </>
          ) : null}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: PickerOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <ContextMenu.Sub>
      <ContextMenu.SubTrigger className={sub}>
        {label}
        <ChevronRight aria-hidden className="ml-auto size-3.5 text-fg-3" />
      </ContextMenu.SubTrigger>
      <ContextMenu.Portal>
        <ContextMenu.SubContent className={cn(menuContent, 'min-w-44')}>
          <ContextMenu.RadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
            {options.map((option) => (
              <ContextMenu.RadioItem key={option.value} value={option.value} className={menuItem}>
                {option.icon ?? <Avatar name={null} />}
                {option.label}
                <ContextMenu.ItemIndicator className="ml-auto text-2xs text-fg-3">
                  ✓
                </ContextMenu.ItemIndicator>
              </ContextMenu.RadioItem>
            ))}
          </ContextMenu.RadioGroup>
        </ContextMenu.SubContent>
      </ContextMenu.Portal>
    </ContextMenu.Sub>
  );
}
