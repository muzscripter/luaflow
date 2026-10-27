import { bucketLabel, heatAlpha } from '@/lib/analytics-format';
import { formatNumber } from '@/lib/format';

/**
 * Cohort grid: one row per first-play day, one column per day after it. Cells are shaded with the
 * accent on one hue, stronger for higher values, and always carry their number, so colour is
 * never the only signal. Days that have not happened yet are marked, not shown as zero.
 */
export function CohortTable({
  days,
  cohorts,
  average,
  format,
  caption,
}: {
  days: number[];
  cohorts: { cohortDay: string; size: number; values: (number | null)[] }[];
  average: (number | null)[];
  format: (value: number) => string;
  caption: string;
}) {
  const max = Math.max(
    0,
    ...cohorts.flatMap((c) => c.values.filter((v): v is number => v !== null)),
  );
  return (
    <div className="relative overflow-x-auto rounded-lg bg-surface hairline">
      <table className="w-full min-w-[560px] border-separate border-spacing-0.5 p-1 text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-fg-3">
            <th scope="col" className="sticky left-0 bg-surface px-2 py-1.5 text-left font-normal">
              Cohort (UTC)
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-normal">
              Players
            </th>
            {days.map((d) => (
              <th key={d} scope="col" className="px-2 py-1.5 text-right font-normal">
                Day {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((cohort) => (
            <tr key={cohort.cohortDay}>
              <th
                scope="row"
                className="sticky left-0 bg-surface px-2 py-1.5 text-left font-normal whitespace-nowrap text-fg-2"
              >
                {bucketLabel(cohort.cohortDay, 'day')}
              </th>
              <td className="px-2 py-1.5 text-right text-fg-2 tabular-nums">
                {formatNumber(cohort.size)}
              </td>
              {days.map((d, i) => {
                const value = cohort.values[i] ?? null;
                return value === null ? (
                  <td
                    key={d}
                    className="rounded-sm px-2 py-1.5 text-right text-fg-4"
                    title="This day has not happened yet for this cohort"
                  >
                    <span aria-hidden>·</span>
                    <span className="sr-only">Not yet</span>
                  </td>
                ) : (
                  <td
                    key={d}
                    className="rounded-sm px-2 py-1.5 text-right text-fg tabular-nums"
                    style={{
                      backgroundColor: `color-mix(in srgb, var(--color-accent) ${Math.round(heatAlpha(value, max) * 100)}%, transparent)`,
                    }}
                  >
                    {format(value)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="text-fg">
            <th scope="row" className="sticky left-0 bg-surface px-2 py-1.5 text-left font-medium">
              Average
            </th>
            <td className="px-2 py-1.5 text-right text-fg-2 tabular-nums">
              {formatNumber(cohorts.reduce((sum, c) => sum + c.size, 0))}
            </td>
            {days.map((d, i) => {
              const value = average[i] ?? null;
              return (
                <td key={d} className="px-2 py-1.5 text-right font-medium tabular-nums">
                  {value === null ? '—' : format(value)}
                </td>
              );
            })}
          </tr>
        </tfoot>
      </table>
      <p className="flex items-center gap-2 border-t border-line px-3 py-2 text-2xs text-fg-3">
        <span>Lower</span>
        <span
          aria-hidden
          className="h-2 w-24 rounded-sm"
          style={{
            background:
              'linear-gradient(to right, color-mix(in srgb, var(--color-accent) 8%, transparent), color-mix(in srgb, var(--color-accent) 70%, transparent))',
          }}
        />
        <span>Higher</span>
        <span className="ml-3">· not reached yet</span>
      </p>
    </div>
  );
}
