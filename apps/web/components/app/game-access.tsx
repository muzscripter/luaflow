'use client';

import type { GameAccessDto, OrgRoleDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Gamepad2, Users } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { LoadingState } from '@/components/states';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { useMembers, useProjects } from '@/lib/queries';
import { roleLabel } from '@/lib/roles';
import { FormError } from './form-error';
import { useOrg } from './org-context';
import { QueryState } from './query-state';

const accessKey = (orgId: string) => ['orgs', orgId, 'game-access'] as const;
const teamKey = (orgId: string, projectId: string) =>
  ['orgs', orgId, 'projects', projectId, 'team'] as const;

const UNLIMITED_ROLES: ReadonlySet<OrgRoleDto> = new Set(['OWNER', 'ADMIN']);

const item =
  'flex h-7 cursor-default items-center gap-2 rounded-sm px-2 text-[13px] text-fg-2 outline-none data-highlighted:bg-surface-3 data-highlighted:text-fg';
const trigger =
  'inline-flex h-7 items-center gap-1.5 rounded-md bg-bg-subtle px-2 text-xs text-fg hairline disabled:opacity-60';

/** Everyone's game access, for owners and admins (others get only their own). */
export function useGameAccess(orgId: string, enabled = true) {
  return useQuery({
    queryKey: accessKey(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: GameAccessDto[] }>(`/orgs/${orgId}/game-access`)).items,
    enabled,
  });
}

/**
 * Which games one member can open: every game, or only the teams picked here. Owners and admins
 * always see every game, so they get a label instead of a menu.
 */
export function GameAccessMenu({
  userId,
  role,
  name,
}: {
  userId: string;
  role: OrgRoleDto;
  name: string;
}) {
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const allowed = can('member.games');
  const access = useGameAccess(org.id, allowed);
  const projects = useProjects(org.id);
  const save = useMutation({
    mutationFn: (body: { limited: boolean; projectIds: string[] }) =>
      apiFetch<{ access: GameAccessDto }>(`/orgs/${org.id}/game-access/${userId}`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['orgs', org.id] }),
  });

  if (UNLIMITED_ROLES.has(role)) {
    return <span className="text-xs text-fg-3">All games</span>;
  }
  if (!allowed) return null;

  const mine = access.data?.find((row) => row.userId === userId);
  const games = (projects.data ?? []).filter((project) => project.status === 'ACTIVE');
  const limited = mine?.limited ?? false;
  const picked = new Set(mine?.projectIds ?? []);
  const summary = !mine
    ? 'Games'
    : !limited
      ? 'All games'
      : picked.size === 0
        ? 'No games'
        : picked.size === 1
          ? (games.find((game) => picked.has(game.id))?.name ?? '1 game')
          : `${picked.size} games`;

  const toggle = (projectId: string, on: boolean) => {
    const next = new Set(picked);
    if (on) next.add(projectId);
    else next.delete(projectId);
    save.mutate({ limited: true, projectIds: [...next] });
  };

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          className={trigger}
          disabled={!mine || save.isPending}
          aria-label={`Games ${name} can open`}
        >
          <Gamepad2 aria-hidden className="size-3.5 text-fg-3" />
          <span className="max-w-32 truncate">{summary}</span>
          <ChevronDown aria-hidden className="size-3 text-fg-3" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            className="z-50 max-h-80 w-64 overflow-y-auto rounded-md bg-surface-2 p-1 shadow-pop"
          >
            <DropdownMenu.RadioGroup
              value={limited ? 'some' : 'all'}
              onValueChange={(value) =>
                save.mutate({ limited: value === 'some', projectIds: [...picked] })
              }
            >
              <DropdownMenu.RadioItem value="all" className={item}>
                <Indicator />
                Every game, now and later
              </DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="some" className={item}>
                <Indicator />
                Only the games I pick
              </DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
            {limited ? (
              <>
                <DropdownMenu.Separator className="my-1 h-px bg-line" />
                {games.length === 0 ? (
                  <p className="px-2 py-1.5 text-xs text-fg-3">No games in this studio yet.</p>
                ) : (
                  games.map((game) => (
                    <DropdownMenu.CheckboxItem
                      key={game.id}
                      checked={picked.has(game.id)}
                      onCheckedChange={(checked) => toggle(game.id, checked)}
                      onSelect={(event) => event.preventDefault()}
                      className={item}
                    >
                      <span className="flex size-3.5 items-center justify-center">
                        <DropdownMenu.ItemIndicator>
                          <Check aria-hidden className="size-3.5" />
                        </DropdownMenu.ItemIndicator>
                      </span>
                      <span className="truncate">{game.name}</span>
                    </DropdownMenu.CheckboxItem>
                  ))
                )}
              </>
            ) : null}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {save.error ? (
        <FormError
          message={
            save.error instanceof ApiError ? save.error.body.message : 'Not saved. Try again.'
          }
        />
      ) : null}
    </>
  );
}

