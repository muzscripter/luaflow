'use client';

import { motion } from 'motion/react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SegmentedTab<T extends string> {
  value: T;
  label: string;
  /** A small count shown after the label, such as waiting approvals. */
  count?: number | null;
  icon?: ReactNode;
}

/**
 * The pill row of tabs used across the app (Agents and approvals, code review reports). The page owns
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
  const pill = useId();
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  // Fade the right edge while more tabs are hidden past it.
  useEffect(() => {
    const el = row.current;
    if (!el) return undefined;
    const update = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [tabs.length]);
  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      className={cn(
        'isolate inline-flex h-9 max-w-full overflow-x-auto rounded-md bg-bg-subtle p-0.5 hairline',
        more && '[mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)]',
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
            'relative inline-flex shrink-0 items-center gap-1.5 rounded-[5px] px-3 text-sm text-fg-3 transition-colors hover:text-fg [&_svg]:size-3.5',
            value === tab.value && 'text-fg',
          )}
        >
          {value === tab.value ? (
            // The selected pill slides between tabs instead of jumping.
            <motion.span
              layoutId={pill}
              transition={{ type: 'spring', bounce: 0.15, duration: 0.35 }}
              className="tab-pill absolute inset-0 -z-10 rounded-[5px] bg-surface-3 shadow-[inset_0_0_0_1px_var(--color-line)]"
            />
          ) : null}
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
