'use client';

import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Cell,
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
  /**
   * Spend style for one daily series: bars are grey, and only the last bar (today) and the hovered
   * bar are blue. Today also gets an outline. The x-axis shows the first date and "Today".
   */
  highlightLast?: boolean;
}

const MUTED_BAR = 'var(--color-chart-muted)';
const HIGHLIGHT_BAR = 'var(--color-brand)';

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
  highlightLast = false,
}: BarChartProps) {
  const animate = useChartAnimation();
  const content = useMemo(() => payloadTooltip(format, categoryFormat), [format, categoryFormat]);
  const horizontal = orientation === 'horizontal';
  const [hovered, setHovered] = useState<number | null>(null);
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
        {...(highlightLast
          ? {
              onMouseMove: (state: { activeTooltipIndex?: number | string | null }) => {
                const index = Number(state.activeTooltipIndex);
                setHovered(Number.isInteger(index) ? index : null);
              },
              onMouseLeave: () => setHovered(null),
            }
          : {})}
      >
        <CartesianGrid {...gridProps} vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis {...valueAxis} />
            <YAxis {...categoryAxis} width={categoryWidth} interval={0} />
          </>
        ) : (
          <>
            {highlightLast ? (
              <XAxis
                {...categoryAxis}
                interval={0}
                tickFormatter={(v: string, i: number) =>
                  i === 0 ? categoryFormat(String(v)) : i === data.length - 1 ? 'Today' : ''
                }
                tick={{ ...axisProps.tick, fontFamily: 'var(--font-mono)' }}
              />
            ) : (
              <XAxis {...categoryAxis} minTickGap={12} />
            )}
            <YAxis {...valueAxis} width={40} tickCount={3} />
          </>
        )}
        <Tooltip
          content={(props: TooltipContentProps) => content(props)}
          cursor={highlightLast ? false : barCursor}
        />
        {series.map((s, i) =>
          highlightLast ? (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={MUTED_BAR}
              maxBarSize={28}
              radius={[4, 4, 0, 0]}
              isAnimationActive={animate}
            >
              {data.map((_, index) =>
                index === data.length - 1 ? (
                  <Cell
                    key={index}
                    fill={HIGHLIGHT_BAR}
                    stroke="var(--color-fg-3)"
                    strokeWidth={1}
                  />
                ) : (
                  <Cell key={index} fill={index === hovered ? HIGHLIGHT_BAR : MUTED_BAR} />
                ),
              )}
            </Bar>
          ) : (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={seriesColor(i, s.color)}
              maxBarSize={28}
              radius={stacked ? 0 : horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]}
              isAnimationActive={animate}
              {...(stacked ? { stackId: 'stack' } : {})}
            />
          ),
        )}
      </RBarChart>
    </ChartContainer>
  );
}