function Indicator() {
  return (
    <span className="flex size-3.5 items-center justify-center">
      <DropdownMenu.ItemIndicator>
        <Check aria-hidden className="size-3.5" />
      </DropdownMenu.ItemIndicator>
    </span>
  );
}

interface TeamMember {
  userId: string;
  displayName: string;
  role: OrgRoleDto;
  access: 'all' | 'team';
}

/** A game's People: who can open it, and for owners and admins, adding the limited members. */
export function GamePeoplePanel({ projectId }: { projectId: string }) {
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const team = useQuery({
    queryKey: teamKey(org.id, projectId),
    queryFn: async () =>
      (await apiFetch<{ items: TeamMember[] }>(`/orgs/${org.id}/projects/${projectId}/team`)).items,
  });
  const manage = can('member.games');
  const access = useGameAccess(org.id, manage);
  const set = useMutation({
    mutationFn: (body: { userId: string; onTeam: boolean }) =>
      apiFetch(`/orgs/${org.id}/projects/${projectId}/team`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['orgs', org.id] }),
  });
  const onTeam = new Set((team.data ?? []).map((member) => member.userId));
  const addable = (access.data ?? []).filter((row) => row.limited && !onTeam.has(row.userId));
  return (
    <Panel
      title="People"
      description="Who can open this game. Owners, admins and anyone not limited to some games see every game; change that on Team."
      bodyClassName="p-0"
    >
      <QueryState query={team} loading={<LoadingState />} permission="view this game's people">
        {(items) => (
          <ul className="divide-y divide-line">
            {items.map((member) => (
              <li key={member.userId} className="flex items-center gap-3 px-4 py-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs text-fg-2 hairline">
                  {member.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-fg">
                  {member.displayName}
                  <span className="text-fg-3"> · {roleLabel(member.role)}</span>
                </span>
                {member.access === 'all' ? (
                  <Tag>All games</Tag>
                ) : manage ? (
                  <button
                    type="button"
                    disabled={set.isPending}
                    onClick={() => set.mutate({ userId: member.userId, onTeam: false })}
                    className="text-xs text-fg-3 hover:text-fg"
                  >
                    Remove from game
                  </button>
                ) : (
                  <Tag>On this game</Tag>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {manage && addable.length > 0 ? (
        <AddToGame
          candidates={addable.map((row) => row.userId)}
          onAdd={(userId) => set.mutate({ userId, onTeam: true })}
          pending={set.isPending}
        />
      ) : null}
      {set.error ? (
        <div className="px-4 pb-3">
          <FormError
            message={
              set.error instanceof ApiError ? set.error.body.message : 'Not saved. Try again.'
            }
          />
        </div>
      ) : null}
    </Panel>
  );
}

function AddToGame({
  candidates,
  onAdd,
  pending,
}: {
  candidates: string[];
  onAdd: (userId: string) => void;
  pending: boolean;
}) {
  const { org } = useOrg();
  const members = useMembers(org.id);
  const names = new Map((members.data ?? []).map((m) => [m.userId, m.displayName]));
  return (
    <div className="border-t border-line px-4 py-3">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className={trigger} disabled={pending}>
          <Users aria-hidden className="size-3.5 text-fg-3" />
          Add someone to this game
          <ChevronDown aria-hidden className="size-3 text-fg-3" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            className="z-50 max-h-72 w-60 overflow-y-auto rounded-md bg-surface-2 p-1 shadow-pop"
          >
            {candidates.map((userId) => (
              <DropdownMenu.Item key={userId} className={item} onSelect={() => onAdd(userId)}>
                <span className="truncate">{names.get(userId) ?? 'Member'}</span>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
