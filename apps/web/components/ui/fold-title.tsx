'use client';

import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * A section title that folds the body away. Same control as Home overview sections and the
 * sidebar groups, so folding feels the same across the app.
 */
export function FoldTitle({
  folded,
  onToggle,
  children,
  className,
}: {
  folded: boolean;
  onToggle: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={!folded}
      onClick={onToggle}
      className={cn(
        '-mx-1 inline-flex max-w-full items-center gap-1 rounded-sm px-1 text-left text-sm font-medium text-fg hover:text-fg-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
        className,
      )}
    >
      <ChevronDown
        aria-hidden
        className={cn(
          'size-3.5 shrink-0 text-fg-3 transition-transform duration-200',
          folded && '-rotate-90',
        )}
      />
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}
