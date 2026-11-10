'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { AccessState } from '@/components/app/access-state';
import { useSetupGate } from '@/components/app/setup-gate';
import { EmptyState, ErrorState } from '@/components/states';
import { LoadingRegion } from '@/components/states/loading-region';
import { Skeleton } from '@/components/ui/skeleton';
import { friendlyError } from '@/lib/api-errors';
import { FixItActions } from '@/components/states/fix-it';
import { cn } from '@/lib/cn';
import { isModuleDisabledError } from '@/lib/module-disabled';
import { isApiError } from '@/lib/queries';
import { isSetupGateError } from '@/lib/setup-gate';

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
  const gate = useSetupGate();
  // Held back by the two-step gate (see GatedQueryClient): explain instead of loading forever.
  if (gate.blocked && query.isPending && query.fetchStatus === 'idle') {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <AccessState reason="mfa_required" />
      </div>
    );
  }
  if (query.isPending) {
    return loading ?? <PageSkeleton />;
  }
  if (query.isError) {
    const error = query.error;
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {isApiError(error, 404) ? (
          <EmptyState title="Not found">{notFound}</EmptyState>
        ) : isSetupGateError(error) ? (
          <AccessState reason="mfa_required" />
        ) : isModuleDisabledError(error) ? (
          // The module list reloads and the ModuleGate takes over the page (module-disabled.ts).
          <EmptyState title="This module is turned off for this studio">
            Nothing was deleted. An owner or admin can turn it back on in Modules.
          </EmptyState>
        ) : isApiError(error, 403) ? (
          <AccessState reason="role" action={permission} />
        ) : (
          <FriendlyErrorState error={error} onRetry={() => void query.refetch()} />
        )}
      </div>
    );
  }
  return children(query.data);
}

export function PageSkeleton() {
  return (
    <LoadingRegion>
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
    </LoadingRegion>
  );
}

/** KPI row + two-column cards — matches Studio Home / dense overview loading. */
export function HomeSkeleton() {
  return (
    <LoadingRegion className="mx-auto max-w-[1600px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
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
    </LoadingRegion>
  );
}

/** A grid of card-shaped placeholders (Market sections, LiveOps, etc.). */
export function CardGridSkeleton({ cards = 4, className }: { cards?: number; className?: string }) {
  return (
    <LoadingRegion className={cn('grid gap-4 sm:grid-cols-2', className)}>
      {Array.from({ length: cards }, (_, i) => (
        <Skeleton key={i} className="h-36 w-full rounded-lg" />
      ))}
    </LoadingRegion>
  );
}

/** Rows for tables and feeds (Tasks, Logs, activity). */
export function ListSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <LoadingRegion className={cn('space-y-2', className)}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-md" />
      ))}
    </LoadingRegion>
  );
}

/**
 * An error in plain words: what happened (title), why (the API's safe message), and a "Fix it"
 * button when shipLua knows the fix, plus "Try again".
 */
export function FriendlyErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const friendly = friendlyError(error);
  return (
    <ErrorState
      title={friendly.title === 'That didn’t work' ? 'This could not be loaded' : friendly.title}
      requestId={friendly.requestId}
      action={<FixItActions error={friendly} onRetry={onRetry} />}
    >
      {friendly.description}
    </ErrorState>
  );
}
