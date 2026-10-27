'use client';

import { useMemo } from 'react';
import {
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from 'recharts';
import { axisFormat, ChartContainer } from './container';
import { useChartAnimation } from './motion';
import { axisProps, defaultFormat, gridProps, type ValueFormat } from './theme';
import { barCursor, TooltipCard } from './tooltip';

export interface HistogramBin {
  /** Inclusive lower edge. */
  start: number;
  /** Exclusive upper edge. */
  end: number;
  count: number;
}

/** Counts per value range, drawn as touching columns. Bins come from the caller. */
export function Histogram({
  bins,
  edgeFormat = defaultFormat,
  countFormat = defaultFormat,
  countLabel = 'Count',
  height,
  label,
}: {
  bins: readonly HistogramBin[];
  edgeFormat?: ValueFormat;
  countFormat?: ValueFormat;
  countLabel?: string;
  height?: number;
  label?: string;
}) {
  const animate = useChartAnimation();
  const data = useMemo(
    () =>
      bins.map((b) => ({
        ...b,
        range: `${edgeFormat(b.start)}–${edgeFormat(b.end)}`,
      })),
    [bins, edgeFormat],
  );
  return (
    <ChartContainer height={height}>
      <RBarChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        barCategoryGap={1}
        title={label}
      >
        <CartesianGrid {...gridProps} />
        <XAxis dataKey="range" {...axisProps} minTickGap={16} />
        <YAxis {...axisProps} width={40} tickFormatter={(v: number) => axisFormat(v)} />
        <Tooltip
          cursor={barCursor}
          content={({ active, payload }: TooltipContentProps) => {
            const bin = payload[0]?.payload as (HistogramBin & { range: string }) | undefined;
            if (!active || !bin) {
              return null;
            }
            return (
              <TooltipCard
                title={bin.range}
                rows={[{ key: 'count', label: countLabel, value: countFormat(bin.count) }]}
              />
            );
          }}
        />
        <Bar
          dataKey="count"
          name={countLabel}
          fill="var(--color-chart-1)"
          fillOpacity={0.85}
          radius={[2, 2, 0, 0]}
          isAnimationActive={animate}
        />
      </RBarChart>
    </ChartContainer>
  );
}
