'use client';

import { Eye, EyeOff, GripVertical, LayoutGrid, RotateCcw } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState, type DragEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  HOME_CARDS,
  homeCardLabel,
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
    const from = layout.order.indexOf(fromId);
    const to = layout.order.indexOf(targetId);
    if (from < 0 || to < 0) return;
    onChange({ ...layout, order: moveHomeCard(layout.order, from, to) });
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button size="sm" variant="ghost" aria-label="Customize Home">
          <LayoutGrid aria-hidden />
          Customize
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          onCloseAutoFocus={returnFocus}
          className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-xl bg-surface p-4 shadow-pop hairline data-[state=open]:animate-fade-up"
        >
          <Dialog.Title className="text-[15px] font-medium text-fg">Customize Home</Dialog.Title>
          <Dialog.Description className="mt-1 text-[13px] text-fg-2">
            Drag to reorder. Hide cards you do not need. Saved on this browser only.
          </Dialog.Description>
          <ul className="mt-4 max-h-[min(420px,50vh)] space-y-1 overflow-y-auto">
            {layout.order.map((id) => {
              const meta = HOME_CARDS.find((card) => card.id === id);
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
                    {meta ? (
                      <span className="block truncate text-2xs text-fg-3">{meta.question}</span>
                    ) : null}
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
            })}
          </ul>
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
