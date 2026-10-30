'use client';

import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { FeatureHelp, type FeatureHelpInfo } from './feature-help';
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
  tabsFlush = false,
  filters,
  width = 'default',
  help,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  crumbs?: Crumb[];
  meta?: ReactNode;
  /** Secondary navigation under the title, e.g. TabsNav. */
  tabs?: ReactNode;
  /** Underline tabs (TabsNav) sit on the header border; pill tabs (SegmentedTabs) leave room. */
  tabsFlush?: boolean;
  /** A FilterBar or other controls that shape the whole page. */
  filters?: ReactNode;
  width?: 'default' | 'wide' | 'narrow';
  /** An (i) tooltip and a Learn more link to /docs. */
  help?: FeatureHelpInfo;
  /** A back link for phones, where the top bar hides all but the last crumb. */
  back?: { label: string; href: string };
}) {
  usePageTrail(title, crumbs);
  return (
    <header className="border-b border-line">
      <div
        className={cn(pageWidth(width), 'pt-5', tabs && tabsFlush && !filters ? 'pb-0' : 'pb-4')}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {back ? (
              <Link
                href={back.href}
                className="mb-2 inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg md:hidden"
              >
                <ChevronLeft aria-hidden className="size-3.5" />
                {back.label}
              </Link>
            ) : null}
            <div className="flex items-center gap-1.5">
              <h1 className="truncate text-lg font-semibold tracking-[-0.015em]">{title}</h1>
              {help ? <FeatureHelp help={help} /> : null}
            </div>
            {description ? (
              <p
                className={cn(
                  'mt-1 text-[13px] text-fg-2',
                  width === 'narrow' ? 'max-w-none' : 'max-w-2xl',
                )}
              >
                {description}
                {help ? (
                  <>
                    {' '}
                    <Link href={help.href} className="text-fg underline underline-offset-4">
                      Learn more
                    </Link>
                  </>
                ) : null}
              </p>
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
        {filters ? <div className={tabs && !tabsFlush ? 'mt-4' : 'mt-3'}>{filters}</div> : null}
      </div>
    </header>
  );
}

/**
 * One content width for the dashboard. Default and wide share the same horizontal padding so
 * pages line up; wide only grows the cap for tables; narrow centers a comfortable settings column.
 */
export function pageWidth(width: 'default' | 'wide' | 'narrow' = 'default') {
  return cn(
    'mx-auto w-full px-4 sm:px-6 lg:px-8',
    width === 'wide' ? 'max-w-[1600px]' : width === 'narrow' ? 'max-w-3xl' : 'max-w-[1360px]',
  );
}

export function PageBody({
  children,
  className,
  width = 'default',
}: {
  children: ReactNode;
  className?: string;
  width?: 'default' | 'wide' | 'narrow';
}) {
  return <div className={cn(pageWidth(width), 'py-5 lg:py-6', className)}>{children}</div>;
}
