'use client';

import { useId, useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart as RComposedChart,
  Line,
  ReferenceLine,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from 'recharts';
import { axisFormat, ChartContainer, svgId } from './container';
import { useChartPick } from '../chart-ask';
import { useChartAnimation } from './motion';
import { type TrendMarker, trendColors, trendTooltip } from './trend-parts';
import {
  axisProps,
  COMPARE_COLOR,
  DASH_COLOR,
  defaultFormat,
  formatShortDate,
  gridProps,
  type ValueFormat,
} from './theme';
import { buildTrendRows, COMPARE_KEY, type TrendSeries, trendKeys } from './trend-data';
import { tooltipCursor } from './tooltip';

export interface TrendChartProps {
  series: readonly TrendSeries[];
  /** The prior period, drawn dashed grey and aligned by position. */
  compare?: TrendSeries;
  kind?: 'line' | 'area';
  /** Releases or incidents, drawn as dashed vertical lines at a date present in the data. */
  markers?: readonly TrendMarker[];
  height?: number;
  format?: ValueFormat;
  /** Y-axis tick format; defaults to compact numbers. */
  axisFormat?: ValueFormat;
  dateFormat?: (date: string) => string;
  /** Fix the Y domain, e.g. [0, 1] for rates. */
  yDomain?: [number, number];
  /** Accessible chart title. */
  label?: string;
}

interface DotProps {
  cx?: number;
  cy?: number;
  index: number;
  payload?: unknown;
}

/**
 * A date trend: one or more series as lines or areas. Points whose status is not Valid are drawn
 * as a dashed, lighter segment with hollow dots, so projected data never reads as settled.
 */
export function TrendChart({
  series,
  compare,
  kind = 'line',
  markers = [],
  height,
  format = defaultFormat,
  axisFormat: tickFormat = axisFormat,
  dateFormat = formatShortDate,
  yDomain,
  label,
}: TrendChartProps) {
  const animate = useChartAnimation();
  const pick = useChartPick();
  const gradientBase = svgId(useId());
  const rows = useMemo(() => buildTrendRows(series, compare), [series, compare]);
  const colors = useMemo(() => trendColors(series), [series]);
  const content = useMemo(
    () => trendTooltip(series, compare, colors, format, dateFormat),
    [series, compare, colors, format, dateFormat],
  );

  const hollowDot = (key: string, color: string) =>
    function TentativeDot({ cx, cy, index, payload }: DotProps) {
      const flagged = (payload as Record<string, unknown> | undefined)?.[key] === 1;
      if (!flagged || cx === undefined || cy === undefined) {
        return <g key={`d${index}`} />;
      }
      return (
        <circle
          key={`d${index}`}
          cx={cx}
          cy={cy}
          r={2.5}
          fill="var(--color-surface)"
          stroke={color}
          strokeWidth={1.25}
        />
      );
    };

  return (
    <ChartContainer height={height}>
      <RComposedChart
        data={rows}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        title={label}
        style={pick ? { cursor: 'pointer' } : undefined}
        onClick={
          pick
            ? (state) => {
                const x = state?.activeLabel;
                if (typeof x !== 'string') return;
                const values = series.flatMap((s) => {
                  const point = s.points.find((p) => p.date === x);
                  return point && point.value !== null ? [`${s.label} ${format(point.value)}`] : [];
                });
                if (values.length) pick({ x, text: `${dateFormat(x)}: ${values.join(', ')}` });
              }
            : undefined
        }
      >
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.id} id={`${gradientBase}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={colors[i]} stopOpacity={0.22} />
              <stop offset="100%" stopColor={colors[i]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid {...gridProps} />
        <XAxis
          dataKey="date"
          {...axisProps}
          tickFormatter={(v: string) => dateFormat(v)}
          minTickGap={24}
          interval="preserveStartEnd"
        />
        <YAxis
          {...axisProps}
          width={40}
          tickFormatter={(v: number) => tickFormat(v)}
          domain={yDomain ?? [0, 'auto']}
          allowDecimals
        />
        <Tooltip content={(props: TooltipContentProps) => content(props)} cursor={tooltipCursor} />
        {markers.map((m) => (
          <ReferenceLine
            key={`${m.x}:${m.label}`}
            x={m.x}
            stroke={DASH_COLOR}
            strokeDasharray="3 3"
            label={{
              value: m.label,
              position: 'insideTopLeft',
              fill: 'var(--color-fg-3)',
              fontSize: 10,
            }}
          />
        ))}
        {compare ? (
          <Line
            dataKey={COMPARE_KEY}
            type="monotone"
            name={compare.label}
            stroke={COMPARE_COLOR}
            strokeWidth={1.25}
            strokeDasharray="4 3"
            dot={false}
            activeDot={false}
            isAnimationActive={animate}
          />
        ) : null}
        {series.flatMap((s, i) => {
          const keys = trendKeys(i);
          const color = colors[i] ?? 'var(--color-chart-1)';
          const common = {
            name: s.label,
            isAnimationActive: animate,
            connectNulls: false,
            // Smooth curves, like shadcn charts; monotone never overshoots the real values.
            type: 'monotone' as const,
          };
          const settled =
            kind === 'area' ? (
              <Area
                key={keys.solid}
                dataKey={keys.solid}
                stroke={color}
                strokeWidth={1.75}
                fill={`url(#${gradientBase}-${i})`}
                activeDot={{ r: 3, strokeWidth: 0, fill: color }}
                {...common}
              />
            ) : (
              <Line
                key={keys.solid}
                dataKey={keys.solid}
                stroke={color}
                strokeWidth={1.75}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0, fill: color }}
                {...common}
              />
            );
          const tentative =
            kind === 'area' ? (
              <Area
                key={keys.tentative}
                dataKey={keys.tentative}
                stroke={color}
                strokeOpacity={0.6}
                strokeWidth={1.5}
                strokeDasharray="3 3"
                fill={color}
                fillOpacity={0.05}
                dot={hollowDot(keys.flag, color)}
                activeDot={false}
                legendType="none"
                {...common}
              />
            ) : (
              <Line
                key={keys.tentative}
                dataKey={keys.tentative}
                stroke={color}
                strokeOpacity={0.6}
                strokeWidth={1.5}
                strokeDasharray="3 3"
                dot={hollowDot(keys.flag, color)}
                activeDot={false}
                legendType="none"
                {...common}
              />
            );
          return [settled, tentative];
        })}
      </RComposedChart>
    </ChartContainer>
  );
}
