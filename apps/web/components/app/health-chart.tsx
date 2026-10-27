'use client';

import type { HealthChartDto } from '@luaflow/contracts';
import { useState } from 'react';
import { axisTicks, formatValue } from '@/lib/chart';
import { useWidth } from '@/lib/use-width';

const HEIGHT = 160;
const PAD = { top: 10, right: 8, bottom: 22, left: 40 };

/** A release that shipped on one of the chart's days, drawn as a dashed line with its name. */
export interface ChartMarker {
  index: number;
  label: string;
}

/**
 * One series, one axis. Bars or a 2px line in the accent colour, recessive grid, a hover
 * tooltip per point and a table view for screen readers and exact values.
 */
export function HealthChart({
  chart,
  markers = [],
}: {
  chart: HealthChartDto;
  markers?: ChartMarker[];
}) {
  const { ref: box, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const { points } = chart;
  const { top, ticks } = axisTicks(Math.max(...points.map((p) => p.value), 0));
  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / Math.max(points.length, 1);
  const x = (i: number) => PAD.left + band * i + band / 2;
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(Math.floor(plotW / 48), 1)));
  const active = hover !== null ? points[hover] : undefined;

  return (
    <figure className="rounded-md bg-surface-2 p-3 hairline">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-fg">{chart.title}</span>
        <button
          type="button"
          className="text-2xs text-fg-3 underline-offset-2 hover:text-fg hover:underline"
          onClick={() => setTable((value) => !value)}
          aria-pressed={table}
        >
          {table ? 'Chart' : 'Table'}
        </button>
      </figcaption>
      {chart.note ? <p className="mt-0.5 text-2xs text-fg-3">{chart.note}</p> : null}
      {table ? (
        <table className="mt-2 w-full text-xs">
          <thead>
            <tr className="text-left text-fg-3">
              <th className="py-1 font-normal">Point</th>
              <th className="py-1 text-right font-normal">Value</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => {
              const marker = markers.find((m) => m.index === i);
              return (
                <tr key={p.label} className="border-t border-line">
                  <td className="py-1 text-fg-2">
                    {p.label}
                    {marker ? <span className="ml-2 text-fg-3">{marker.label} shipped</span> : null}
                  </td>
                  <td className="py-1 text-right text-fg tabular-nums">{formatValue(p.value)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div ref={box} className="relative mt-2" onMouseLeave={() => setHover(null)}>
          {width > 0 ? (
            <svg width={width} height={HEIGHT} role="img" aria-label={`${chart.title} chart`}>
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
                    {formatValue(t)}
                  </text>
                </g>
              ))}
              {points.map((p, i) =>
                i % labelEvery === 0 ? (
                  <text
                    key={p.label}
                    x={x(i)}
                    y={HEIGHT - 6}
                    textAnchor="middle"
                    className="fill-fg-3 text-[10px]"
                  >
                    {p.label}
                  </text>
                ) : null,
              )}
              {markers.map((marker) => (
                <g key={`${marker.index}:${marker.label}`}>
                  <line
                    x1={x(marker.index)}
                    x2={x(marker.index)}
                    y1={PAD.top}
                    y2={PAD.top + plotH}
                    stroke="var(--color-fg-2)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  <text
                    x={x(marker.index) + (marker.index > points.length / 2 ? -4 : 4)}
                    y={PAD.top + 9}
                    textAnchor={marker.index > points.length / 2 ? 'end' : 'start'}
                    className="fill-fg-2 text-[10px]"
                  >
                    {marker.label}
                  </text>
                </g>
              ))}
              {chart.kind === 'bar' ? (
                points.map((p, i) => {
                  const w = Math.max(Math.min(band - 2, 28), 2);
                  const h = Math.max(PAD.top + plotH - y(p.value), p.value > 0 ? 1 : 0);
                  const r = Math.min(4, w / 2, h);
                  const left = x(i) - w / 2;
                  const base = PAD.top + plotH;
                  return (
                    <path
                      key={p.label}
                      d={`M${left},${base} V${base - h + r} Q${left},${base - h} ${left + r},${base - h} H${left + w - r} Q${left + w},${base - h} ${left + w},${base - h + r} V${base} Z`}
                      fill="var(--color-accent)"
                      opacity={hover === null || hover === i ? 1 : 0.45}
                    />
                  );
                })
              ) : (
                <>
                  <polyline
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}
                  />
                  {hover !== null && active ? (
                    <>
                      <line
                        x1={x(hover)}
                        x2={x(hover)}
                        y1={PAD.top}
                        y2={PAD.top + plotH}
                        stroke="var(--color-fg-3)"
                        strokeWidth={1}
                        strokeDasharray="2 3"
                      />
                      <circle
                        cx={x(hover)}
                        cy={y(active.value)}
                        r={4}
                        fill="var(--color-accent)"
                        stroke="var(--color-surface-2)"
                        strokeWidth={2}
                      />
                    </>
                  ) : null}
                </>
              )}
              {points.map((p, i) => (
                <rect
                  key={p.label}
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
              style={{
                left: Math.min(Math.max(x(hover) - 50, 0), Math.max(width - 110, 0)),
              }}
            >
              <span className="text-fg-3">{active.label}</span>{' '}
              <span className="font-medium text-fg tabular-nums">{formatValue(active.value)}</span>
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}
