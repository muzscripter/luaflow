'use client';

import type { MetricUnit } from '@luaflow/contracts';
import { useState, type KeyboardEvent } from 'react';
import { formatAxisValue, formatMetricValue, stackedMax, type ChartData } from '@/lib/analytics';
import { axisTicks } from '@/lib/chart';
import { useWidth } from '@/lib/use-width';

export type ChartKind = 'line' | 'area' | 'bar' | 'stacked';

const PAD = { top: 10, right: 8, bottom: 22, left: 48 };
/** Surface gap between stacked segments and between grouped bars. */
const GAP = 2;

/** A bar with 4px rounded top corners anchored to the baseline. */
function barPath(left: number, base: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${left},${base} V${base - h + r} Q${left},${base - h} ${left + r},${base - h} H${left + w - r} Q${left + w},${base - h} ${left + w},${base - h + r} V${base} Z`;
}

/** Line path that breaks at missing values instead of drawing through them. */
function linePath(values: (number | null)[], x: (i: number) => number, y: (v: number) => number) {
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${x(i)},${y(v)} `;
    pen = true;
  });
  return d.trim();
}

/**
 * Time series on one axis: line, area, grouped bars or stacked bars. Recessive grid, one hover
 * tooltip per bucket (also reachable with the arrow keys), a legend for two or more series, and
 * projected days shaded so they never read as final.
 */
