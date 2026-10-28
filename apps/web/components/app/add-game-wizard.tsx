'use client';

import { Plus, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { StudioAddPanel } from './add-from-studio';
import { FoundGames } from './found-games';
import { ExperienceIdForm } from './new-experience';
import { useOrg } from './org-context';

const EVENT = 'lf:add-game';

const STEPS = [
  { value: 'found', label: 'Found on Roblox' },
  { value: 'studio', label: 'From Studio' },
  { value: 'id', label: 'By universe ID' },
] as const;

export type AddGameStep = (typeof STEPS)[number]['value'];

/** Opens the one Add a game wizard. Other pages call this instead of rendering a second form. */
export function openAddGame(step: AddGameStep = 'found') {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: step }));
}

export function AddGameButton({
  step = 'found',
  children = 'Add a game',
  variant = 'primary',
  size = 'md',
}: {
  step?: AddGameStep;
  children?: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const { can } = useOrg();
  if (!can('project.create')) return null;
  return (
    <Button type="button" variant={variant} size={size} onClick={() => openAddGame(step)}>
      <Plus aria-hidden />
      {children}
    </Button>
  );
}

/** Mounted once in the app shell so every entry point opens the same dialog. */
export function AddGameWizard() {
  const { can } = useOrg();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<AddGameStep>('found');

  useEffect(() => {
    if (!can('project.create')) return;
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<AddGameStep>).detail;
      setStep(STEPS.some((item) => item.value === detail) ? detail : 'found');
      setOpen(true);
    };
    window.addEventListener(EVENT, onOpen);
    return () => window.removeEventListener(EVENT, onOpen);
  }, [can]);

  if (!can('project.create')) return null;

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[6vh] left-1/2 z-50 max-h-[88vh] w-[calc(100vw-2rem)] max-w-3xl -translate-x-1/2 overflow-y-auto rounded-lg bg-surface p-5 shadow-pop hairline sm:p-6">
          <Dialog.Title className="font-display text-lg font-semibold tracking-tight">
            Add a game
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-fg-2">
            Pick a game Roblox already shared, add the place open in Studio, or enter a universe ID.
          </Dialog.Description>
          <Dialog.Close className="absolute top-4 right-4 rounded-md p-1 text-fg-3 hover:text-fg">
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </Dialog.Close>
          <div className="mt-4">
            <SegmentedTabs tabs={STEPS} value={step} label="How to add a game" onChange={setStep} />
          </div>
          <div className="mt-4">
            {step === 'found' ? <FoundGames /> : null}
            {step === 'studio' ? (
              <StudioAddPanel onDone={() => setOpen(false)} onAddById={() => setStep('id')} />
            ) : null}
            {step === 'id' ? <ExperienceIdForm onCreated={() => setOpen(false)} /> : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
