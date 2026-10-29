'use client';

import { GAME_NAME_FALLBACK, type AddableExperienceDto, type ProjectDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArchiveRestore, ImageIcon, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { UpgradeButton, useGameAllowance } from './account-allowance';
import { FormError } from './form-error';
import { useOrg } from './org-context';

const whole = new Intl.NumberFormat('en');

/** Games the studio's Roblox accounts can already read but that are not experiences yet. */
export function useAddableExperiences(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['orgs', orgId, 'projects', 'addable'] as const,
    queryFn: async () =>
      (await apiFetch<{ items: AddableExperienceDto[] }>(`/orgs/${orgId}/projects/addable`)).items,
    enabled,
  });
}

/**
 * One-click adds from the Roblox accounts connected to the studio, so nobody looks up a universe
 * ID for a game shipLua can already see. Nothing when there is nothing to add.
 */
export function AddableExperiences({
  onAdded,
  className,
}: {
  onAdded?: (projectId: string) => void;
  className?: string;
}) {
  const { org, can } = useOrg();
  const allowed = can('project.create') && can('connection.read');
  const addable = useAddableExperiences(org.id, allowed);
  const items = addable.data ?? [];
  if (!allowed || items.length === 0) return null;
  return (
    <section aria-labelledby="addable-experiences" className={className}>
      <h2 id="addable-experiences" className="mb-2 text-[13px] font-medium text-fg">
        Ready to add from your Roblox account
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface text-[13px] hairline">
        {items.map((item) => (
          <AddableRow key={item.universeId} item={item} onAdded={onAdded} />
        ))}
      </ul>
    </section>
  );
}

function AddableRow({
  item,
  onAdded,
}: {
  item: AddableExperienceDto;
  onAdded: ((projectId: string) => void) | undefined;
}) {
  const { org, csrfToken } = useOrg();
  const allowance = useGameAllowance(org.id);
  const queryClient = useQueryClient();
  const name = item.name ?? GAME_NAME_FALLBACK;
  const add = useMutation({
    mutationFn: async () =>
      (
        await apiFetch<{ project: ProjectDto }>(`/orgs/${org.id}/projects`, {
          method: 'POST',
          body: { name: name.slice(0, 100), robloxUniverseId: item.universeId },
          csrfToken,
        })
      ).project,
    onSuccess: async (project) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.projects(org.id) }),
        queryClient.invalidateQueries({ queryKey: ['orgs', org.id, 'projects', 'addable'] }),
      ]);
      onAdded?.(project.id);
    },
  });
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      {item.iconUrl ? (
        <img src={item.iconUrl} alt="" className="size-8 shrink-0 rounded-md hairline" />
      ) : (
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-3 text-fg-4 hairline"
        >
          <ImageIcon className="size-4" strokeWidth={1.75} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-fg">{name}</p>
        <p className="flex items-center gap-1.5 truncate text-xs text-fg-3">
          {item.playing ? (
            <>
              <StatusDot tone="ok" />
              {whole.format(item.playing)} playing ·{' '}
            </>
          ) : null}
          Via {item.via}
        </p>
        <FormError
          message={
            add.error
              ? add.error instanceof ApiError
                ? add.error.body.message
                : 'Try again.'
              : null
          }
        />
      </div>
      {item.archivedProjectId ? (
        <RestoreArchivedButton projectId={item.archivedProjectId} onRestored={onAdded} />
      ) : allowance.data?.canAdd === false ? (
        <UpgradeButton />
      ) : (
        <Button size="sm" variant="secondary" disabled={add.isPending} onClick={() => add.mutate()}>
          {add.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          Add
        </Button>
      )}
    </li>
  );
}

/**
 * "Archived · Restore" for a Roblox game the studio archived: the connection can read it, so
 * it is listed instead of hidden, and restoring brings the existing game back with its history.
 */
export function RestoreArchivedButton({
  projectId,
  onRestored,
  className,
}: {
  projectId: string;
  onRestored?: ((projectId: string) => void) | undefined;
  className?: string;
}) {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org.id}/projects/${projectId}`, {
        method: 'PATCH',
        body: { status: 'ACTIVE' },
        csrfToken,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
      onRestored?.(projectId);
    },
  });
  return (
    <Button
      size="sm"
      variant="secondary"
      className={className}
      disabled={restore.isPending}
      onClick={() => restore.mutate()}
    >
      {restore.isPending ? (
        <Loader2 className="animate-spin" aria-hidden />
      ) : (
        <ArchiveRestore aria-hidden />
      )}
      Archived · Restore
    </Button>
  );
}
