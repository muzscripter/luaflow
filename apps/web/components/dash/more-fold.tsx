'use client';

import { ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFolded } from '@/lib/use-folded';

/**
 * "Everything else goes behind More": a quiet toggle under the main cards that shows the rest of
 * a page. Folded by default; the choice is remembered on this browser.
 */
export function MoreFold({
  foldKey,
  label = 'More',
  hint,
  forceOpen = false,
  children,
}: {
  foldKey: string;
  label?: string;
  /** What is inside, e.g. "Scheduled events, thumbnail tests". */
  hint?: string;
  /** Show the contents whatever the saved choice, e.g. while a link points at a card inside. */
  forceOpen?: boolean;
  children: ReactNode;
}) {
  const [saved, toggle] = useFolded(foldKey, true);
  const folded = saved && !forceOpen;
  const id = useId();
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={!folded}
        aria-controls={id}
        onClick={toggle}
        className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-xs text-fg-2 hover:text-fg"
      >
        <ChevronDown
          aria-hidden
          className={cn('size-3.5 transition-transform', folded && '-rotate-90')}
        />
        <span className="font-medium">{folded ? label : `Hide ${label.toLowerCase()}`}</span>
        {hint && folded ? <span className="truncate text-fg-3">{hint}</span> : null}
      </button>
      {folded ? null : <div id={id}>{children}</div>}
    </div>
  );
}
