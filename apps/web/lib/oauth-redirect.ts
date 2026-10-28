'use client';

import { useEffect, useState } from 'react';

/**
 * Tracks “we’re leaving for Roblox” so the button can show a spinner during
 * navigation, and clears if the user returns (bfcache back from Roblox error).
 */
export function useLeavingForRedirect() {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const reset = () => setLeaving(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  return {
    leaving,
    go: (url: string) => {
      setLeaving(true);
      window.location.assign(url);
    },
  };
}
