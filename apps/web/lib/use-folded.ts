'use client';

import { useEffect, useState } from 'react';

/**
 * Whether something is folded away, remembered on this browser under `storageKey`.
 * `defaultFolded` applies until localStorage answers (or when storage is blocked).
 * An empty key never folds and never touches storage (for optional callers).
 */
export function useFolded(storageKey: string, defaultFolded = false) {
  const [folded, setFolded] = useState(defaultFolded);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === '1') setFolded(true);
      else if (saved === '0') setFolded(false);
    } catch {
      // non-essential
    }
  }, [storageKey]);
  const toggle = () => {
    if (!storageKey) return;
    setFolded((value) => {
      try {
        window.localStorage.setItem(storageKey, value ? '0' : '1');
      } catch {
        // non-essential
      }
      return !value;
    });
  };
  return [storageKey ? folded : false, toggle] as const;
}
