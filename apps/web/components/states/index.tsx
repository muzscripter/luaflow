import { AlertTriangle, Inbox, Lock, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorReference } from './error-reference';
import { InlineEmpty } from '@/components/dash/empty';
import { cn } from '@/lib/cn';

export { DemoDataBadge } from './demo-data-badge';
export { InlineEmpty, Unavailable as UnavailableState } from '@/components/dash/empty';
export { Skeleton } from '@/components/ui/skeleton';
export { LoadingRegion } from './loading-region';

/**
 * The single public API for data-view states: LoadingState (full-page spinner only), Skeleton in a
 * LoadingRegion (areas with a known shape), EmptyState (`page` | `inline`), ErrorState and
 * UnavailableState (neutral). Every data view renders exactly one of these or its content.
 */

export function LoadingState({
  label = 'Loading…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('flex items-center gap-3 p-6 text-sm text-fg-3', className)}
    >
      <span
        className="size-3.5 animate-spin rounded-full border-2 border-line-strong border-t-fg"
        aria-hidden
      />
      {label}
    </div>
  );
}

/**
 * Nothing here yet. `page` (default) fills an empty view: no box, an icon, one sentence and one
 * secondary action. `inline` is the compact left-aligned line for inside a chart or list.
 */
export function EmptyState({
  title,
  icon: Icon = Inbox,
  children,
  action,
  className,
  variant = 'page',
}: {
  title: string;
  icon?: LucideIcon;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  variant?: 'page' | 'inline';
}) {
  if (variant === 'inline') {
    return (
      <InlineEmpty
        icon={Icon}
        title={title}
        detail={children}
        action={action}
        className={className}
      />
    );
  }
  return (
    <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      <Icon className="mb-3 size-5 text-fg-3" aria-hidden />
      <h2 className="text-sm font-medium text-fg">{title}</h2>
      {children ? (
        <div className="mt-1.5 max-w-sm text-sm leading-6 text-fg-3">{children}</div>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export const ERROR_DEFAULT_TITLE = 'Couldn’t load this. Try again';

/**
 * Something failed. Centered, neutral surface in every theme (only the icon is danger). With
 * `onRetry` it shows a Retry button; `action` replaces it.
 */
export function ErrorState({
  title = ERROR_DEFAULT_TITLE,
  children,
  requestId,
  action,
  onRetry,
}: {
  title?: string;
  children?: ReactNode;
  requestId?: string | undefined;
  action?: ReactNode;
  onRetry?: () => void;
}) {
  const actions =
    action ??
    (onRetry ? (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        Retry
      </Button>
    ) : null);
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center"
    >
      <AlertTriangle className="mb-3 size-5 text-danger" aria-hidden />
      <h2 className="text-sm font-medium text-fg">{title}</h2>
      {children ? <div className="mt-1.5 text-sm leading-6 text-fg-2">{children}</div> : null}
      {requestId ? <ErrorReference requestId={requestId} /> : null}
      {actions ? <div className="mt-5">{actions}</div> : null}
    </div>
  );
}

export function PermissionDeniedState({ action }: { action: string }) {
  return (
    <div role="alert" className="flex gap-3 rounded-lg bg-surface p-5 hairline">
      <Lock className="mt-0.5 size-4 shrink-0 text-fg-3" aria-hidden />
      <div>
        <h2 className="text-sm font-medium">You don’t have access</h2>
        <p className="mt-1 text-sm text-fg-2">
          Your role doesn’t allow you to {action}. Ask an owner or admin.
        </p>
      </div>
    </div>
  );
}
