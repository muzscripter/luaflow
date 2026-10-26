'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Reads `#token=…` from the URL fragment, then removes it from the address bar so it does
 * not linger in history. Fragments are never sent to servers.
 * Returns undefined until read, then the token or null.
 */
export function useFragmentToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  // Effects can run twice (React strict mode); the second run must not see the stripped URL.
  const read = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    read.current ??= new URLSearchParams(window.location.hash.slice(1)).get('token');
    const value = read.current;
    setToken(value);
    if (value) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);
  return token;
}
