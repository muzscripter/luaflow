'use client';

import type { ContributionDayDto, ContributionKind, ContributionsDto } from '@luaflow/contracts';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

const KIND_LABEL: Record<ContributionKind, string> = {
  task_created: 'Tasks created',
  task_completed: 'Tasks completed',
  comment: 'Comments',
  release_created: 'Updates planned',
  release_shipped: 'Updates shipped',
  event_planned: 'LiveOps events',
  doc_written: 'Docs written',
  agent_message: 'Messages to the agent',
};

/** Five steps from empty to the brand blue, scaled to this person's own busiest days. */
const LEVELS = ['bg-surface-3', 'bg-brand/25', 'bg-brand/45', 'bg-brand/70', 'bg-brand'] as const;

function level(count: number, max: number): number {
  if (count <= 0) return 0;
  if (max <= 4) return Math.min(4, count);
  return Math.min(4, Math.ceil((count / max) * 4));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const longDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/** Columns of weeks (Sunday first), padded at the start so the first column lines up. */
function weeks(days: ContributionDayDto[]): (ContributionDayDto | null)[][] {
  const first = days[0];
  if (!first) return [];
  const pad = new Date(`${first.day}T00:00:00Z`).getUTCDay();
  const cells: (ContributionDayDto | null)[] = [...Array<null>(pad).fill(null), ...days];
  const columns: (ContributionDayDto | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) columns.push(cells.slice(i, i + 7));
  return columns;
}

/** GitHub-style year of activity, scrollable sideways on small screens. */
export function ContributionHeatmap({ data }: { data: ContributionsDto }) {
  const max = Math.max(0, ...data.days.map((day) => day.count));
  const columns = weeks(data.days);
  const scroller = useRef<HTMLDivElement>(null);
  // On narrow screens, open on the most recent weeks rather than last year's.
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, [data]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
        <p className="font-display text-2xl font-semibold tabular-nums">
          {formatNumber(data.total)}
          <span className="ml-1.5 text-sm font-normal text-fg-3">
            contributions in the last year
          </span>
        </p>
        <p className="text-sm text-fg-2 tabular-nums">
          Current streak {data.currentStreak} {data.currentStreak === 1 ? 'day' : 'days'} · longest{' '}
          {data.longestStreak}
        </p>
      </div>
      <div ref={scroller} className="scrollbar-thin overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1">
          <div className="flex gap-[3px] pl-7 text-2xs text-fg-3" aria-hidden>
            {columns.map((column, index) => {
              const firstOfMonth = column.find((cell) => cell?.day.endsWith('-01'));
              const month = firstOfMonth ? MONTHS[Number(firstOfMonth.day.slice(5, 7)) - 1] : '';
              return (
                <span key={index} className="w-[11px] overflow-visible whitespace-nowrap">
                  {month}
                </span>
              );
            })}
          </div>
          <div className="flex gap-[3px]">
            <div
              className="flex w-6 flex-col gap-[3px] text-2xs leading-[11px] text-fg-3"
              aria-hidden
            >
              {['', 'Mon', '', 'Wed', '', 'Fri', ''].map((label, index) => (
                <span key={index} className="h-[11px]">
                  {label}
                </span>
              ))}
            </div>
            <div
              role="img"
              aria-label={`${data.total} things done in this studio between ${data.from} and ${data.to}`}
              className="flex gap-[3px]"
            >
              {columns.map((column, index) => (
                <div key={index} className="flex flex-col gap-[3px]">
                  {column.map((cell, row) =>
                    cell ? (
                      <span
                        key={cell.day}
                        title={`${cell.count === 0 ? 'No' : cell.count} thing${cell.count === 1 ? '' : 's'} done on ${longDate(cell.day)}`}
                        className={cn('size-[11px] rounded-[3px]', LEVELS[level(cell.count, max)])}
                      />
                    ) : (
                      <span key={`pad-${row}`} className="size-[11px]" />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-2xs text-fg-3">
        <span>
          {data.busiestDay
            ? `Busiest day: ${longDate(data.busiestDay.day)} with ${data.busiestDay.count}.`
            : 'No activity in this studio yet.'}
        </span>
        <span className="flex items-center gap-1" aria-hidden>
          Less
          {LEVELS.map((tone) => (
            <span key={tone} className={cn('size-[11px] rounded-[3px]', tone)} />
          ))}
          More
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
        {(Object.keys(KIND_LABEL) as ContributionKind[]).map((kind) => (
          <div key={kind}>
            <dt className="text-xs text-fg-3">{KIND_LABEL[kind]}</dt>
            <dd className="mt-0.5 text-sm tabular-nums">{formatNumber(data.byKind[kind])}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
