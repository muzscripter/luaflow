'use client';

import { useEffect, useState } from 'react';

/** Whether something is folded away, remembered on this browser under `storageKey`. */
export function useFolded(storageKey: string) {
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    try {
      setFolded(window.localStorage.getItem(storageKey) === '1');
    } catch {
      // non-essential
    }
  }, [storageKey]);
  const toggle = () =>
    setFolded((value) => {
      try {
        window.localStorage.setItem(storageKey, value ? '0' : '1');
      } catch {
        // non-essential
      }
      return !value;
    });
  return [folded, toggle] as const;
}
