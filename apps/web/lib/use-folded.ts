'use client';

import { useEffect, useState } from 'react';

/**
 * Whether something is folded away, remembered on this browser under `storageKey`.
 * `defaultFolded` applies until the person has chosen (it may change while they have not), and
 * when storage is blocked. An empty key never folds and never touches storage (for optional callers).
 */
export function useFolded(storageKey: string, defaultFolded = false) {
  // null: no saved choice yet.
  const [choice, setChoice] = useState<boolean | null>(null);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      setChoice(saved === '1' ? true : saved === '0' ? false : null);
    } catch {
      // non-essential
    }
  }, [storageKey]);
  const folded = choice ?? defaultFolded;
  const toggle = () => {
    if (!storageKey) return;
    setChoice(!folded);
    try {
      window.localStorage.setItem(storageKey, folded ? '0' : '1');
    } catch {
      // non-essential
    }
  };
  return [storageKey ? folded : false, toggle] as const;
}
