'use client';

import {
  OAUTH_ERRORS,
  type AuthProvidersResponse,
  type IdentityProviderId,
  type OAuthErrorCode,
} from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { apiFetch, apiUrl } from '@/lib/api';
import { keys } from '@/lib/queries';

export const PROVIDER_NAME: Record<IdentityProviderId, string> = {
  roblox: 'Roblox',
};

/** The Roblox logo (the tilted square), path from Simple Icons (CC0). Roblox is a Roblox Corporation trademark. */
export function RobloxMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path
        fill="currentColor"
        d="M18.926 23.998 0 18.892 5.075.002 24 5.108ZM15.348 10.09l-5.282-1.453-1.414 5.273 5.282 1.453z"
      />
    </svg>
  );
}

export const PROVIDER_MARK: Record<
  IdentityProviderId,
  (props: { className?: string }) => ReactNode
> = {
  roblox: RobloxMark,
};

export function useAuthProviders() {
  return useQuery({
    queryKey: keys.authProviders,
    queryFn: () => apiFetch<AuthProvidersResponse>('/auth/providers'),
    staleTime: 5 * 60_000,
  });
}

/** Message for an `?error=` code the sign-in callback sent back, or null. */
export function oauthErrorMessage(code: string | null): string | null {
  return code && code in OAUTH_ERRORS ? OAUTH_ERRORS[code as OAuthErrorCode] : null;
}

const ALL_PROVIDERS: IdentityProviderId[] = ['roblox'];

/**
 * "Continue with Roblox", first on the page. Plain links: the API answers with a
 * redirect to the provider, so this works without JavaScript state and never touches a Roblox
 * password. A provider the server has no keys for is shown switched off rather than hidden, so
 * the page reads the same everywhere and says plainly what is not set up yet.
 */
export function SocialSignIn({ next }: { next: string }) {
  const providers = useAuthProviders();
  const available = new Set(providers.data?.providers ?? []);
  const loaded = providers.data !== undefined;
  const missing = loaded ? ALL_PROVIDERS.filter((provider) => !available.has(provider)) : [];
  // The provider always shows, on login and sign-up. Without server keys it stays switched off
  // instead of disappearing, so the two pages never disagree.
  return (
    <div className="mt-6">
      <div className="grid gap-2.5">
        {ALL_PROVIDERS.map((provider) => {
          const Mark = PROVIDER_MARK[provider];
          const ready = available.has(provider);
          const className =
            'flex h-11 items-center justify-center gap-2.5 rounded-lg bg-white/[0.06] text-sm font-medium text-fg ring-1 ring-white/[0.08] ring-inset transition-colors';
          return ready ? (
            <a
              key={provider}
              href={apiUrl(`/auth/oauth/${provider}/start?next=${encodeURIComponent(next)}`)}
              className={`${className} hover:bg-white/[0.1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
            >
              <Mark className="size-[18px]" />
              Continue with {PROVIDER_NAME[provider]}
            </a>
          ) : (
            <span
              key={provider}
              aria-disabled="true"
              className={`${className} cursor-not-allowed opacity-50`}
            >
              <Mark className="size-[18px]" />
              Continue with {PROVIDER_NAME[provider]}
            </span>
          );
        })}
      </div>
      {missing.map((provider) => (
        <p key={provider} className="mt-2 text-xs text-fg-2">
          {PROVIDER_NAME[provider]} sign-in is not switched on for this server yet.
        </p>
      ))}
      <div className="mt-6 flex items-center gap-3 text-xs text-fg-3" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        or with email
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
