'use client';

import { gameDisplayName, type ProjectDto, type ProjectsLiveResponse } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Cable, Copy, ExternalLink, Settings } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { ContextMenu } from 'radix-ui';
import type { ReactElement } from 'react';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useOrg } from './org-context';
import { menuContent, menuItem } from './sidebar';

/**
 * Right-click on a game anywhere it is listed (sidebar, games table, cards): open it, jump to its
 * setup, copy the universe ID, or archive it. An archived game offers Restore instead; archiving
 * keeps history.
 */
export function GameContextMenu({
  project,
  children,
}: {
  project: ProjectDto;
  /** One element; it becomes the right-click target. */
  children: ReactElement;
}) {
  const { org, href, csrfToken, can } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const base = href(`/experiences/${project.id}`);
  const archived = project.status === 'ARCHIVED';
  // Roblox's name from the live numbers already loaded for the list, instead of "Universe <id>".
  const name = gameDisplayName(
    project,
    queryClient
      .getQueryData<ProjectsLiveResponse>(['orgs', org.id, 'projects', 'live'])
      ?.items.find((item) => item.projectId === project.id)?.name,
  );
  const setStatus = useMutation({
    mutationFn: (status: 'ACTIVE' | 'ARCHIVED') =>
      apiFetch(`/orgs/${org.id}/projects/${project.id}`, {
        method: 'PATCH',
        body: { status },
        csrfToken,
      }),
    onSuccess: async (_, status) => {
      await queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
      if (status === 'ACTIVE') {
        toast({ title: `${name} restored`, tone: 'success' });
        return;
      }
      toast({
        title: `${name} archived`,
        description: 'Find it under Archived on Experiences to restore it.',
        undo: () => setStatus.mutate('ACTIVE'),
      });
      if (pathname.startsWith(base)) router.push(href('/experiences'));
    },
    onError: (error, status) =>
      toast({
        title: status === 'ACTIVE' ? 'Not restored' : 'Not archived',
        description: error instanceof ApiError ? error.body.message : 'Try again.',
        tone: 'error',
      }),
  });

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent} aria-label={`${name} actions`}>
          <ContextMenu.Label className="truncate px-2 py-1.5 text-2xs font-medium text-fg-3">
            {name}
          </ContextMenu.Label>
          <ContextMenu.Item className={menuItem} onSelect={() => router.push(base)}>
            <ExternalLink aria-hidden className="size-3.5" />
            Open
          </ContextMenu.Item>
          <ContextMenu.Item
            className={menuItem}
            onSelect={() => router.push(`${base}/integration`)}
          >
            <Cable aria-hidden className="size-3.5" />
            Integration
          </ContextMenu.Item>
          <ContextMenu.Item className={menuItem} onSelect={() => router.push(`${base}/settings`)}>
            <Settings aria-hidden className="size-3.5" />
            Settings
          </ContextMenu.Item>
          {project.robloxUniverseId ? (
            <ContextMenu.Item
              className={menuItem}
              onSelect={() => {
                void navigator.clipboard
                  ?.writeText(project.robloxUniverseId ?? '')
                  .then(() => toast({ title: 'Universe ID copied' }));
              }}
            >
              <Copy aria-hidden className="size-3.5" />
              Copy universe ID
            </ContextMenu.Item>
          ) : null}
          {can('project.archive') ? (
            <>
              <ContextMenu.Separator className="my-1 h-px bg-line" />
              <ContextMenu.Item
                className={cn(menuItem, !archived && 'text-danger data-[highlighted]:text-danger')}
                disabled={setStatus.isPending}
                onSelect={() => {
                  if (archived) return setStatus.mutate('ACTIVE');
                  void confirm({
                    title: `Archive ${name}?`,
                    description: 'It leaves your lists. History is kept and you can restore it.',
                    confirmLabel: 'Archive',
                    tone: 'danger',
                  }).then((ok) => {
                    if (ok) setStatus.mutate('ARCHIVED');
                  });
                }}
              >
                {archived ? (
                  <ArchiveRestore aria-hidden className="size-3.5" />
                ) : (
                  <Archive aria-hidden className="size-3.5" />
                )}
                {archived ? 'Restore' : 'Archive'}
              </ContextMenu.Item>
            </>
          ) : null}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
