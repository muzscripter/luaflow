'use client';

import { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart as RComposedChart,
  Line,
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
  formatShortDate,
  gridProps,
  toNumber,
  type ValueFormat,
} from './theme';
import { barCursor, TooltipCard } from './tooltip';

export interface ComposedPart {
  key: string;
  label: string;
  format?: ValueFormat;
  axisFormat?: ValueFormat;
}

export interface ComposedChartProps {
  data: readonly ChartDatum[];
  xKey: string;
  /** Bars on the left axis, e.g. sessions. */
  bar: ComposedPart;
  /** A line on the right axis, e.g. crash rate. */
  line: ComposedPart;
  height?: number;
  xFormat?: (x: string) => string;
  label?: string;
}

/** Bars and a line with independent axes (left for bars, right for the line). */
export function ComposedChart({
  data,
  xKey,
  bar,
  line,
  height,
  xFormat = formatShortDate,
  label,
}: ComposedChartProps) {
  const animate = useChartAnimation();
  const content = useMemo(
    () =>
      function ComposedTooltip({ active, payload, label: x }: TooltipContentProps) {
        const row = payload[0]?.payload as ChartDatum | undefined;
        if (!active || !row) {
          return null;
        }
        const parts: [ComposedPart, string][] = [
          [bar, 'var(--color-chart-4)'],
          [line, 'var(--color-chart-1)'],
        ];
        const rows = parts.flatMap(([part, color]) => {
          const value = toNumber(row[part.key]);
          return value === null
            ? []
            : [
                {
                  key: part.key,
                  label: part.label,
                  value: (part.format ?? defaultFormat)(value),
                  color,
                },
              ];
        });
        return <TooltipCard title={typeof x === 'string' ? xFormat(x) : undefined} rows={rows} />;
      },
    [bar, line, xFormat],
  );
  return (
    <ChartContainer height={height}>
      <RComposedChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} title={label}>
        <CartesianGrid {...gridProps} />
        <XAxis
          dataKey={xKey}
          {...axisProps}
          tickFormatter={(v: string) => xFormat(v)}
          minTickGap={24}
        />
        <YAxis
          yAxisId="bar"
          {...axisProps}
          width={40}
          tickFormatter={(v: number) => (bar.axisFormat ?? axisFormat)(v)}
        />
        <YAxis
          yAxisId="line"
          orientation="right"
          {...axisProps}
          width={40}
          tickFormatter={(v: number) => (line.axisFormat ?? axisFormat)(v)}
        />
        <Tooltip content={(props: TooltipContentProps) => content(props)} cursor={barCursor} />
        <Bar
          yAxisId="bar"
          dataKey={bar.key}
          name={bar.label}
          fill="var(--color-chart-4)"
          maxBarSize={20}
          radius={[6, 6, 0, 0]}
          isAnimationActive={animate}
        />
        <Line
          yAxisId="line"
          type="monotone"
          dataKey={line.key}
          name={line.label}
          stroke="var(--color-chart-1)"
          strokeWidth={1.75}
          dot={false}
          activeDot={{ r: 3, strokeWidth: 0 }}
          isAnimationActive={animate}
        />
      </RComposedChart>
    </ChartContainer>
  );
}
