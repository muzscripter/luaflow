import type { ReactNode } from 'react';

/** Standard page states. Every data view renders exactly one of these or its content. */

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 p-6 text-text-muted">
      <span
        className="size-4 animate-spin rounded-full border-2 border-border border-t-accent"
        aria-hidden
      />
      {label}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border p-8 text-center">
      <h2 className="font-medium">{title}</h2>
      {children ? <div className="mt-2 text-sm text-text-muted">{children}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  requestId,
}: {
  title?: string;
  requestId?: string;
}) {
  return (
    <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-6">
      <h2 className="font-medium text-danger">{title}</h2>
      {requestId ? (
        <p className="mt-2 font-mono text-xs text-text-muted">Reference: {requestId}</p>
      ) : null}
    </div>
  );
}

export function PermissionDeniedState({ action }: { action: string }) {
  return (
    <div role="alert" className="rounded-lg border border-warning/40 bg-warning/10 p-6">
      <h2 className="font-medium text-warning">You don’t have access</h2>
      <p className="mt-2 text-sm text-text-muted">
        Your role doesn’t allow you to {action}. Ask an owner or admin.
      </p>
    </div>
  );
}

/** Shown wherever data comes from a mock adapter or seed, never live Roblox data. */
export function DemoDataBadge() {
  return (
    <span className="inline-flex items-center rounded-full border border-warning/50 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
      Demo data
    </span>
  );
}
