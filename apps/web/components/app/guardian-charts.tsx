'use client';

import type { GuardianTrendDto, SeverityDto } from '@luaflow/contracts';
import { useState } from 'react';
import { SEVERITIES, severityLabel } from '@/components/ui/severity';
import { axisTicks, formatValue } from '@/lib/chart';
import { cn } from '@/lib/cn';
import { formatNumber, plural } from '@/lib/format';
import { useWidth } from '@/lib/use-width';

const HEIGHT = 180;
const PAD = { top: 10, right: 8, bottom: 22, left: 36 };
/** Space between stacked segments, so each count reads on its own. */
const GAP = 2;

const SEVERITY_FILL: Record<SeverityDto, string> = {
  CRITICAL: 'var(--color-sev-critical)',
  HIGH: 'var(--color-sev-high)',
  MEDIUM: 'var(--color-sev-medium)',
  LOW: 'var(--color-sev-low)',
  INFO: 'var(--color-sev-info)',
};

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const dayAndTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

type Run = GuardianTrendDto['runs'][number];

/**
 * Findings per finished audit, one bar per audit stacked by severity, oldest on the left.
 * Severity is named in the legend, the tooltip and the table, never by colour alone.
 */
export function FindingsPerAudit({ runs }: { runs: Run[] }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const used = SEVERITIES.filter((s) => runs.some((run) => (run.bySeverity[s] ?? 0) > 0));
  const { top, ticks } = axisTicks(Math.max(...runs.map((run) => run.total), 0));
  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / Math.max(runs.length, 1);
  const barW = Math.max(Math.min(band - 6, 32), 3);
  const x = (i: number) => PAD.left + band * i + band / 2;
  const scale = (v: number) => (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(runs.length / Math.max(Math.floor(plotW / 56), 1)));
  const active = hover !== null ? runs[hover] : undefined;

  return (
    <figure className="rounded-md bg-surface-2 p-3 hairline">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-fg">Findings per review</span>
        <button
          type="button"
          className="text-2xs text-fg-3 underline-offset-2 hover:text-fg hover:underline"
          onClick={() => setTable((value) => !value)}
          aria-pressed={table}
        >
          {table ? 'Chart' : 'Table'}
        </button>
      </figcaption>
      <p className="mt-0.5 text-2xs text-fg-3">
        {plural(runs.length, 'finished code review')}, oldest first. Counts from each report.
      </p>
      {table ? (
        <table className="mt-2 w-full text-xs">
          <thead>
            <tr className="text-left text-fg-3">
              <th className="py-1 font-normal">Review</th>
              {used.map((s) => (
                <th key={s} className="py-1 text-right font-normal">
                  {severityLabel(s)}
                </th>
              ))}
              <th className="py-1 text-right font-normal">Total</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id} className="border-t border-line">
                <td className="py-1 text-fg-2">{shortDay(run.createdAt)}</td>
                {used.map((s) => (
                  <td key={s} className="py-1 text-right text-fg tabular-nums">
                    {formatNumber(run.bySeverity[s] ?? 0)}
                  </td>
                ))}
                <td className="py-1 text-right text-fg tabular-nums">{formatNumber(run.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <div ref={ref} className="relative mt-2" onMouseLeave={() => setHover(null)}>
            {width > 0 ? (
              <svg width={width} height={HEIGHT} role="img" aria-label="Findings per review chart">
                {ticks.map((t) => (
                  <g key={t}>
                    <line
                      x1={PAD.left}
                      x2={width - PAD.right}
                      y1={PAD.top + plotH - scale(t)}
                      y2={PAD.top + plotH - scale(t)}
                      stroke="var(--color-line-strong)"
                      strokeWidth={1}
                    />
                    <text
                      x={PAD.left - 6}
                      y={PAD.top + plotH - scale(t)}
                      dy="0.32em"
                      textAnchor="end"
                      className="fill-fg-3 text-[10px] tabular-nums"
                    >
                      {formatValue(t)}
                    </text>
                  </g>
                ))}
                {runs.map((run, i) =>
                  i % labelEvery === 0 ? (
                    <text
                      key={run.id}
                      x={x(i)}
                      y={HEIGHT - 6}
                      textAnchor="middle"
                      className="fill-fg-3 text-[10px]"
                    >
                      {shortDay(run.createdAt)}
                    </text>
                  ) : null,
                )}
                {runs.map((run, i) => {
                  let base = PAD.top + plotH;
                  const left = x(i) - barW / 2;
                  const dim = hover !== null && hover !== i;
                  return (
                    <g key={run.id} opacity={dim ? 0.45 : 1}>
                      {[...SEVERITIES].reverse().map((s) => {
                        const count = run.bySeverity[s] ?? 0;
                        if (count === 0) return null;
                        const h = Math.max(scale(count) - GAP, 1);
                        const topY = base - h;
                        base = topY - GAP;
                        return (
                          <rect
                            key={s}
                            x={left}
                            y={topY}
                            width={barW}
                            height={h}
                            rx={Math.min(2, h / 2)}
                            fill={SEVERITY_FILL[s]}
                          />
                        );
                      })}
                    </g>
                  );
                })}
                {runs.map((run, i) => (
                  <rect
                    key={run.id}
                    x={PAD.left + band * i}
                    y={PAD.top}
                    width={band}
                    height={plotH}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                  />
                ))}
              </svg>
            ) : (
              <div style={{ height: HEIGHT }} />
            )}
            {active && hover !== null ? (
              <div
                role="status"
                className="pointer-events-none absolute top-0 rounded bg-bg px-2 py-1 text-xs shadow hairline"
                style={{ left: Math.min(Math.max(x(hover) - 60, 0), Math.max(width - 140, 0)) }}
              >
                <p className="text-fg-3">
                  {dayAndTime(active.createdAt)}
                  {active.scriptCount !== null ? ` · ${plural(active.scriptCount, 'script')}` : ''}
                </p>
                <p className="font-medium text-fg tabular-nums">
                  {plural(active.total, 'finding')}
                </p>
                {used.map((s) =>
                  (active.bySeverity[s] ?? 0) > 0 ? (
                    <p key={s} className="text-fg-2 tabular-nums">
                      {severityLabel(s)} {formatNumber(active.bySeverity[s] ?? 0)}
                    </p>
                  ) : null,
                )}
              </div>
            ) : null}
          </div>
          <ul
            className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-2xs text-fg-3"
            aria-label="Legend"
          >
            {used.map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="size-2 rounded-[2px]"
                  style={{ background: SEVERITY_FILL[s] }}
                />
                {severityLabel(s)}
              </li>
            ))}
          </ul>
        </>
      )}
    </figure>
  );
}

/** Open findings by category as horizontal bars with the count beside each. */
export function CategoryBars({
  rows,
  title,
  note,
}: {
  rows: { category: string; count: number }[];
  title: string;
  note: string;
}) {
  const max = Math.max(...rows.map((row) => row.count), 1);
  return (
    <figure className="rounded-md bg-surface-2 p-3 hairline">
      <figcaption className="text-sm font-medium text-fg">{title}</figcaption>
      <p className="mt-0.5 text-2xs text-fg-3">{note}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-fg-3">Nothing open.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {rows.map((row) => (
            <li key={row.category} className="grid grid-cols-[6rem_1fr_2.5rem] items-center gap-2">
              <span className="truncate text-xs text-fg-2 capitalize">{row.category}</span>
              <span className="h-2 overflow-hidden rounded-[2px] bg-surface-3" aria-hidden>
                <span
                  className={cn('block h-full rounded-[2px] bg-accent')}
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </span>
              <span className="text-right text-xs text-fg tabular-nums">
                {formatNumber(row.count)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}
