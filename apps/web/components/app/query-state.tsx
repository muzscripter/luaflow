'use client';

import { UpgradeButton } from './account-allowance';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { EmptyState, ErrorState, PermissionDeniedState } from '@/components/states';
import { Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api-errors';
import { cn } from '@/lib/cn';
import { isApiError } from '@/lib/queries';

/** One place for loading, not-found, permission and error states of a query-backed view. */
export function QueryState<T>({
  query,
  children,
  notFound = 'Not found.',
  permission = 'view this',
  loading,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
  notFound?: string;
  permission?: string;
  loading?: ReactNode;
}) {
  if (query.isPending) {
    return loading ?? <PageSkeleton />;
  }
  if (query.isError) {
    const error = query.error;
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {isApiError(error, 404) ? (
          <EmptyState title="Not found">{notFound}</EmptyState>
        ) : isApiError(error, 403) ? (
          <PermissionDeniedState action={permission} />
        ) : (
          <ErrorState
            title="This page could not be loaded"
            requestId={isApiError(error) ? error.body.requestId : undefined}
            action={
              isApiError(error) && error.body.code === 'plan_limit_reached' ? (
                <UpgradeButton />
              ) : (
                <Button size="sm" onClick={() => void query.refetch()}>
                  Try again
                </Button>
              )
            }
          >
            {errorMessage(error)}
          </ErrorState>
        )}
      </div>
    );
  }
  return children(query.data);
}

export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="border-b border-line">
        <div className="mx-auto max-w-6xl space-y-3 px-4 pt-8 pb-5 sm:px-6 lg:px-8">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-3 w-80" />
        </div>
      </div>
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6 lg:px-8">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  );
}

/** KPI row + two-column cards — matches Studio Home / dense overview loading. */
export function HomeSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="mx-auto max-w-[1600px] space-y-6 px-4 py-8 sm:px-6 lg:px-8"
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-lg" />
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-lg" />
          <Skeleton className="h-56 w-full rounded-lg" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/** A grid of card-shaped placeholders (Market sections, LiveOps, etc.). */
export function CardGridSkeleton({ cards = 4, className }: { cards?: number; className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className={cn('grid gap-4 sm:grid-cols-2', className)}
    >
      {Array.from({ length: cards }, (_, i) => (
        <Skeleton key={i} className="h-36 w-full rounded-lg" />
      ))}
    </div>
  );
}

/** Rows for tables and feeds (Tasks, Logs, activity). */
export function ListSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div aria-busy="true" aria-label="Loading" className={cn('space-y-2', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-md" />
      ))}
    </div>
  );
}
