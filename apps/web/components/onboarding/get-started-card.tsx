'use client';

import { Plus, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useState, useSyncExternalStore } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { LiveConnectStep } from './live-connect-step';

const hiddenKey = (orgId: string) => `shiplua.get-started.hidden.${orgId}`;
const noop = () => () => {};

function readHidden(orgId: string): boolean {
  try {
    return window.localStorage.getItem(hiddenKey(orgId)) === '1';
  } catch {
    return false;
  }
}

/**
 * For a studio with no games yet: "Let's get you started", which opens only the live connect
 * step (not the whole tour). "Don't show again" hides it in this browser.
 */
export function GetStartedCard() {
  const { org, can } = useOrg();
  const [dismissed, setDismissed] = useState(false);
  const hidden = useSyncExternalStore(
    noop,
    () => readHidden(org.id),
    () => true,
  );
  if (hidden || dismissed || !can('project.create')) return null;

  const hide = () => {
    try {
      window.localStorage.setItem(hiddenKey(org.id), '1');
    } catch {
      // Storage blocked: hidden for this visit only.
    }
    setDismissed(true);
  };

  return (
    <section className="flex flex-col gap-3 rounded-lg bg-surface p-4 hairline sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-fg">Let’s get you started: add your first game</p>
        <p className="mt-0.5 text-sm text-fg-2">
          Connect Roblox Studio and your game shows up here with its numbers.
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="ghost" onClick={hide}>
          Don’t show again
        </Button>
        <ConnectGameDialog />
      </div>
    </section>
  );
}

/** Only the connect step, in a dialog: used for the first game and for every game after it. */
export function ConnectGameDialog({ label = 'Add your first game' }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button size="sm" variant="primary">
          <Plus aria-hidden />
          {label}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[10vh] left-1/2 z-50 max-h-[80vh] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 overflow-y-auto rounded-lg bg-surface p-5 shadow-pop hairline">
          <Dialog.Title className="text-base font-semibold tracking-tight">
            Connect your game
          </Dialog.Title>
          <Dialog.Description className="mt-1 mb-4 text-sm text-fg-2">
            Get the plugin, then press Connect in Studio.
          </Dialog.Description>
          <Dialog.Close className="absolute top-4 right-4 rounded-md p-1 text-fg-3 hover:text-fg">
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </Dialog.Close>
          {open ? <LiveConnectStep /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
