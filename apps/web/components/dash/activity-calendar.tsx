'use client';

import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { calendarWeeks } from './calendar';
import { defaultFormat, formatShortDate, type ValueFormat } from './charts/theme';
import { heatColor, heatLevel } from './heat';
import { DataState, type DataStateProps } from './state';

const LEVELS = 5;
const WEEKDAYS_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * A GitHub-style day grid: weeks across, weekdays down, shade by value. Rendered as a table
 * (weekday rows, week columns) so each day is announced with its value.
 */
export function ActivityCalendar({
  days,
  format = defaultFormat,
  unit = 'events',
  weekStart = 1,
  caption = 'Daily activity',
  className,
  ...stateProps
}: DataStateProps & {
  days: readonly { date: string; value: number }[];
  format?: ValueFormat;
  /** Noun for cell labels, e.g. "sessions". */
  unit?: string;
  weekStart?: 0 | 1;
  caption?: string;
  className?: string;
}) {
  const weeks = useMemo(() => calendarWeeks(days, weekStart), [days, weekStart]);
  const max = Math.max(0, ...days.map((d) => d.value));
  const weekdays = weekStart === 1 ? WEEKDAYS_MON : WEEKDAYS_SUN;
  return (
    <DataState height={96} {...stateProps}>
      <div className={cn('scrollbar-thin overflow-x-auto', className)}>
        <table className="border-separate border-spacing-[3px] text-2xs">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <td />
              {weeks.map((w, i) => (
                <th key={i} scope="col" className="h-4 p-0 text-left font-normal text-fg-3">
                  <span className="absolute">{w.month ?? ''}</span>
                  <span className="sr-only">Week {i + 1}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weekdays.map((name, row) => (
              <tr key={name}>
                <th
                  scope="row"
                  className={cn(
                    'pr-1 text-left font-normal text-fg-4',
                    row % 2 === 0 && 'opacity-0',
                  )}
                >
                  {name}
                </th>
                {weeks.map((w, col) => {
                  const day = w.days[row] ?? null;
                  if (!day) {
                    return <td key={col} className="size-2.5 p-0" />;
                  }
                  const text =
                    day.value === null
                      ? `${formatShortDate(day.date)}: no data`
                      : `${formatShortDate(day.date)}: ${format(day.value)} ${unit}`;
                  return (
                    <td
                      key={col}
                      title={text}
                      className={cn(
                        'size-2.5 rounded-[2px] p-0',
                        day.value === null && 'shadow-[inset_0_0_0_1px_var(--color-line)]',
                      )}
                      style={{
                        background:
                          day.value === null
                            ? 'transparent'
                            : heatColor(heatLevel(day.value, max, LEVELS) / (LEVELS - 1)),
                      }}
                    >
                      <span className="sr-only">{text}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div aria-hidden className="mt-1.5 flex items-center gap-1 text-2xs text-fg-4">
        Less
        {Array.from({ length: LEVELS }, (_, i) => (
          <span
            key={i}
            className="size-2.5 rounded-[2px]"
            style={{ background: heatColor(i / (LEVELS - 1)) }}
          />
        ))}
        More
      </div>
    </DataState>
  );
}
