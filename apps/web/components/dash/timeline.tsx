'use client';

import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { DataState, type DataStateProps } from './state';

export type TimelineTone = 'ok' | 'warn' | 'danger' | 'idle' | 'accent';

const DOT: Record<TimelineTone, string> = {
  ok: 'bg-ok',
  warn: 'bg-status-warn',
  danger: 'bg-danger',
  idle: 'bg-fg-4',
  accent: 'bg-accent',
};

export interface TimelineItem {
  id: string;
  /** ISO timestamp. */
  date: string;
  title: ReactNode;
  detail?: ReactNode;
  tone?: TimelineTone;
  href?: string;
}

function When({ date, className }: { date: string; className?: string }) {
  return (
    <time dateTime={date} title={formatDateTime(date)} className={cn('tabular-nums', className)}>
      {timeAgo(date)}
    </time>
  );
}

/** Dated events down a thin rail, each with a tone dot. Newest first is the caller's order. */
export function Timeline({
  items,
  className,
  ...stateProps
}: DataStateProps & { items: readonly TimelineItem[]; className?: string }) {
  return (
    <DataState height={96} {...stateProps}>
      <ol className={cn('relative text-[13px]', className)}>
        {items.map((item, i) => (
          <li key={item.id} className="relative flex gap-3 pb-3 last:pb-0">
            {i < items.length - 1 ? (
              <span aria-hidden className="absolute top-3 bottom-0 left-[3px] w-px bg-line" />
            ) : null}
            <span
              aria-hidden
              className={cn(
                'relative mt-1.5 size-[7px] shrink-0 rounded-full ring-2 ring-surface',
                DOT[item.tone ?? 'idle'],
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                {item.href ? (
                  <Link href={item.href} className="truncate text-fg hover:underline">
                    {item.title}
                  </Link>
                ) : (
                  <span className="truncate text-fg">{item.title}</span>
                )}
                <When date={item.date} className="shrink-0 text-2xs text-fg-3" />
              </div>
              {item.detail ? <div className="mt-0.5 text-xs text-fg-3">{item.detail}</div> : null}
            </div>
          </li>
        ))}
      </ol>
    </DataState>
  );
}

export interface ActivityItem {
  id: string;
  /** Who did it: a member name, "shipLua", "Roblox". */
  actor: ReactNode;
  /** What they did, lower case: "ran an audit on". */
  action: ReactNode;
  target?: ReactNode;
  href?: string;
  date: string;
  icon?: LucideIcon;
}

/** A dense list of "actor action target · time" lines, for recent activity panels. */
export function ActivityFeed({
  items,
  className,
  ...stateProps
}: DataStateProps & { items: readonly ActivityItem[]; className?: string }) {
  return (
    <DataState height={96} {...stateProps}>
      <ul className={cn('divide-y divide-line text-[13px]', className)}>
        {items.map((item) => {
          const Icon = item.icon;
          const target = item.target ? (
            item.href ? (
              <Link href={item.href} className="text-fg hover:underline">
                {item.target}
              </Link>
            ) : (
              <span className="text-fg">{item.target}</span>
            )
          ) : null;
          return (
            <li key={item.id} className="flex items-center gap-2.5 py-2">
              {Icon ? <Icon aria-hidden className="size-3.5 shrink-0 text-fg-4" /> : null}
              <p className="min-w-0 flex-1 truncate text-fg-3">
                <span className="text-fg-2">{item.actor}</span> {item.action} {target}
              </p>
              <When date={item.date} className="shrink-0 text-2xs text-fg-4" />
            </li>
          );
        })}
      </ul>
    </DataState>
  );
}
