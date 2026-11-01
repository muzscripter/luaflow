'use client';

import { Eye, EyeOff, GripVertical, LayoutGrid, RotateCcw } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { DialogShell } from '@/components/ui/dialog';
import { useState, type DragEvent } from 'react';
import { Button } from '@/components/ui/button';
import { HOME_QUESTIONS } from '@/lib/home-questions';
import {
  homeCardLabel,
  homeCardQuestion,
  moveHomeCard,
  toggleHomeCardHidden,
  type HomeCardId,
  type HomeLayout,
} from '@/lib/home-layout';
import { cn } from '@/lib/cn';
import { useReturnFocus } from '@/lib/use-return-focus';

/**
 * Lets a member drag-reorder and hide Studio Home cards. Prefs stay on this browser
 * (localStorage) so nothing invented is synced as studio truth.
 */
export function HomeCustomize({
  layout,
  onChange,
  onReset,
}: {
  layout: HomeLayout;
  onChange: (layout: HomeLayout) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const returnFocus = useReturnFocus(open);
  const [dragId, setDragId] = useState<HomeCardId | null>(null);

  const onDragStart = (id: HomeCardId) => (event: DragEvent) => {
    setDragId(id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  };

  const onDrop = (targetId: HomeCardId) => (event: DragEvent) => {
    event.preventDefault();
    const fromId = (event.dataTransfer.getData('text/plain') || dragId) as HomeCardId | '';
    setDragId(null);
    if (!fromId || fromId === targetId) return;
    // Cards stay under their own question; order only changes within it.
    if (homeCardQuestion(fromId) !== homeCardQuestion(targetId)) return;
    const from = layout.order.indexOf(fromId);
    const to = layout.order.indexOf(targetId);
    if (from < 0 || to < 0) return;
    onChange({ ...layout, order: moveHomeCard(layout.order, from, to) });
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="sm" variant="ghost" aria-label="Customize Home">
          <LayoutGrid aria-hidden />
          Customize
        </Button>
      }
      onCloseAutoFocus={returnFocus}
      title="Customize Home"
      description="Each card sits under one question. Drag to reorder within it, or hide what you do not need. Saved on this browser only."
    >
      <div className="mt-4 max-h-[min(420px,50vh)] space-y-3 overflow-y-auto">
        {HOME_QUESTIONS.map((question) => (
          <section key={question.id} aria-label={question.title}>
            <h3 className="px-0.5 pb-1 text-2xs font-medium text-fg-3">{question.title}</h3>
            <ul className="space-y-1">
              {layout.order
                .filter((id) => homeCardQuestion(id) === question.id)
                .map((id) => renderRow(id))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            onReset();
          }}
        >
          <RotateCcw aria-hidden />
          Reset
        </Button>
        <Dialog.Close asChild>
          <Button type="button" size="sm" variant="primary">
            Done
          </Button>
        </Dialog.Close>
      </div>
    </DialogShell>
  );

  function renderRow(id: HomeCardId) {
    const hidden = layout.hidden.includes(id);
    return (
      <li
        key={id}
        draggable
        onDragStart={onDragStart(id)}
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop(id)}
        onDragEnd={() => setDragId(null)}
        className={cn(
          'flex items-center gap-2 rounded-md px-2 py-1.5 hairline',
          dragId === id && 'opacity-60',
          hidden && 'opacity-70',
        )}
      >
        <span
          className="flex size-7 cursor-grab items-center justify-center text-fg-3 active:cursor-grabbing"
          aria-hidden
        >
          <GripVertical className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] text-fg">{homeCardLabel(id)}</span>
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-pressed={hidden}
          aria-label={hidden ? `Show ${homeCardLabel(id)}` : `Hide ${homeCardLabel(id)}`}
          onClick={() =>
            onChange({
              ...layout,
              hidden: toggleHomeCardHidden(layout.hidden, id),
            })
          }
        >
          {hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          {hidden ? 'Hidden' : 'Shown'}
        </Button>
      </li>
    );
  }
}
