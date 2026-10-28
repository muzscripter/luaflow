'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { usePageTrail, type Crumb } from './top-bar';

/**
 * A page's header: title, a line of description, actions on the right, then optional tabs and a
 * filter row. Compact, like a Linear view header. Crumbs go to the top bar, which already says
 * where you are, so they are not repeated here.
 */
export function PageHeader({
  title,
  description,
  actions,
  crumbs,
  meta,
  tabs,
  filters,
  width = 'default',
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  crumbs?: Crumb[];
  meta?: ReactNode;
  /** Secondary navigation under the title, e.g. TabsNav. */
  tabs?: ReactNode;
  /** A FilterBar or other controls that shape the whole page. */
  filters?: ReactNode;
  width?: 'default' | 'wide';
}) {
  usePageTrail(title, crumbs);
  return (
    <header className="border-b border-line">
      <div className={cn(pageWidth(width), 'pt-5', filters ? 'pb-3' : tabs ? 'pb-0' : 'pb-4')}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-[-0.015em]">{title}</h1>
            {description ? (
              <p className="mt-1 max-w-2xl text-[13px] text-fg-2">{description}</p>
            ) : null}
            {meta ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-3">
                {meta}
              </div>
            ) : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
          ) : null}
        </div>
        {tabs ? <div className="mt-3">{tabs}</div> : null}
        {filters ? <div className="mt-3">{filters}</div> : null}
      </div>
    </header>
  );
}

/**
 * One content width for every app page. The same max width and the same padding keep the left
 * edge lined up; tables scroll inside it instead of each page picking its own narrow column.
 */
export function pageWidth(_width: 'default' | 'wide' = 'default') {
  return 'mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8';
}

export function PageBody({
  children,
  className,
  width = 'default',
}: {
  children: ReactNode;
  className?: string;
  width?: 'default' | 'wide';
}) {
  return <div className={cn(pageWidth(width), 'py-5 lg:py-6', className)}>{children}</div>;
}
