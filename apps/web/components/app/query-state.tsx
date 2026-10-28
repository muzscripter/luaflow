'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { EmptyState, ErrorState, PermissionDeniedState } from '@/components/states';
import { Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api-errors';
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
              <Button size="sm" onClick={() => void query.refetch()}>
                Try again
              </Button>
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
