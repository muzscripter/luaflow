'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SegmentedTab<T extends string> {
  value: T;
  label: string;
  /** A small count shown after the label, such as waiting approvals. */
  count?: number | null;
  icon?: ReactNode;
}

/**
 * The pill row of tabs used across the app (Agents and approvals, audit reports). The page owns
 * the selected value, usually in the URL, and renders the matching panel itself.
 */
export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
  label = 'Section',
  className,
}: {
  tabs: readonly SegmentedTab<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'inline-flex h-9 max-w-full overflow-x-auto rounded-md bg-bg-subtle p-0.5 hairline',
        className,
      )}
    >
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          onClick={() => onChange(tab.value)}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-[5px] px-3 text-sm text-fg-3 hover:text-fg [&_svg]:size-3.5',
            value === tab.value && 'bg-surface-3 text-fg',
          )}
        >
          {tab.icon}
          {tab.label}
          {tab.count ? (
            <span className="rounded-sm bg-accent/[0.15] px-1 font-mono text-2xs text-fg tabular-nums">
              {tab.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
