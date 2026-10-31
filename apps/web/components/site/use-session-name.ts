'use client';

import { useEffect, useState } from 'react';
import { browserApiOrigin } from '@/lib/api-origin';
import { hasSessionHint, setSessionHint } from '@/lib/session-hint';

/**
 * The signed-in member's name, for the marketing header to offer "Continue" instead of "Log in".
 * The session cookie is HttpOnly, so this asks the API once: undefined while asking, null when
 * signed out. A plain fetch, not the app's API client, so marketing pages do not load the shared
 * schemas (zod) just for this.
 */
export function useSessionName(): string | null | undefined {
  const [name, setName] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    // Signed out in this browser (as far as the app knows): don't ask, and don't log a 401.
    if (!hasSessionHint()) {
      setName(null);
      return;
    }
    const origin =
      browserApiOrigin(process.env.NODE_ENV ?? 'production', process.env.NEXT_PUBLIC_API_ORIGIN) ??
      '';
    fetch(`${origin}/v1/auth/me`, { credentials: 'include' })
      .then((response) => {
        if (response.status === 401) setSessionHint(false);
        return response.ok ? response.json() : null;
      })
      .then((auth: { user?: { displayName?: string } } | null) => {
        if (live) setName(auth?.user?.displayName ?? null);
      })
      .catch(() => live && setName(null));
    return () => {
      live = false;
    };
  }, []);
  return name;
}
