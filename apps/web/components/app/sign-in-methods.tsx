'use client';

import type { IdentityProviderId, OAuthLinkResponse, SignInMethods } from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { oauthErrorMessage, PROVIDER_MARK, PROVIDER_NAME } from '@/components/auth/social-sign-in';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { timeAgo } from '@/lib/format';

/**
 * Settings panel: connect or disconnect Roblox sign-in for this account. A Google sign-in linked
 * before Google was removed still shows here, so it can be disconnected.
 */
export function SignInMethodsPanel() {
  const { csrfToken } = useOrg();
  const pathname = usePathname();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(() => oauthErrorMessage(params.get('error')));
  const connected = params.get('connected') as IdentityProviderId | null;
  const methods = useQuery({
    queryKey: keys.signInMethods,
    queryFn: () => apiFetch<SignInMethods>('/auth/methods'),
  });

  const connect = useMutation({
    mutationFn: (provider: IdentityProviderId) =>
      apiFetch<OAuthLinkResponse>(`/auth/oauth/${provider}/link`, {
        method: 'POST',
        body: { next: pathname },
        csrfToken,
      }),
    onSuccess: ({ url }) => {
      window.location.assign(url);
    },
    onError: (caught) => setError(message(caught)),
  });
  const disconnect = useMutation({
    mutationFn: (provider: IdentityProviderId) =>
      apiFetch(`/auth/methods/${provider}`, { method: 'DELETE', csrfToken }),
    onSuccess: () => setError(null),
    onError: (caught) => setError(message(caught)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.signInMethods }),
  });

  return (
    <section id="sign-in" className="scroll-mt-16">
      <Panel
        title="Sign-in methods"
        description="One shipLua account, more than one way in. Your email and your Roblox account both open this same account, and you can link one Roblox account to it. To switch to another, disconnect this one first."
      >
        <FormError message={error} />
        {connected && connected in PROVIDER_NAME && !error ? (
          <p role="status" className="mb-3 text-sm text-ok">
            {PROVIDER_NAME[connected]} is connected.
          </p>
        ) : null}
        <QueryState query={methods} loading={<LoadingState />}>
          {(data) => {
            const linked = new Map(
              data.identities.map((identity) => [identity.provider, identity]),
            );
            const providers = [
              ...new Set([...data.identities.map((i) => i.provider), ...data.available]),
            ];
            // Google no longer signs in, so it never counts as another way in.
            const usable = data.identities.filter((i) => i.provider !== 'google').length;
            const ways = usable + (data.hasPassword ? 1 : 0);
            const lastWay = (provider: string) =>
              provider === 'google'
                ? data.identities.length + (data.hasPassword ? 1 : 0) <= 1
                : ways <= 1;
            return (
              <ul className="divide-y divide-line">
                <li className="flex items-center gap-3 py-3 first:pt-0">
                  <span className="size-[18px] shrink-0" aria-hidden />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="text-fg">Email and password</p>
                    <p className="text-xs text-fg-3">
                      {data.hasPassword
                        ? 'Set'
                        : 'Not set. Use “Forgot your password?” on the login page to add one.'}
                    </p>
                  </div>
                </li>
                {providers.map((provider) => {
                  const Mark = PROVIDER_MARK[provider];
                  const identity = linked.get(provider);
                  const busy =
                    (connect.isPending && connect.variables === provider) ||
                    (disconnect.isPending && disconnect.variables === provider);
                  return (
                    <li key={provider} className="flex items-center gap-3 py-3 last:pb-0">
                      <Mark className="size-[18px] shrink-0 text-fg" />
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="text-fg">{PROVIDER_NAME[provider]}</p>
                        <p className="truncate text-xs text-fg-3">
                          {identity
                            ? `${identity.label ? (provider === 'roblox' ? `@${identity.label}` : identity.label) : 'Connected'}${identity.lastUsedAt ? `, last used ${timeAgo(identity.lastUsedAt)}` : ''}`
                            : 'Not connected'}
                        </p>
                        {provider === 'google' ? (
                          <p className="text-xs text-fg-3">
                            Google sign-in is no longer available. Use your email or Roblox.
                          </p>
                        ) : null}
                      </div>
                      {identity ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy || lastWay(provider)}
                          title={
                            lastWay(provider) ? 'Add another way to sign in first.' : undefined
                          }
                          onClick={() => disconnect.mutate(provider)}
                        >
                          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                          Disconnect
                        </Button>
                      ) : data.available.includes(provider) ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => connect.mutate(provider)}
                        >
                          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                          Connect
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            );
          }}
        </QueryState>
      </Panel>
    </section>
  );
}

function message(caught: unknown) {
  return caught instanceof ApiError ? caught.body.message : 'Something went wrong. Try again.';
}
