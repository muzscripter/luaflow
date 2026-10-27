'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { cn } from '@/lib/cn';

export interface AnalyticsTab<T extends string> {
  value: T;
  label: string;
}

/** The selected tab from `?tab=`, falling back to the first one. */
export function useAnalyticsTab<T extends string>(tabs: readonly AnalyticsTab<T>[]): T {
  const params = useSearchParams();
  const requested = params.get('tab');
  return tabs.find((t) => t.value === requested)?.value ?? (tabs[0]?.value as T);
}

/**
 * Secondary tabs under the page header, as links with `?tab=` so the back button and direct links
 * work. Same underline style as the experience page's tabs.
 */
export function AnalyticsTabs<T extends string>({
  tabs,
  active,
  base,
  label,
}: {
  tabs: readonly AnalyticsTab<T>[];
  active: T;
  /** The page's own path, without a query. */
  base: string;
  label: string;
}) {
  return (
    <div className="border-b border-line">
      <nav
        aria-label={label}
        className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8"
      >
        {tabs.map((tab, index) => (
          <Link
            key={tab.value}
            href={index === 0 ? base : `${base}?tab=${tab.value}`}
            aria-current={active === tab.value ? 'page' : undefined}
            className={cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm transition-colors',
              active === tab.value
                ? 'border-fg text-fg'
                : 'border-transparent text-fg-3 hover:text-fg',
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
