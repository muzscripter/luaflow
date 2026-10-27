'use client';

import type { AuthResponse } from '@luaflow/contracts';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

/**
 * The signed-in member's name, for the marketing header to offer "Continue" instead of "Log in".
 * The session cookie is HttpOnly, so this asks the API once; null while unknown or signed out.
 */
export function useSessionName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    apiFetch<AuthResponse>('/auth/me')
      .then((auth) => live && setName(auth.user.displayName))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return name;
}
