'use client';

import { GitCompareArrows } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, type ReactNode, useCallback, useContext, useMemo } from 'react';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { DEFAULT_RANGE, isRange, type Range, RANGES, rangeLabel } from './range';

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
  onRangeChange,
}: {
  children: ReactNode;
  ranges?: readonly Range[];
  defaultRange?: Range;
  /** Told when the person picks a range, e.g. to remember it for them. */
  onRangeChange?: (range: Range) => void;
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
      setRange: (r) => {
        onRangeChange?.(r);
        update('range', r === defaultRange ? null : r);
      },
      setCompare: (c) => update('compare', c ? '1' : null),
    }),
    [range, compare, ranges, update, defaultRange, onRangeChange],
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

/** "Last 28 days ▾": the page-wide range, bound to the dashboard filters. */
export function DateRangeSelect({ className }: { className?: string }) {
  const { range, ranges, setRange } = useDashboardFilters();
  return (
    <Select
      aria-label="Date range"
      value={range}
      onChange={(event) => {
        const next = event.target.value;
        if (isRange(next)) setRange(next);
      }}
      className={cn('w-auto min-w-36 [&_button]:h-8 [&_button]:text-[13px]', className)}
    >
      {ranges.map((r) => (
        <option key={r} value={r}>
          {rangeLabel(r)}
        </option>
      ))}
    </Select>
  );
}

/**
 * The previous-period overlay on one chart. It only draws the dashed prior line: KPI changes
 * always compare with the previous period.
 */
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
      Overlay: previous period
    </button>
  );
}

/**
 * The one filter row above a dashboard: the date range on the left; page filters (children) and
 * freshness text on the right. Filters apply to the whole page; the previous-period overlay is a
 * chart control (CompareToggle), not a page filter.
 */
export function FilterBar({
  children,
  right,
  className,
}: {
  children?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label="Dashboard filters"
      className={cn('flex flex-wrap items-center gap-2 text-[13px]', className)}
    >
      <DateRangeSelect />
      {children || right ? (
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
          {children}
          {right ? <span className="text-2xs text-fg-3">{right}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
