'use client';

import { isNewerVersion, type StudioPreferencesDto, type StudioTokenDto } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, MonitorSmartphone, Unplug } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel, StatusDot, Tag } from '@/components/ui/misc';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { FormError } from './form-error';
import { PluginInstallOptions } from './plugin-install-options';

const studioKey = (orgId: string) => ['orgs', orgId, 'studio'] as const;
const prefsKey = (orgId: string) => ['orgs', orgId, 'studio-preferences'] as const;
/** The server writes last use at most every five minutes, so "active" allows for that. */
const ACTIVE_MS = 12 * 60_000;

export function useStudioSessions(orgId: string) {
  return useQuery({
    queryKey: studioKey(orgId),
    queryFn: async () =>
      (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${orgId}/studio/tokens`)).items,
  });
}

/**
 * Settings › Studio, first: the Roblox Studios signed in to this studio, the experience each works
 * on, when it was last used, and whether the plugin follows the place you open.
 */
export function StudioSessionsPanel() {
  const { org } = useOrg();
  const tokens = useStudioSessions(org.id);
  return (
    <Panel
      title="Connected Roblox Studios"
      description="Each Studio signed in with the shipLua plugin, the experience it works on, and when it was last used."
      bodyClassName="p-0"
    >
      <QueryState query={tokens} loading={<LoadingState />} permission="view Studio connections">
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No Studio connected yet" className="m-4">
              Install the plugin below, open your place and press Connect in the shipLua panel.
            </EmptyState>
          ) : (
            <SessionList items={items} />
          )
        }
      </QueryState>
      <AutoSwitch />
    </Panel>
  );
}

/** How to install the plugin; folds away once a Studio is connected. */
export function StudioInstallPanel() {
  const { org } = useOrg();
  const tokens = useStudioSessions(org.id);
  return <InstallPanel collapsed={(tokens.data ?? []).length > 0} />;
}

function SessionList({ items }: { items: StudioTokenDto[] }) {
  const { org, can, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/orgs/${org.id}/studio/tokens/${id}`, { method: 'DELETE', csrfToken }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: studioKey(org.id) }),
  });
  const now = Date.now();
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => {
        const active = item.lastUsedAt && now - Date.parse(item.lastUsedAt) < ACTIVE_MS;
        return (
          <li key={item.id} className="flex items-center gap-3 px-4 py-3">
            <MonitorSmartphone className="size-4 shrink-0 text-fg-2" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 truncate text-sm text-fg">
                <span className="truncate">{item.project.name}</span>
                {active ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-ok">
                    <StatusDot tone="ok" pulse />
                    Active now
                  </span>
                ) : null}
              </p>
              <p className="truncate text-xs text-fg-3">
                {item.label} · {item.user.displayName}
                {item.isMine ? ' (you)' : ''} ·{' '}
                {item.lastUsedAt
                  ? `used ${timeAgo(item.lastUsedAt)}`
                  : `connected ${timeAgo(item.createdAt)}`}
              </p>
              <PluginVersion item={item} />
            </div>
            {item.isMine || can('studio.manage') ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(item.id)}
                aria-label={`Disconnect ${item.label}`}
              >
                <Unplug aria-hidden />
                Disconnect
              </Button>
            ) : (
              <Tag>Member</Tag>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "Installed 0.8.x · Latest 0.8.y" with an Update badge and download link when behind. */
function PluginVersion({ item }: { item: StudioTokenDto }) {
  const { pluginVersion: installed, latestPluginVersion: latest } = item;
  if (!installed) {
    return <p className="truncate text-xs text-fg-3">Plugin version: Unknown</p>;
  }
  const behind = isNewerVersion(latest, installed);
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-3">
      <span>
        Installed {installed} · Latest {latest}
      </span>
      {behind ? (
        <>
          <Tag>Update</Tag>
          <a href="/download#download" className="text-accent hover:underline">
            Download
          </a>
        </>
      ) : (
        <span className="text-ok">Up to date</span>
      )}
    </p>
  );
}

/** "Follow the place I open": the member's own setting for their Studios in this studio. */
function AutoSwitch() {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const prefs = useQuery({
    queryKey: prefsKey(org.id),
    queryFn: async () =>
      (await apiFetch<{ preferences: StudioPreferencesDto }>(`/orgs/${org.id}/studio/preferences`))
        .preferences,
  });
  const save = useMutation({
    mutationFn: (autoSwitch: boolean) =>
      apiFetch<{ preferences: StudioPreferencesDto }>(`/orgs/${org.id}/studio/preferences`, {
        method: 'PATCH',
        body: { autoSwitch },
        csrfToken,
      }),
    onSuccess: ({ preferences }) => queryClient.setQueryData(prefsKey(org.id), preferences),
  });
  const checked = save.isPending ? save.variables : (prefs.data?.autoSwitch ?? true);
  return (
    <div className="border-t border-line px-4 py-3">
      <label className={cn('flex items-start gap-3', prefs.data ? 'cursor-pointer' : 'opacity-60')}>
        <input
          type="checkbox"
          checked={checked}
          disabled={!prefs.data || save.isPending}
          onChange={(event) => save.mutate(event.target.checked)}
          className="mt-0.5 size-4 accent-[var(--color-accent)]"
        />
        <span className="min-w-0">
          <span className="block text-sm text-fg">Auto-connect to the game I open</span>
          <span className="block text-xs text-fg-3">
            When you open a place from another experience in this studio, your Studio switches to it
            without signing in again. Off: it stays on the experience you approved.
          </span>
        </span>
      </label>
      {save.isError ? <FormError message="The setting was not saved. Try again." /> : null}
    </div>
  );
}

function InstallPanel({ collapsed }: { collapsed: boolean }) {
  const { href } = useOrg();
  const [open, setOpen] = useState(false);
  const shown = !collapsed || open;
  return (
    <Panel
      title="Install the plugin"
      description={
        <>
          Check scripts and ask the assistant from a panel inside Roblox Studio.{' '}
          <Link href={href('/download#download')} className="underline underline-offset-4">
            Open the download page
          </Link>
        </>
      }
      actions={
        collapsed ? (
          <Button variant="ghost" size="sm" onClick={() => setOpen((value) => !value)}>
            <ChevronRight aria-hidden className={cn('transition-transform', open && 'rotate-90')} />
            {open ? 'Hide steps' : 'Download'}
          </Button>
        ) : null
      }
    >
      {shown ? (
        <ol className="space-y-4 text-sm">
          <li className="space-y-3">
            <p className="font-medium text-fg">1. Get the plugin</p>
            <PluginInstallOptions />
          </li>
          <li>
            <p className="font-medium text-fg">2. Restart Studio</p>
            <p className="mt-0.5 text-xs text-fg-3">
              Close every Studio window and open it again. The shipLua panel opens by itself the
              first time; later it’s under Plugins → Open shipLua.
            </p>
          </li>
          <li>
            <p className="font-medium text-fg">3. Press Connect</p>
            <p className="mt-0.5 text-xs text-fg-3">
              Allow HTTP requests when Studio asks. This site then asks “Is this you?” with the code
              Studio shows. No password or Roblox cookie goes through Studio.
            </p>
          </li>
        </ol>
      ) : collapsed ? (
        <p className="text-sm text-fg-3">
          The plugin is installed on at least one computer. Install it again to update it.
        </p>
      ) : null}
    </Panel>
  );
}
