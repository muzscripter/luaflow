import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-sm bg-surface-3 px-1 font-mono text-2xs text-fg-2 hairline">
      {children}
    </kbd>
  );
}

export function Tag({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-sm bg-surface-3 px-1.5 text-2xs font-medium text-fg-2 hairline',
        className,
      )}
      {...props}
    />
  );
}

export function StatusDot({
  tone,
  pulse,
}: {
  tone: 'ok' | 'warn' | 'danger' | 'idle' | 'signal';
  pulse?: boolean;
}) {
  const color = {
    ok: 'bg-ok',
    warn: 'bg-warn',
    danger: 'bg-danger',
    idle: 'bg-fg-3',
    signal: 'bg-signal',
  }[tone];
  return (
    <span
      aria-hidden
      className={cn('inline-block size-1.5 rounded-full', color, pulse && 'animate-pulse-dot')}
    />
  );
}

/**
 * The main surface for grouped content. A header row with a hairline under it reads as a
 * section of an instrument panel rather than a floating card.
 */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn('rounded-lg bg-surface hairline shadow-panel', className)}>
      {title || actions ? (
        <header className="flex min-h-11 items-center justify-between gap-4 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            {title ? <h2 className="truncate text-sm font-medium">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-xs text-fg-3">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn('p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-md bg-surface-3', className)} />;
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        'font-mono text-2xs font-medium tracking-[0.14em] text-fg-3 uppercase',
        className,
      )}
    >
      {children}
    </p>
  );
}
