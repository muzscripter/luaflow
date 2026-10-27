'use client';

import {
  CartesianGrid,
  Scatter,
  ScatterChart as RScatterChart,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from 'recharts';
import { axisFormat, ChartContainer } from './container';
import { useChartAnimation } from './motion';
import { axisProps, defaultFormat, gridProps, type ValueFormat } from './theme';
import { TooltipCard } from './tooltip';

export interface ScatterPoint {
  id: string;
  x: number;
  y: number;
  label?: string;
}

/** Two measures against each other, one dot per item, e.g. sessions vs crash rate per place. */
export function ScatterChart({
  points,
  xLabel,
  yLabel,
  xFormat = defaultFormat,
  yFormat = defaultFormat,
  height,
  label,
}: {
  points: readonly ScatterPoint[];
  xLabel: string;
  yLabel: string;
  xFormat?: ValueFormat;
  yFormat?: ValueFormat;
  height?: number;
  label?: string;
}) {
  const animate = useChartAnimation();
  return (
    <ChartContainer height={height}>
      <RScatterChart margin={{ top: 8, right: 8, bottom: 0, left: 0 }} title={label}>
        <CartesianGrid {...gridProps} vertical />
        <XAxis
          type="number"
          dataKey="x"
          name={xLabel}
          {...axisProps}
          tickFormatter={(v: number) => axisFormat(v)}
        />
        <YAxis
          type="number"
          dataKey="y"
          name={yLabel}
          {...axisProps}
          width={40}
          tickFormatter={(v: number) => axisFormat(v)}
        />
        <Tooltip
          cursor={{ stroke: 'var(--color-fg-4)', strokeDasharray: '3 3' }}
          content={({ active, payload }: TooltipContentProps) => {
            const point = payload[0]?.payload as ScatterPoint | undefined;
            if (!active || !point) {
              return null;
            }
            return (
              <TooltipCard
                title={point.label}
                rows={[
                  { key: 'x', label: xLabel, value: xFormat(point.x) },
                  { key: 'y', label: yLabel, value: yFormat(point.y) },
                ]}
              />
            );
          }}
        />
        <Scatter
          data={points}
          fill="var(--color-chart-1)"
          fillOpacity={0.75}
          isAnimationActive={animate}
        />
      </RScatterChart>
    </ChartContainer>
  );
}
