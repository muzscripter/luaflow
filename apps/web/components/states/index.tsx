import { AlertTriangle, Lock, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { LogoMark } from '@/components/brand';
import { CardSpotlight } from '@/components/ui/card-spotlight';
import { cn } from '@/lib/cn';

/** Standard page states. Every data view renders exactly one of these or its content. */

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

export function EmptyState({
  title,
  icon: Icon,
  children,
  action,
  className,
  brand = false,
}: {
  title: string;
  icon?: LucideIcon;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** When true (or when no Lucide icon is passed), show the shipLua moon mark. */
  brand?: boolean;
}) {
  // A spotlight card: a soft light and a field of dots follow the pointer, so an empty view
  // still feels alive. Content sits above the light (relative z-20), as in the source.
  const showBrand = brand || !Icon;
  return (
    <CardSpotlight
      radius={280}
      className={cn(
        'flex flex-col items-center overflow-hidden rounded-xl bg-bg-subtle px-6 py-12 text-center shadow-panel',
        className,
      )}
    >
      {showBrand ? (
        <div className="relative z-20 mb-4 flex size-10 items-center justify-center rounded-lg bg-surface-2 shadow-panel">
          <LogoMark className="size-5" />
        </div>
      ) : Icon ? (
        <div className="relative z-20 mb-4 flex size-10 items-center justify-center rounded-lg bg-surface-2 shadow-panel">
          <Icon className="size-4.5 text-accent" aria-hidden />
        </div>
      ) : null}
      <h2 className="relative z-20 text-sm font-medium text-fg">{title}</h2>
      {children ? (
        <div className="relative z-20 mt-1.5 max-w-sm text-sm leading-6 text-fg-3">{children}</div>
      ) : null}
      {action ? <div className="relative z-20 mt-5">{action}</div> : null}
    </CardSpotlight>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  children,
  requestId,
  action,
}: {
  title?: string;
  children?: ReactNode;
  requestId?: string | undefined;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex gap-3 rounded-lg border border-danger/30 bg-danger/[0.06] p-5"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0">
        <h2 className="text-sm font-medium text-fg">{title}</h2>
        {children ? <div className="mt-1 text-sm text-fg-2">{children}</div> : null}
        {requestId ? (
          <p className="mt-2 font-mono text-2xs text-fg-3">Reference {requestId}</p>
        ) : null}
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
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

/** Shown wherever data comes from a mock adapter or sample, never live Roblox data. */
export function DemoDataBadge({ label = 'Sample data' }: { label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm bg-accent/[0.08] px-1.5 py-0.5 text-2xs font-medium whitespace-nowrap text-fg-2 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_25%,transparent)]">
      <span className="size-1 rounded-full bg-accent" aria-hidden />
      {label}
    </span>
  );
}
