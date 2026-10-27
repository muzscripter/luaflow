'use client';

import type { ReactNode } from 'react';
import { Cell, Pie, PieChart, Tooltip, type TooltipContentProps } from 'recharts';
import { useChartAnimation } from './motion';
import { defaultFormat, seriesColor, toNumber, type ValueFormat } from './theme';
import { TooltipCard } from './tooltip';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color?: string;
}

const percent = (value: number, total: number) =>
  total > 0 ? `${Math.round((value / total) * 1000) / 10}%` : '0%';

/** A ring of shares with an optional centre figure and a legend that carries the numbers. */
export function Donut({
  slices,
  size = 132,
  thickness = 14,
  format = defaultFormat,
  centerValue,
  centerLabel,
  legend = true,
  label,
}: {
  slices: readonly DonutSlice[];
  size?: number;
  thickness?: number;
  format?: ValueFormat;
  centerValue?: ReactNode;
  centerLabel?: ReactNode;
  legend?: boolean;
  label?: string;
}) {
  const animate = useChartAnimation();
  const total = slices.reduce((sum, s) => sum + Math.max(s.value, 0), 0);
  const data = slices.map((s, i) => ({ ...s, fill: seriesColor(i, s.color) }));
  const outer = size / 2;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-4 text-[13px]">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <PieChart width={size} height={size} title={label}>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius={outer - thickness}
            outerRadius={outer}
            paddingAngle={data.length > 1 ? 1.5 : 0}
            stroke="none"
            startAngle={90}
            endAngle={-270}
            isAnimationActive={animate}
          >
            {data.map((s) => (
              <Cell key={s.id} fill={s.fill} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }: TooltipContentProps) => {
              const entry = payload[0];
              const value = toNumber(entry?.value);
              if (!active || !entry || value === null) {
                return null;
              }
              return (
                <TooltipCard
                  rows={[
                    {
                      key: 'slice',
                      label: String(entry.name ?? ''),
                      value: `${format(value)} · ${percent(value, total)}`,
                      ...(entry.payload &&
                      typeof (entry.payload as { fill?: unknown }).fill === 'string'
                        ? { color: (entry.payload as { fill: string }).fill }
                        : {}),
                    },
                  ]}
                />
              );
            }}
          />
        </PieChart>
        {centerValue || centerLabel ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            {centerValue ? (
              <span className="text-sm font-medium text-fg tabular-nums">{centerValue}</span>
            ) : null}
            {centerLabel ? <span className="text-2xs text-fg-3">{centerLabel}</span> : null}
          </div>
        ) : null}
      </div>
      {legend ? (
        <ul className="min-w-32 flex-1 space-y-1 text-xs">
          {data.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-xs"
                style={{ background: s.fill }}
              />
              <span className="min-w-0 flex-1 truncate text-fg-2">{s.label}</span>
              <span className="text-fg tabular-nums">{format(s.value)}</span>
              <span className="w-12 text-right text-fg-3 tabular-nums">
                {percent(s.value, total)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
