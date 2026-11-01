'use client';

import { Plus } from 'lucide-react';
import { DialogShell } from '@/components/ui/dialog';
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
        <ConnectGameDialog variant="secondary" />
      </div>
    </section>
  );
}

/** Only the connect step, in a dialog: used for the first game and for every game after it. */
export function ConnectGameDialog({
  label = 'Add your first game',
  variant = 'primary',
}: {
  label?: string;
  variant?: 'primary' | 'secondary';
}) {
  const [open, setOpen] = useState(false);
  return (
    <DialogShell
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button size="sm" variant={variant}>
          <Plus aria-hidden />
          {label}
        </Button>
      }
      title="Connect your game"
      description="Get the plugin, then press Connect in Studio."
    >
      {open ? (
        <div className="mt-4">
          <LiveConnectStep />
        </div>
      ) : null}
    </DialogShell>
  );
}
