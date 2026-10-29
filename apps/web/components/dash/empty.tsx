import { CircleSlash, Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * A compact, left-aligned empty line for use inside a chart or list area: icon, one-line title,
 * one-line detail, optional action. This is the `inline` variant of `EmptyState`
 * (`@/components/states`), the public entry point.
 */
export function InlineEmpty({
  icon: Icon = Inbox,
  title,
  detail,
  action,
  tone = 'neutral',
  className,
}: {
  icon?: LucideIcon;
  title: string;
  detail?: ReactNode;
  action?: ReactNode;
  tone?: 'neutral' | 'danger';
  className?: string;
}) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cn(
        'flex w-full min-w-0 flex-wrap items-start gap-x-2.5 gap-y-2 py-2 text-[13px]',
        className,
      )}
    >
      <Icon
        aria-hidden
        className={cn('mt-0.5 size-3.5 shrink-0', tone === 'danger' ? 'text-danger' : 'text-fg-3')}
      />
      <div className="min-w-[12rem] flex-1">
        <p className="font-medium text-fg-2">{title}</p>
        {detail ? <div className="mt-0.5 text-xs text-fg-3">{detail}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/**
 * The source cannot answer this (not connected, no scope, metric not offered). Says why. Neutral
 * on purpose: not having a connection is not a warning.
 */
export function Unavailable({
  reason,
  title = 'Not available',
  action,
  className,
}: {
  reason?: ReactNode;
  title?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <InlineEmpty
      icon={CircleSlash}
      title={title}
      detail={reason}
      action={action}
      className={className}
    />
  );
}
