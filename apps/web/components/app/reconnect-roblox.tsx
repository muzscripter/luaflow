'use client';

import { useMutation } from '@tanstack/react-query';
import { Loader2, LogIn } from 'lucide-react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';

/**
 * Starts the connect-Roblox OAuth flow again. The server asks for the read scopes
 * (analytics, developer products, game passes), which is separate from sign-in.
 * Remnant finished from closed PR #58 so Game health is not a dead end when the
 * linked account is missing universe.analytics:read.
 */
export function RobloxConnectButton({
  projectId,
  returnTo,
  label,
  size = 'sm',
  variant = 'primary',
}: {
  projectId?: string;
  returnTo: string;
  label: string;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary';
}) {
  const { org, csrfToken, can } = useOrg();
  const start = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: {
          returnTo,
          ...(projectId ? { projectId } : {}),
          prompt: 'consent',
        },
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
  });
  if (!can('connection.create')) {
    return <p className="text-xs text-fg-3">An owner or admin connects Roblox for the studio.</p>;
  }
  const error = start.error;
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        size={size}
        variant={variant}
        disabled={start.isPending || start.isSuccess}
        onClick={() => start.mutate()}
      >
        {start.isPending || start.isSuccess ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <LogIn aria-hidden />
        )}
        {label}
      </Button>
      <FormError
        message={error ? (error instanceof ApiError ? error.body.message : 'Try again.') : null}
      />
    </div>
  );
}