export function TimeChart({
  data,
  unit,
  kind = 'line',
  height = 200,
  label,
}: {
  data: ChartData;
  unit: MetricUnit;
  kind?: ChartKind;
  height?: number;
  label: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const { labels, series, tentative } = data;
  const main = series.filter((s) => !s.compare);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const max = kind === 'stacked' ? stackedMax(series) : Math.max(0, ...all);
  const { top, ticks } = axisTicks(max);
  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = height - PAD.top - PAD.bottom;
  const n = Math.max(labels.length, 1);
  const band = plotW / n;
  const x = (i: number) => PAD.left + band * i + band / 2;
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const base = PAD.top + plotH;
  const labelEvery = Math.max(1, Math.ceil(labels.length / Math.max(Math.floor(plotW / 52), 1)));

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      setHover((h) =>
        Math.min(Math.max((h ?? (step > 0 ? -1 : labels.length)) + step, 0), labels.length - 1),
      );
    } else if (event.key === 'Escape') {
      setHover(null);
    }
  }

  const bars = kind === 'bar' ? series : [];
  const groupW = Math.max(Math.min(band - 4, 40), 2);
  const barW = bars.length ? Math.max((groupW - GAP * (bars.length - 1)) / bars.length, 1) : 0;

  return (
    <div>
      <div
        ref={ref}
        className="relative rounded-sm focus-visible:outline-2"
        tabIndex={0}
        role="group"
        aria-label={`${label}. Use the arrow keys to read each point, or open the table.`}
        onKeyDown={onKey}
        onMouseLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
      >
        {width > 0 ? (
          <svg width={width} height={height} role="img" aria-label={`${label} chart`}>
            {tentative.map((t, i) =>
              t ? (
                <rect
                  key={`t${i}`}
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={plotH}
                  fill="var(--color-fg-3)"
                  opacity={0.08}
                />
              ) : null,
            )}
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke="var(--color-line-strong)"
                  strokeWidth={1}
                />
                <text
                  x={PAD.left - 6}
                  y={y(t)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-fg-3 text-[10px] tabular-nums"
                >
                  {formatAxisValue(unit, t)}
                </text>
              </g>
            ))}
            {labels.map((l, i) =>
              i % labelEvery === 0 ? (
                <text
                  key={`${l}${i}`}
                  x={x(i)}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-fg-3 text-[10px]"
                >
                  {l}
                </text>
              ) : null,
            )}
            {kind === 'stacked'
              ? labels.map((_, i) => {
                  let acc = 0;
                  const w = Math.max(Math.min(band - 4, 32), 2);
                  const visible = main.filter((s) => (s.values[i] ?? 0) > 0);
                  return (
                    <g key={`s${i}`} opacity={hover === null || hover === i ? 1 : 0.5}>
                      {visible.map((s, j) => {
                        const v = s.values[i] ?? 0;
                        const y0 = y(acc);
                        acc += v;
                        const h = Math.max(y0 - y(acc) - (j > 0 ? GAP : 0), 1);
                        const bottom = y0 - (j > 0 ? GAP : 0);
                        return j === visible.length - 1 ? (
                          <path
                            key={s.key}
                            d={barPath(x(i) - w / 2, bottom, w, h)}
                            fill={s.color}
                          />
                        ) : (
                          <rect
                            key={s.key}
                            x={x(i) - w / 2}
                            y={bottom - h}
                            width={w}
                            height={h}
                            fill={s.color}
                          />
                        );
                      })}
                    </g>
                  );
                })
              : null}
            {kind === 'bar'
              ? labels.map((_, i) => (
                  <g key={`b${i}`} opacity={hover === null || hover === i ? 1 : 0.5}>
                    {bars.map((s, j) => {
                      const v = s.values[i];
                      if (v === null || v === undefined) return null;
                      const left = x(i) - groupW / 2 + j * (barW + GAP);
                      return (
                        <path
                          key={s.key}
                          d={barPath(left, base, barW, Math.max(base - y(v), v > 0 ? 1 : 0))}
                          fill={s.color}
                          opacity={s.compare ? 0.35 : 1}
                        />
                      );
                    })}
                  </g>
                ))
              : null}
            {kind === 'line' || kind === 'area'
              ? series.map((s) => {
                  const d = linePath(s.values, x, y);
                  if (!d) return null;
                  return (
                    <g key={s.key}>
                      {kind === 'area' && !s.compare && main.length === 1 ? (
                        <path
                          d={`${d} L${x(lastIndex(s.values))},${base} L${x(firstIndex(s.values))},${base} Z`}
                          fill={s.color}
                          opacity={0.14}
                        />
                      ) : null}
                      <path
                        d={d}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        strokeDasharray={s.compare ? '4 4' : undefined}
                        opacity={s.compare ? 0.6 : 1}
                      />
                      {s.values.length === 1 && s.values[0] !== null ? (
                        <circle cx={x(0)} cy={y(s.values[0] ?? 0)} r={4} fill={s.color} />
                      ) : null}
                    </g>
                  );
                })
              : null}
            {hover !== null && (kind === 'line' || kind === 'area') ? (
              <>
                <line
                  x1={x(hover)}
                  x2={x(hover)}
                  y1={PAD.top}
                  y2={base}
                  stroke="var(--color-fg-3)"
                  strokeWidth={1}
                  strokeDasharray="2 3"
                />
                {series.map((s) => {
                  const v = s.values[hover];
                  return v === null || v === undefined ? null : (
                    <circle
                      key={s.key}
                      cx={x(hover)}
                      cy={y(v)}
                      r={4}
                      fill={s.color}
                      stroke="var(--color-surface-2)"
                      strokeWidth={2}
                    />
                  );
                })}
              </>
            ) : null}
            {labels.map((l, i) => (
              <rect
                key={`h${l}${i}`}
                x={PAD.left + band * i}
                y={PAD.top}
                width={band}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
              />
            ))}
          </svg>
        ) : (
          <div style={{ height }} />
        )}
        {hover !== null && labels[hover] !== undefined ? (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md bg-bg px-2.5 py-1.5 text-xs shadow-pop"
            style={{ left: Math.min(Math.max(x(hover) - 72, 0), Math.max(width - 190, 0)) }}
          >
            <p className="text-fg-3">
              {labels[hover]}
              {tentative[hover] ? ' · projected' : ''}
            </p>
            <ul className="mt-0.5 space-y-0.5">
              {series.map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-1.5 text-fg-2">
                    <Swatch color={s.color} dashed={s.compare} />
                    <span className="truncate">{s.label}</span>
                  </span>
                  <span className="font-medium text-fg tabular-nums">
                    {formatMetricValue(unit, s.values[hover] ?? null)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {series.length > 1 || tentative.some(Boolean) ? <Legend data={data} /> : null}
    </div>
  );
}

const firstIndex = (values: (number | null)[]) =>
  Math.max(
    values.findIndex((v) => v !== null),
    0,
  );
function lastIndex(values: (number | null)[]) {
  for (let i = values.length - 1; i >= 0; i--) if (values[i] !== null) return i;
  return 0;
}

export function Swatch({ color, dashed }: { color: string; dashed?: boolean | undefined }) {
  return dashed ? (
    <span
      aria-hidden
      className="inline-block h-0 w-3 shrink-0 border-t-2 border-dashed"
      style={{ borderColor: color }}
    />
  ) : (
    <span
      aria-hidden
      className="inline-block size-2 shrink-0 rounded-[2px]"
      style={{ backgroundColor: color }}
    />
  );
}

function Legend({ data }: { data: ChartData }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fg-2">
      {data.series.length > 1
        ? data.series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <Swatch color={s.color} dashed={s.compare} />
              {s.label}
            </li>
          ))
        : null}
      {data.tentative.some(Boolean) ? (
        <li className="flex items-center gap-1.5 text-fg-3">
          <span aria-hidden className="inline-block size-2 rounded-[2px] bg-fg-3/30" />
          Projected by Roblox, may still change
        </li>
      ) : null}
    </ul>
  );
}

/** The same numbers as a table: exact values and a screen-reader path. */
export function ChartTable({ data, unit }: { data: ChartData; unit: MetricUnit }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[320px] text-xs">
        <thead>
          <tr className="text-left text-fg-3">
            <th className="py-1 pr-3 font-normal">Time (UTC)</th>
            {data.series.map((s) => (
              <th key={s.key} className="py-1 pl-3 text-right font-normal">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.labels.map((l, i) => (
            <tr key={`${l}${i}`} className="border-t border-line">
              <td className="py-1 pr-3 text-fg-2">
                {l}
                {data.tentative[i] ? <span className="ml-1.5 text-fg-3">projected</span> : null}
              </td>
              {data.series.map((s) => (
                <td key={s.key} className="py-1 pl-3 text-right text-fg tabular-nums">
                  {formatMetricValue(unit, s.values[i] ?? null)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
