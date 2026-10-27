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
import {
  axisProps,
  type ChartDatum,
  defaultFormat,
  gridProps,
  seriesColor,
  type ValueFormat,
} from './theme';
import { barCursor, payloadTooltip } from './tooltip';

export interface BarSeries {
  key: string;
  label: string;
  color?: string;
}

export interface BarChartProps {
  data: readonly ChartDatum[];
  /** The category key in each datum (x for columns, y for horizontal bars). */
  categoryKey: string;
  series: readonly BarSeries[];
  /** `vertical` draws columns; `horizontal` draws bars from the left, good for long labels. */
  orientation?: 'vertical' | 'horizontal';
  stacked?: boolean;
  height?: number;
  format?: ValueFormat;
  axisFormat?: ValueFormat;
  categoryFormat?: (category: string) => string;
  /** Width reserved for category labels in horizontal mode. */
  categoryWidth?: number;
  label?: string;
}

/** Columns or horizontal bars, grouped or stacked, in the chart palette. */
export function BarChart({
  data,
  categoryKey,
  series,
  orientation = 'vertical',
  stacked = false,
  height,
  format = defaultFormat,
  axisFormat: tickFormat = axisFormat,
  categoryFormat = (c) => c,
  categoryWidth = 96,
  label,
}: BarChartProps) {
  const animate = useChartAnimation();
  const content = useMemo(() => payloadTooltip(format, categoryFormat), [format, categoryFormat]);
  const horizontal = orientation === 'horizontal';
  const valueAxis = {
    ...axisProps,
    type: 'number' as const,
    tickFormatter: (v: number) => tickFormat(v),
  };
  const categoryAxis = {
    ...axisProps,
    type: 'category' as const,
    dataKey: categoryKey,
    tickFormatter: (v: string) => categoryFormat(String(v)),
  };
  return (
    <ChartContainer height={height}>
      <RBarChart
        data={data}
        layout={horizontal ? 'vertical' : 'horizontal'}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        barCategoryGap="24%"
        barGap={2}
        title={label}
      >
        <CartesianGrid {...gridProps} vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis {...valueAxis} />
            <YAxis {...categoryAxis} width={categoryWidth} interval={0} />
          </>
        ) : (
          <>
            <XAxis {...categoryAxis} minTickGap={12} />
            <YAxis {...valueAxis} width={40} />
          </>
        )}
        <Tooltip content={(props: TooltipContentProps) => content(props)} cursor={barCursor} />
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            fill={seriesColor(i, s.color)}
            maxBarSize={28}
            radius={stacked ? 0 : horizontal ? [0, 3, 3, 0] : [3, 3, 0, 0]}
            isAnimationActive={animate}
            {...(stacked ? { stackId: 'stack' } : {})}
          />
        ))}
      </RBarChart>
    </ChartContainer>
  );
}
