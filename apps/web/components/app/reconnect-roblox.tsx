'use client';

import { useMutation } from '@tanstack/react-query';
import { Loader2, LogIn } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { useLeavingForRedirect } from '@/lib/oauth-redirect';
import { robloxOAuthStartBody } from '@/lib/roblox-oauth';

/**
 * The one "Connect / Reconnect Roblox" button. It starts OAuth for the studio's read scopes
 * (separate from sign-in) and comes back to the page it was pressed on, or `returnTo`. With
 * `projectId`, that game is linked even if the person picks other games or partial scopes.
 * Disabled from the press until the browser has left for Roblox.
 */
export function RobloxConnectButton({
  projectId,
  returnTo,
  label = 'Connect with Roblox',
  size = 'sm',
  variant = 'primary',
  hideWhenNotAllowed = false,
}: {
  projectId?: string | undefined;
  returnTo?: string;
  label?: string;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary';
  /** Render nothing (instead of a note) for members who can't connect. */
  hideWhenNotAllowed?: boolean;
}) {
  const { org, csrfToken, can } = useOrg();
  const pathname = usePathname();
  const { leaving, go } = useLeavingForRedirect();
  const start = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: robloxOAuthStartBody({ returnTo: returnTo ?? pathname, projectId }),
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => go(authorizationUrl),
  });
  if (!can('connection.create')) {
    if (hideWhenNotAllowed) return null;
    return <p className="text-xs text-fg-3">An owner or admin connects Roblox for the studio.</p>;
  }
  const error = start.error;
  const busy = start.isPending || start.isSuccess || leaving;
  return (
    <div className="flex flex-col items-start gap-2">
      <Button size={size} variant={variant} disabled={busy} onClick={() => start.mutate()}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
        {label}
      </Button>
      <FormError
        message={error ? (error instanceof ApiError ? error.body.message : 'Try again.') : null}
      />
    </div>
  );
}
