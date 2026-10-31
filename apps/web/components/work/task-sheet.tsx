'use client';

import { Dialog } from 'radix-ui';
import { DialogOverlay } from '@/components/ui/dialog';
import { TaskDetail } from './task-detail';

/** The task opened over the current list, so the list keeps its place and filters. */
export function TaskSheet({
  number,
  onClose,
}: {
  number: number | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog.Root open={Boolean(number)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <DialogOverlay />
        <Dialog.Content
          data-sheet=""
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 w-full max-w-4xl overflow-y-auto border-l border-line bg-surface shadow-[-24px_0_64px_rgb(0_0_0/0.5)] focus:outline-none"
        >
          <Dialog.Title className="sr-only">Task</Dialog.Title>
          {number ? <TaskDetail number={number} onClose={onClose} onDeleted={onClose} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
