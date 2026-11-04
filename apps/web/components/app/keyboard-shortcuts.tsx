'use client';

import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DialogOverlay } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/misc';
import { GLOBAL_SHORTCUTS, GO_SHORTCUTS, readGo } from '@/lib/shortcuts';
import { useReturnFocus } from '@/lib/use-return-focus';
import { useOrg } from './org-context';
import { isTyping } from './shell-layout';

/** "g" then a letter to jump to a page, and "?" for the list. Never while typing. */
export function KeyboardShortcuts() {
  const { href } = useOrg();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const returnFocus = useReturnFocus(open);
  const pending = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event)) return;
      if (event.key === '?') {
        event.preventDefault();
        setOpen((v) => !v);
        return;
      }
      const result = readGo(event.key.toLowerCase(), event.timeStamp, pending.current);
      pending.current = result.pending;
      if (result.go) {
        event.preventDefault();
        router.push(href(result.go.path));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [href, router]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <DialogOverlay className="z-50" />
        <Dialog.Content
          onCloseAutoFocus={returnFocus}
          aria-describedby={undefined}
          className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-xl bg-surface p-5 text-[13px] shadow-pop data-[state=open]:animate-fade-up"
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="font-medium text-fg">Keyboard shortcuts</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" className="size-7" aria-label="Close">
                <X aria-hidden className="size-3.5" />
              </Button>
            </Dialog.Close>
          </div>
          <h3 className="mt-4 text-2xs font-medium tracking-wide text-fg-3 uppercase">Anywhere</h3>
          <ul className="mt-2 space-y-1.5">
            {GLOBAL_SHORTCUTS.map((s) => (
              <li key={s.label} className="flex items-center justify-between gap-3">
                <span className="text-fg-2">{s.label}</span>
                <span className="flex gap-1">
                  {s.keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <h3 className="mt-4 text-2xs font-medium tracking-wide text-fg-3 uppercase">
            Go to (press G, then the letter)
          </h3>
          <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
            {GO_SHORTCUTS.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-3">
                <span className="text-fg-2">{s.label}</span>
                <span className="flex gap-1">
                  <Kbd>G</Kbd>
                  <Kbd>{s.key.toUpperCase()}</Kbd>
                </span>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
