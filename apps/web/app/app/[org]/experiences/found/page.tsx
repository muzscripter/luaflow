'use client';

import type { AddableExperienceDto, ProjectDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ImageIcon, Loader2, LogIn, Plus, RefreshCw } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useState } from 'react';
import { useAddableExperiences } from '@/components/app/addable-experiences';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { InfoTip } from '@/components/dash/hint';
import { ConnectPreview } from '@/components/experience/previews';
import { EmptyState, ErrorState, LoadingState, PermissionDeniedState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CardSpotlight } from '@/components/ui/card-spotlight';
import { StatusDot } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { keys, useConnections } from '@/lib/queries';

const whole = new Intl.NumberFormat('en');

/**
 * Games ShipLua found through the studio's Roblox accounts: every experience a connected account
 * allowed on Roblox's permission screen that isn't in the studio yet. One click adds it, with
 * its universe already linked, so nobody looks up an ID or types a code.
 */
export default function FoundExperiencesPage() {
  const { org, can, href } = useOrg();
  const allowed = can('project.create') && can('connection.read');
  const connections = useConnections(org.id, allowed);
  const addable = useAddableExperiences(org.id, allowed);
  // Games added on this visit stay on the page as "Open game" after the list refetches without them.
  const [added, setAdded] = useState<
    Map<string, { item: AddableExperienceDto; projectId: string }>
  >(new Map());
  const accounts = (connections.data?.items ?? []).filter(
    (c) => c.status === 'ACTIVE' || c.status === 'DEGRADED',
  );
  const items = addable.data ?? [];
  const shown = [
    ...items,
    ...[...added.values()]
      .map((entry) => entry.item)
      .filter((item) => !items.some((other) => other.universeId === item.universeId)),
  ];

  return (
    <>
      <PageHeader
        title="Found on Roblox"
        description="Games your connected Roblox accounts can read. Add one in a click; ShipLua links its universe for you."
        crumbs={[{ label: 'Experiences', href: href('/experiences') }]}
        actions={
          accounts.length > 0 ? (
            <>
              <Button
                variant="ghost"
                onClick={() => void addable.refetch()}
                disabled={addable.isFetching}
              >
                <RefreshCw aria-hidden className={addable.isFetching ? 'animate-spin' : ''} />
                Look again
              </Button>
              <ConnectRobloxButton variant="secondary" label="Add another Roblox account" />
            </>
          ) : null
        }
      />
      <PageBody width="wide">
        {!allowed ? (
          <PermissionDeniedState action="add experiences" />
        ) : connections.isPending || addable.isPending ? (
          <LoadingState label="Looking for your games on Roblox…" />
        ) : connections.isError || addable.isError ? (
          <ErrorState
            title="Couldn’t look for your games"
            action={
              <Button size="sm" onClick={() => void addable.refetch()}>
                Try again
              </Button>
            }
          >
            ShipLua’s own request failed, not Roblox.
          </ErrorState>
        ) : accounts.length === 0 ? (
          <NoAccount />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={Check}
            title="Every game we can see is already added"
            action={<ConnectRobloxButton variant="secondary" label="Pick more games on Roblox" />}
          >
            Roblox only shares the experiences you pick on its permission screen. To add another
            game, connect again and tick it there.
          </EmptyState>
        ) : (
          <div className="space-y-4">
            <p className="flex items-center gap-1.5 text-xs text-fg-3">
              {shown.length} {shown.length === 1 ? 'game' : 'games'} from{' '}
              {accounts
                .map((c) => (c.robloxOwner?.name ? `@${c.robloxOwner.name}` : c.label))
                .join(', ')}
              <InfoTip title="Missing a game?">
                Roblox only shares the experiences ticked on its permission screen. Use “Add another
                Roblox account” and tick the game there, or add it by universe ID on Experiences.
              </InfoTip>
            </p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {shown.map((item, index) => (
                <FoundCard
                  key={item.universeId}
                  item={item}
                  index={index}
                  projectId={added.get(item.universeId)?.projectId ?? null}
                  onAdded={(projectId) =>
                    setAdded((map) => new Map(map).set(item.universeId, { item, projectId }))
                  }
                />
              ))}
            </ul>
          </div>
        )}
      </PageBody>
    </>
  );
}

