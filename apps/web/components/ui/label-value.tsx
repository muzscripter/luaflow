import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** A `<dl>` of label/value rows: stacked on phones, a 160px label column from `sm` up. */
export function LabelValueList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <dl className={cn('space-y-3 text-sm', className)}>{children}</dl>;
}

/** One label/value row. Label in `fg-3`, value in `fg`; a short status goes in `note`. */
export function LabelValue({
  label,
  children,
  note,
}: {
  label: ReactNode;
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[160px_1fr] sm:items-baseline sm:gap-x-4">
      <dt className="text-fg-3">{label}</dt>
      <dd className="min-w-0 break-words text-fg">
        {children}
        {note ? <span className="ml-2 text-xs text-fg-3">{note}</span> : null}
      </dd>
    </div>
  );
}
