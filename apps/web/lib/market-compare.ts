'use client';

import { useSyncExternalStore } from 'react';
import { safeStorage } from '@/components/dash/storage';

/** Games picked for side-by-side comparison, kept in this browser only (up to four). */
const KEY = 'shiplua.market.compare';
export const COMPARE_MAX = 4;
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(safeStorage.getItem(KEY) ?? '[]') as unknown;
    cache = Array.isArray(parsed)
      ? parsed
          .filter((v): v is string => typeof v === 'string' && /^\d{1,19}$/.test(v))
          .slice(0, COMPARE_MAX)
      : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(ids: string[]) {
  cache = ids.slice(0, COMPARE_MAX);
  safeStorage.setItem(KEY, JSON.stringify(cache));
  listeners.forEach((l) => l());
}

const EMPTY: string[] = [];

export function useCompareSet() {
  const ids = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => EMPTY,
  );
  return {
    ids,
    has: (id: string) => ids.includes(id),
    toggle: (id: string) =>
      write(ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id].slice(-COMPARE_MAX)),
    set: write,
    clear: () => write([]),
  };
}
