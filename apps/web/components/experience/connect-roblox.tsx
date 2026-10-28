'use client';

import type { AnalyticsAccessRowDto, ConnectionDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link2, Loader2, LogIn } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { RobloxConnectButton } from '@/components/app/reconnect-roblox';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { useConnections } from '@/lib/queries';
import { useExperience } from './experience-context';

const usable = (c: ConnectionDto) => c.status === 'ACTIVE' || c.status === 'DEGRADED';

/**
 * The one next step for this game's Roblox data, done here rather than on studio Integrations:
 * link the universe, reuse a Roblox account the studio already connected, or sign in to Roblox
 * and come straight back to this game.
 */
export function ConnectRobloxAction({
  row,
  size = 'sm',
}: {
  row: AnalyticsAccessRowDto | null;
  size?: 'sm' | 'md';
}) {
  const { org, csrfToken, can, href: workspace } = useOrg();
  const { project, href } = useExperience();
  const queryClient = useQueryClient();
  const connections = useConnections(org.id, can('connection.read'));
  // A Roblox account already connected to the studio but not linked to this game.
  const existing = (connections.data?.items ?? []).find(
    (c) => usable(c) && !c.projectIds.includes(project.id),
  );
  const link = useMutation({
    mutationFn: (connectionId: string) =>
      apiFetch(`/orgs/${org.id}/connections/${connectionId}/projects/${project.id}`, {
        method: 'POST',
        csrfToken,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['orgs', org.id] }),
  });
  const signIn = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: { projectId: project.id, returnTo: href('integration') },
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
  });

  if (row?.state === 'connected') return null;
  if (row?.state === 'needs_universe') {
    return (
      <Button asChild size={size} variant="primary">
        <Link href={href('settings')}>Link the Roblox universe</Link>
      </Button>
    );
  }
  if (!can('connection.create')) {
    return <p className="text-xs text-fg-3">An owner or admin connects Roblox for the studio.</p>;
  }
  // The account is already linked, but Roblox was not given analytics for this experience.
  // Going through connect again asks for the read scopes and lets them pick the experience.
  if (row?.state === 'missing_permission') {
    if (row.connection?.method === 'ROBLOX_API_KEY') {
      return (
        <Button asChild size={size} variant="primary">
          <Link href={workspace('/integrations')}>Check the API key</Link>
        </Button>
      );
    }
    return (
      <RobloxConnectButton
        projectId={project.id}
        returnTo={href('integration')}
        label="Reconnect"
        size={size}
      />
    );
  }
  const error = link.error ?? signIn.error;
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        {existing ? (
          <Button
            size={size}
            variant="primary"
            disabled={link.isPending}
            onClick={() => link.mutate(existing.id)}
          >
            {link.isPending ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <Link2 aria-hidden />
            )}
            Use {existing.robloxOwner?.name ? `@${existing.robloxOwner.name}` : existing.label}
          </Button>
        ) : null}
        <Button
          size={size}
          variant={existing ? 'secondary' : 'primary'}
          disabled={signIn.isPending || signIn.isSuccess}
          onClick={() => signIn.mutate()}
        >
          {signIn.isPending || signIn.isSuccess ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <LogIn aria-hidden />
          )}
          {existing ? 'Use a different Roblox account' : 'Connect with Roblox'}
        </Button>
      </div>
      <FormError
        message={error ? (error instanceof ApiError ? error.body.message : 'Try again.') : null}
      />
    </div>
  );
}
