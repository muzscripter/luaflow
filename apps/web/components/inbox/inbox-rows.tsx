'use client';

import type { ApprovalItemDto } from '@luaflow/contracts';
import { ArrowUpCircle, Check, Sparkles, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';

/* List rows for the inbox that are not messages: proposals, and the update notice. */

export function ListSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: number | undefined;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-bg px-5 py-1.5 text-2xs font-medium tracking-wide text-fg-3 uppercase">
        {title}
        {count ? <span className="tabular-nums">{count}</span> : null}
      </h2>
      {children}
    </section>
  );
}

const KIND_LABEL: Record<ApprovalItemDto['draft']['kind'], string> = {
  TASK: 'New task',
  TASK_UPDATE: 'Task change',
  RELEASE_PLAN: 'Update plan',
  EVENT_PLAN: 'LiveOps event',
  WORK_PLAN: 'Work plan',
};

export function ProposalRow({
  item,
  active,
  onOpen,
}: {
  item: ApprovalItemDto;
  active: boolean;
  onOpen: () => void;
}) {
  const { draft } = item;
  const pending = draft.status === 'PENDING';
  const Icon = pending ? Sparkles : draft.status === 'ACCEPTED' ? Check : X;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        aria-expanded={active}
        ref={(node) => {
          if (active) node?.scrollIntoView({ block: 'nearest' });
        }}
        className={cn(
          'relative flex w-full gap-2.5 py-2.5 pr-3 pl-5 text-left transition-colors hover:bg-surface-2',
          active && 'bg-surface-2',
        )}
      >
        {pending ? (
          <span
            aria-hidden
            className="absolute top-[18px] left-2 size-1.5 rounded-full bg-accent"
          />
        ) : null}
        <span
          className={cn(
            'mt-px flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-3 hairline',
            draft.status === 'ACCEPTED' && 'text-ok',
            draft.status === 'DISMISSED' && 'text-fg-3',
          )}
        >
          <Icon className="size-3.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-[13px]',
                pending ? 'font-medium text-fg' : 'text-fg-2',
              )}
            >
              {draft.title}
            </span>
            <time dateTime={draft.createdAt} className="shrink-0 text-2xs text-fg-3">
              {timeAgo(draft.createdAt)}
            </time>
          </span>
          <span className="mt-0.5 block truncate text-xs text-fg-3">
            {KIND_LABEL[draft.kind]} · {draft.source}
            {pending ? '' : draft.status === 'ACCEPTED' ? ' · Approved' : ' · Rejected'}
          </span>
          {pending ? <span className="sr-only">Waiting for approval</span> : null}
        </span>
      </button>
    </li>
  );
}

/** "Update available", carried over from the old notification menu. */
export function UpdateRow({
  latest,
  behind,
  href,
}: {
  latest: string;
  behind: number;
  href: string;
}) {
  return (
    <li>
      <a
        href={href}
        download
        className="flex w-full gap-2.5 py-2.5 pr-3 pl-5 text-left transition-colors hover:bg-surface-2"
      >
        <span className="mt-px flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-3 hairline">
          <ArrowUpCircle className="size-3.5 text-accent" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-fg">Update available</span>
          <span className="mt-0.5 block text-xs text-fg-3">
            SDK {latest} is out ({behind} {behind === 1 ? 'game' : 'games'} behind). Run shiplua
            update, and get the latest Studio plugin here.
          </span>
        </span>
      </a>
    </li>
  );
}
