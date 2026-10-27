'use client';

import { GitCompareArrows } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, type ReactNode, useCallback, useContext, useMemo } from 'react';
import { cn } from '@/lib/cn';
import { DEFAULT_RANGE, isRange, type Range, RANGES, rangeLabel } from './range';
import { ToggleGroup } from './toggle-group';

export interface DashboardFilters {
  range: Range;
  compare: boolean;
}

interface FiltersContextValue extends DashboardFilters {
  setRange: (range: Range) => void;
  setCompare: (compare: boolean) => void;
  /** Ranges this page offers (e.g. only up to 28d for performance metrics). */
  ranges: readonly Range[];
}

const FiltersContext = createContext<FiltersContextValue | null>(null);

/**
 * Holds the dashboard range and compare toggle in the URL (`?range=7d&compare=1`) so a shared
 * link opens the same view. Default values are left out of the URL. Uses useSearchParams, so
 * render it inside a Suspense boundary on statically rendered pages.
 */
export function DashboardFiltersProvider({
  children,
  ranges = RANGES,
  defaultRange = DEFAULT_RANGE,
}: {
  children: ReactNode;
  ranges?: readonly Range[];
  defaultRange?: Range;
}) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const raw = params.get('range');
  const range = isRange(raw) && ranges.includes(raw) ? raw : defaultRange;
  const compare = params.get('compare') === '1';

  const update = useCallback(
    (key: string, value: string | null) => {
      const next = new URLSearchParams(params.toString());
      if (value === null) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const value = useMemo<FiltersContextValue>(
    () => ({
      range,
      compare,
      ranges,
      setRange: (r) => update('range', r === defaultRange ? null : r),
      setCompare: (c) => update('compare', c ? '1' : null),
    }),
    [range, compare, ranges, update, defaultRange],
  );
  return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

export function useDashboardFilters(): FiltersContextValue {
  const value = useContext(FiltersContext);
  if (!value) {
    throw new Error('useDashboardFilters must be used inside DashboardFiltersProvider');
  }
  return value;
}

/** A segmented 7d / 14d / 28d / 90d control bound to the dashboard filters. */
export function DateRangeSelect({ className }: { className?: string }) {
  const { range, ranges, setRange } = useDashboardFilters();
  return (
    <ToggleGroup<Range>
      label="Date range"
      value={range}
      onChange={setRange}
      className={className}
      options={ranges.map((r) => ({ value: r, label: r, title: rangeLabel(r) }))}
    />
  );
}

/** Toggles comparison with the prior period of the same length. */
export function CompareToggle({ className }: { className?: string }) {
  const { compare, setCompare } = useDashboardFilters();
  return (
    <button
      type="button"
      aria-pressed={compare}
      onClick={() => setCompare(!compare)}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-3 hairline hover:bg-surface-2 hover:text-fg',
        'aria-pressed:bg-surface-2 aria-pressed:text-fg',
        className,
      )}
    >
      <GitCompareArrows aria-hidden className="size-3.5" />
      Compare
      <span className="sr-only"> with the prior period</span>
    </button>
  );
}

/**
 * The compact filter row above a dashboard: range, compare, then page-specific filters
 * (children) and a right-aligned slot for actions or freshness text.
 */
export function FilterBar({
  children,
  right,
  compare = true,
  className,
}: {
  children?: ReactNode;
  right?: ReactNode;
  /** Hide the compare toggle where no prior period exists. */
  compare?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Dashboard filters"
      className={cn('flex flex-wrap items-center gap-2 text-[13px]', className)}
    >
      <DateRangeSelect />
      {compare ? <CompareToggle /> : null}
      {children}
      {right ? (
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 text-2xs text-fg-3">
          {right}
        </div>
      ) : null}
    </div>
  );
}
