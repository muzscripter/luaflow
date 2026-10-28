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
  google: 'Google',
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

export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.96 10.96 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

export const PROVIDER_MARK: Record<
  IdentityProviderId,
  (props: { className?: string }) => ReactNode
> = {
  roblox: RobloxMark,
  google: GoogleMark,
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

const ALL_PROVIDERS: IdentityProviderId[] = ['roblox', 'google'];

/**
 * "Continue with Roblox / Google", first on the page. Plain links: the API answers with a
 * redirect to the provider, so this works without JavaScript state and never touches a Roblox
 * password. A provider the server has no keys for is shown switched off rather than hidden, so
 * the page reads the same everywhere and says plainly what is not set up yet.
 */
export function SocialSignIn({ next }: { next: string }) {
  const providers = useAuthProviders();
  const available = new Set(providers.data?.providers ?? []);
  const loaded = providers.data !== undefined;
  const missing = loaded ? ALL_PROVIDERS.filter((provider) => !available.has(provider)) : [];
  // Both providers always show, on login and sign-up. One the server has no keys for stays
  // switched off instead of disappearing, so the two pages never disagree.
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
      {missing.length > 0 ? (
        <p className="mt-2 text-xs text-fg-2">
          {missing.length === 1
            ? `${PROVIDER_NAME[missing[0] ?? 'google']} sign-in is not switched on for this server yet.`
            : 'Roblox and Google sign-in are not switched on for this server yet.'}
        </p>
      ) : null}
      <div className="mt-6 flex items-center gap-3 text-xs text-fg-3" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        or with email
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
