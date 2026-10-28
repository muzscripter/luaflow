'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFolded } from '@/lib/use-folded';
import { FoldTitle } from './fold-title';

/**
 * Same surface as `Panel`, but the title folds the body away and remembers the choice on this
 * browser. Use for long settings, billing history, and AI proposal stacks.
 */
export function CollapsiblePanel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  id,
  foldKey,
  defaultFolded = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
  foldKey: string;
  defaultFolded?: boolean;
}) {
  const [folded, toggle] = useFolded(foldKey, defaultFolded);

  return (
    <section id={id} className={cn('rounded-lg bg-surface hairline shadow-panel', className)}>
      <header
        className={cn(
          'flex min-h-11 items-center justify-between gap-4 px-4 py-2.5',
          !folded && 'border-b border-line',
        )}
      >
        <div className="min-w-0">
          <h2 className="truncate text-sm font-medium">
            <FoldTitle folded={folded} onToggle={toggle}>
              {title}
            </FoldTitle>
          </h2>
          {!folded && description ? (
            <p className="mt-0.5 text-xs text-fg-3">{description}</p>
          ) : null}
        </div>
        {!folded && actions ? (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        ) : null}
      </header>
      {folded ? null : <div className={cn('p-4', bodyClassName)}>{children}</div>}
    </section>
  );
}