function FoundCard({
  item,
  index,
  projectId,
  onAdded,
}: {
  item: AddableExperienceDto;
  index: number;
  projectId: string | null;
  onAdded: (projectId: string) => void;
}) {
  const { org, csrfToken, href } = useOrg();
  const queryClient = useQueryClient();
  const reduce = useReducedMotion();
  const name = item.name ?? `Universe ${item.universeId}`;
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
      onAdded(project.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.projects(org.id) }),
        queryClient.invalidateQueries({ queryKey: ['orgs', org.id, 'projects', 'addable'] }),
      ]);
    },
  });
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: Math.min(index, 10) * 0.05, ease: [0.16, 1, 0.3, 1] }}
    >
      <CardSpotlight
        radius={260}
        className="h-full overflow-hidden rounded-xl border-0 p-0 shadow-panel"
      >
        <div className="relative z-20 flex h-full flex-col">
          <div className="relative aspect-[16/9] overflow-hidden bg-surface-2">
            {item.iconUrl ? (
              <img
                src={item.iconUrl}
                alt=""
                className="absolute inset-0 size-full scale-110 object-cover opacity-40 blur-xl"
              />
            ) : null}
            <div className="absolute inset-0 flex items-center justify-center">
              {item.iconUrl ? (
                <img
                  src={item.iconUrl}
                  alt=""
                  className="size-20 rounded-2xl object-cover shadow-panel"
                />
              ) : (
                <span className="flex size-20 items-center justify-center rounded-2xl bg-surface-3 text-fg-4 shadow-panel">
                  <ImageIcon aria-hidden className="size-6" strokeWidth={1.5} />
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-1 flex-col gap-3 p-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-fg">{name}</p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-fg-3">
                {typeof item.playing === 'number' ? (
                  <>
                    <StatusDot tone={item.playing > 0 ? 'ok' : 'idle'} pulse={item.playing > 0} />
                    {whole.format(item.playing)} playing ·{' '}
                  </>
                ) : null}
                via {item.via}
              </p>
            </div>
            <FormError
              message={
                add.error
                  ? add.error instanceof ApiError
                    ? add.error.body.message
                    : 'Try again.'
                  : null
              }
            />
            <div className="mt-auto">
              {projectId ? (
                <Button asChild size="sm" variant="secondary" className="w-full">
                  <Link href={href(`/experiences/${projectId}`)}>
                    <Check aria-hidden className="text-ok" />
                    Added · Open game
                  </Link>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  className="w-full"
                  disabled={add.isPending}
                  onClick={() => add.mutate()}
                >
                  {add.isPending ? (
                    <Loader2 aria-hidden className="animate-spin" />
                  ) : (
                    <Plus aria-hidden />
                  )}
                  Add to studio
                </Button>
              )}
            </div>
          </div>
        </div>
      </CardSpotlight>
    </motion.li>
  );
}

/** Before any Roblox account is connected: what this page does, and the one button. */
function NoAccount() {
  const { can } = useOrg();
  return (
    <CardSpotlight radius={420} className="overflow-hidden rounded-xl border-0 p-0 shadow-panel">
      <div className="relative z-20 grid gap-6 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:items-center">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">
            Find your games automatically
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-fg-2">
            Sign in with Roblox and tick the experiences you manage on Roblox’s permission screen.
            They show up here, ready to add in one click. No universe IDs, no codes, and ShipLua
            never sees your password.
          </p>
          <div className="mt-6">
            {can('connection.create') ? (
              <ConnectRobloxButton variant="primary" label="Connect Roblox" />
            ) : (
              <p className="text-xs text-fg-3">An owner or admin connects Roblox for the studio.</p>
            )}
          </div>
        </div>
        <div className="rounded-xl bg-bg-subtle shadow-panel">
          <ConnectPreview />
        </div>
      </div>
    </CardSpotlight>
  );
}

/** Starts Roblox sign-in for the studio and comes back to this page. */
function ConnectRobloxButton({
  variant,
  label,
}: {
  variant: 'primary' | 'secondary';
  label: string;
}) {
  const { org, csrfToken, href, can } = useOrg();
  const start = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: { returnTo: href('/experiences/found') },
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
  });
  if (!can('connection.create')) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant={variant}
        disabled={start.isPending || start.isSuccess}
        onClick={() => start.mutate()}
      >
        {start.isPending || start.isSuccess ? (
          <Loader2 aria-hidden className="animate-spin" />
        ) : (
          <LogIn aria-hidden />
        )}
        {label}
      </Button>
      <FormError
        message={
          start.error
            ? start.error instanceof ApiError
              ? start.error.body.message
              : 'Try again.'
            : null
        }
      />
    </div>
  );
}
