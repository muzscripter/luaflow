'use client';

import type { AuthResponse } from '@luaflow/contracts';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

/**
 * The signed-in member's name, for the marketing header to offer "Continue" instead of "Log in".
 * The session cookie is HttpOnly, so this asks the API once: undefined while asking, null when
 * signed out.
 */
export function useSessionName(): string | null | undefined {
  const [name, setName] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    apiFetch<AuthResponse>('/auth/me')
      .then((auth) => live && setName(auth.user.displayName))
      .catch(() => live && setName(null));
    return () => {
      live = false;
    };
  }, []);
  return name;
}
