'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Archive, Cable, Copy, ExternalLink, Settings } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { ContextMenu } from 'radix-ui';
import type { ReactElement } from 'react';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useOrg } from './org-context';
import { menuContent, menuItem } from './sidebar';

/**
 * Right-click on a game anywhere it is listed (sidebar, games table, cards): open it, jump to its
 * setup, copy the universe ID, or archive it. Archiving keeps history and can be undone in the
 * game's settings.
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
  const queryClient = useQueryClient();
  const base = href(`/experiences/${project.id}`);
  const archive = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org.id}/projects/${project.id}`, {
        method: 'PATCH',
        body: { status: 'ARCHIVED' },
        csrfToken,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
      toast({
        title: `${project.name} archived`,
        description: 'Restore it any time from the game’s settings.',
      });
      if (pathname.startsWith(base)) router.push(href('/experiences'));
    },
    onError: (error) =>
      toast({
        title: 'Not archived',
        description: error instanceof ApiError ? error.body.message : 'Try again.',
      }),
  });

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent} aria-label={`${project.name} actions`}>
          <ContextMenu.Label className="truncate px-2 py-1.5 text-2xs font-medium text-fg-3">
            {project.name}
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
                className={cn(menuItem, 'text-danger data-[highlighted]:text-danger')}
                disabled={archive.isPending}
                onSelect={() => {
                  if (
                    window.confirm(
                      `Archive ${project.name}? It leaves your lists; history is kept and you can restore it.`,
                    )
                  )
                    archive.mutate();
                }}
              >
                <Archive aria-hidden className="size-3.5" />
                Archive
              </ContextMenu.Item>
            </>
          ) : null}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
