import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { defaultFormat, type ValueFormat } from './charts/theme';
import { heatColor, heatTextClass, intensity } from './heat';
import { DataState, type DataStateProps } from './state';

export interface HeatmapColumn {
  id: string;
  label: string;
}

export interface HeatmapRow {
  id: string;
  label: ReactNode;
  /** One value per column; null is a cell with no data (drawn empty, read as "no data"). */
  values: readonly (number | null)[];
  /** An extra cell after the label, e.g. cohort size. */
  aside?: ReactNode;
}

export interface HeatmapProps extends DataStateProps {
  columns: readonly HeatmapColumn[];
  rows: readonly HeatmapRow[];
  format?: ValueFormat;
  min?: number;
  max?: number;
  showValues?: boolean;
  /** Header for the row-label column. */
  rowHeader?: string;
  /** Header for the aside column, when rows have one. */
  asideHeader?: string;
  caption?: string;
  className?: string;
}

/** Rows × columns of values as an accessible table; cell colour scales from the accent. */
export function Heatmap({
  columns,
  rows,
  format = defaultFormat,
  min,
  max,
  showValues = true,
  rowHeader = '',
  asideHeader,
  caption,
  className,
  ...stateProps
}: HeatmapProps) {
  const all = rows.flatMap((r) => r.values.filter((v): v is number => v !== null));
  const lo = min ?? Math.min(0, ...all);
  const hi = max ?? Math.max(...all, lo);
  const hasAside = rows.some((r) => r.aside !== undefined);
  return (
    <DataState height={120} {...stateProps}>
      <div className={cn('scrollbar-thin overflow-x-auto', className)}>
        <table className="w-full border-separate border-spacing-0.5 text-2xs">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr className="text-fg-3">
              <th scope="col" className="pr-2 text-left font-normal">
                {rowHeader}
              </th>
              {hasAside ? (
                <th scope="col" className="pr-2 text-right font-normal">
                  {asideHeader}
                </th>
              ) : null}
              {columns.map((c) => (
                <th key={c.id} scope="col" className="min-w-9 px-0.5 text-center font-normal">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row" className="pr-2 text-left font-normal whitespace-nowrap text-fg-2">
                  {row.label}
                </th>
                {hasAside ? (
                  <td className="pr-2 text-right text-fg-3 tabular-nums">{row.aside}</td>
                ) : null}
                {columns.map((c, i) => {
                  const value = row.values[i] ?? null;
                  const level = value === null ? 0 : intensity(value, lo, hi);
                  return (
                    <td
                      key={c.id}
                      className={cn(
                        'h-6 rounded-xs text-center tabular-nums',
                        value === null ? 'text-fg-4' : heatTextClass(level),
                      )}
                      style={{ background: value === null ? 'transparent' : heatColor(level) }}
                    >
                      {value === null ? (
                        <span className="sr-only">No data</span>
                      ) : showValues ? (
                        format(value)
                      ) : (
                        <span className="sr-only">{format(value)}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DataState>
  );
}

export interface Cohort {
  id: string;
  /** e.g. "Oct 3". */
  label: string;
  /** Players in the cohort. */
  size: number;
  /** Retained share per period as fractions (0.42 = 42%); null for periods not reached yet. */
  values: readonly (number | null)[];
}

const percent = (v: number) => `${Math.round(v * 100)}%`;

/** A retention grid: cohorts down, periods across, shares as shaded cells. */
export function CohortGrid({
  cohorts,
  periods,
  sizeFormat = defaultFormat,
  caption = 'Retention by cohort',
  className,
  ...stateProps
}: DataStateProps & {
  cohorts: readonly Cohort[];
  /** Period labels, e.g. ["Day 1", "Day 7", "Day 14"]. */
  periods: readonly string[];
  sizeFormat?: ValueFormat;
  caption?: string;
  className?: string;
}) {
  return (
    <Heatmap
      {...stateProps}
      caption={caption}
      className={className}
      rowHeader="Cohort"
      asideHeader="Players"
      columns={periods.map((p) => ({ id: p, label: p }))}
      rows={cohorts.map((c) => ({
        id: c.id,
        label: c.label,
        aside: sizeFormat(c.size),
        values: c.values,
      }))}
      format={percent}
      min={0}
      max={1}
    />
  );
}
