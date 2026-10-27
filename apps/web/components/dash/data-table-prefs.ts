import type { ColumnVisibilityState, SortingState } from '@tanstack/react-table';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readJson, writeJson } from './storage';

export type Density = 'compact' | 'comfortable';

export interface TablePrefs {
  sorting: SortingState;
  columnVisibility: ColumnVisibilityState;
  pageSize: number;
  density: Density;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Keeps only well-formed saved fields; anything else falls back to the defaults. */
export function parsePrefs(raw: unknown, defaults: TablePrefs, pageSizes: readonly number[]) {
  if (!isRecord(raw)) {
    return defaults;
  }
  const sorting = Array.isArray(raw.sorting)
    ? raw.sorting.flatMap((s: unknown) =>
        isRecord(s) && typeof s.id === 'string' && typeof s.desc === 'boolean'
          ? [{ id: s.id, desc: s.desc }]
          : [],
      )
    : defaults.sorting;
  const columnVisibility = isRecord(raw.columnVisibility)
    ? Object.fromEntries(
        Object.entries(raw.columnVisibility).filter(
          (entry): entry is [string, boolean] => typeof entry[1] === 'boolean',
        ),
      )
    : defaults.columnVisibility;
  const pageSize =
    typeof raw.pageSize === 'number' && pageSizes.includes(raw.pageSize)
      ? raw.pageSize
      : defaults.pageSize;
  const density =
    raw.density === 'compact' || raw.density === 'comfortable' ? raw.density : defaults.density;
  return { sorting, columnVisibility, pageSize, density };
}

/**
 * Table preferences saved under `lf:table:${id}`. Loaded after mount so server and client
 * render the same first frame; saving starts once loaded.
 */
export function useTablePrefs(id: string, defaults: TablePrefs, pageSizes: readonly number[]) {
  const key = `lf:table:${id}`;
  const [prefs, setPrefs] = useState<TablePrefs>(defaults);
  const initial = useRef({ defaults, pageSizes });

  useEffect(() => {
    setPrefs(parsePrefs(readJson(key), initial.current.defaults, initial.current.pageSizes));
  }, [key]);

  // Saved only when the person changes something, never from a load, so a remount (or React's
  // double effects in development) cannot overwrite what was saved with the defaults.
  const update = useCallback(
    (next: TablePrefs | ((current: TablePrefs) => TablePrefs)) =>
      setPrefs((current) => {
        const value = typeof next === 'function' ? next(current) : next;
        writeJson(key, value);
        return value;
      }),
    [key],
  );

  return [prefs, update] as const;
}
