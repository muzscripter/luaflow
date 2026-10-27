'use client';

import type { StudioTokenDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2, MonitorSmartphone, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { apiFetch } from '@/lib/api';
import { usePendingCandidates } from '@/lib/experience-candidates';
import { useProjects } from '@/lib/queries';
import { installCommands } from '@/lib/studio';
import { AddableExperiences } from './addable-experiences';
import { NewExperienceDialog } from './new-experience';
import { useOrg } from './org-context';
import { CandidateCard } from './pending-experiences';

/** Signed-in Studios for this workspace, the same list Settings shows. */
export function useStudioTokens(orgId: string, poll = false) {
  return useQuery({
    queryKey: ['orgs', orgId, 'studio'] as const,
    queryFn: async () =>
      (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${orgId}/studio/tokens`)).items,
    refetchInterval: poll ? 3000 : false,
  });
}

/**
 * "Waiting for Studio": how to connect the plugin, then the game Studio found, ready to add with
 * one click. Watches for a pending candidate or an experience added from the approve page.
 */
export function AddFromStudioDialog({ trigger }: { trigger?: ReactNode }) {
  const { can } = useOrg();
  const [open, setOpen] = useState(false);
  if (!can('project.create')) return null;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        {trigger ?? (
          <Button variant="primary">
            <MonitorSmartphone aria-hidden />
            Add from Studio
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[8vh] left-1/2 z-50 max-h-[84vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 overflow-y-auto rounded-lg bg-surface p-6 shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline">
          <Dialog.Title className="font-display text-lg font-semibold tracking-tight">
            Add a game from Roblox Studio
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-fg-2">
            The ShipLua plugin reads which game you have open, so you don’t need to look up any IDs.
          </Dialog.Description>
          <Dialog.Close className="absolute top-4 right-4 rounded-md p-1 text-fg-3 hover:text-fg">
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </Dialog.Close>
          {open ? <Waiting onDone={() => setOpen(false)} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Waiting({ onDone }: { onDone: () => void }) {
  const { org, href } = useOrg();
  const router = useRouter();
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  const tokens = useStudioTokens(org.id, true);
  const candidates = usePendingCandidates(org.id, true);
  const projects = useProjects(org.id);
  // Experiences that existed when the dialog opened; a new one came from the approve page.
  const [known, setKnown] = useState<Set<string> | null>(null);
  const { data: current, refetch } = projects;
  useEffect(() => {
    if (current) setKnown((before) => before ?? new Set(current.map((p) => p.id)));
  }, [current]);
  const added = known ? current?.find((p) => !known.has(p.id)) : undefined;
  useEffect(() => {
    const timer = window.setInterval(() => void refetch(), 3000);
    return () => window.clearInterval(timer);
  }, [refetch]);

  const installed = (tokens.data ?? []).length > 0;
  const pending = candidates.data ?? [];
  const commands = origin ? installCommands(origin) : null;
  const open = (projectId: string) => {
    onDone();
    router.push(href(`/experiences/${projectId}`));
  };

  if (added) {
    return (
      <div className="mt-6 rounded-lg bg-bg-subtle p-4 hairline">
        <p className="flex items-center gap-2 font-medium text-fg">
          <Check className="size-4 text-ok" aria-hidden />
          {added.name} was added
        </p>
        <p className="mt-1 text-sm text-fg-2">Studio is connected to it.</p>
        <Button size="sm" variant="primary" className="mt-3" onClick={() => open(added.id)}>
          Open {added.name}
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-5">
      <AddableExperiences onAdded={open} />
      {pending.length > 0 ? (
        <ul className="space-y-3">
          {pending.map((candidate) => (
            <CandidateCard key={candidate.id} candidate={candidate} onAdded={open} />
          ))}
        </ul>
      ) : null}
      <ol className="space-y-4 text-sm">
        <Step n={1} done={installed} title="Install the ShipLua plugin">
          {installed ? (
            'A Studio is already signed in to this workspace.'
          ) : commands ? (
            <div className="mt-2 space-y-2">
              <p className="text-xs text-fg-3">Windows (PowerShell):</p>
              <CopyBlock value={commands.windows} label="Windows install command" />
              <p className="text-xs text-fg-3">Mac (Terminal):</p>
              <CopyBlock value={commands.mac} label="Mac install command" />
              <p className="text-xs text-fg-3">
                Then close and reopen Studio. Plugins only load when Studio starts.
              </p>
            </div>
          ) : null}
        </Step>
        <Step n={2} done={false} title="Open your game and press Connect">
          In Studio, open the place you want to add, then press <b>Connect</b> in the ShipLua panel
          (Plugins tab). Approve the code in the browser tab it opens and pick “Add as a new
          experience”.
        </Step>
      </ol>
      {pending.length === 0 ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md bg-bg-subtle px-3 py-2 text-sm text-fg-2 hairline"
        >
          <Loader2 className="size-4 animate-spin text-brand" aria-hidden />
          Waiting for Studio…
        </p>
      ) : null}
      <p className="text-xs text-fg-3">
        No Studio on this computer?{' '}
        <NewExperienceDialog
          trigger={
            <button type="button" className="text-fg-2 underline underline-offset-4">
              Add it by universe ID
            </button>
          }
        />{' '}
        instead.
      </p>
    </div>
  );
}

function Step({
  n,
  done,
  title,
  children,
}: {
  n: number;
  done: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        className={
          done
            ? 'grid size-6 shrink-0 place-items-center rounded-full bg-ok/15 text-ok'
            : 'grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-xs text-fg-2 hairline'
        }
      >
        {done ? <Check className="size-3.5" aria-hidden /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-fg">{title}</p>
        <div className="mt-0.5 text-fg-2">{children}</div>
      </div>
    </li>
  );
}
