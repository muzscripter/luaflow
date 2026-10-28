'use client';

import type { ReactNode } from 'react';
import { ChartFrame, type ChartFrameProps } from './chart-frame';
import { TrendChart, type TrendChartProps } from './charts/trend-chart';
import type { TrendSeries } from './charts/trend-data';
import { trendTable } from './charts/trend-table';

export interface TrendChartCardProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  series: readonly TrendSeries[];
  compare?: TrendSeries;
  kind?: TrendChartProps['kind'];
  markers?: TrendChartProps['markers'];
  height?: number;
  format?: TrendChartProps['format'];
  axisFormat?: TrendChartProps['axisFormat'];
  yDomain?: TrendChartProps['yDomain'];
  toolbar?: ReactNode;
  legend?: ChartFrameProps['legend'];
  state?: ChartFrameProps['state'];
  stateTitle?: ChartFrameProps['stateTitle'];
  stateDetail?: ChartFrameProps['stateDetail'];
  stateAction?: ChartFrameProps['stateAction'];
  className?: string;
}

/**
 * Standard trend panel: ChartFrame chrome + TrendChart + table toggle. Prefer this for Overview
 * and Brain linked charts so empty/loading/error stay consistent.
 */
export function TrendChartCard({
  title,
  subtitle,
  actions,
  series,
  compare,
  kind = 'line',
  markers,
  height = 240,
  format,
  axisFormat,
  yDomain,
  toolbar,
  legend,
  state = 'ready',
  stateTitle,
  stateDetail,
  stateAction,
  className,
}: TrendChartCardProps) {
  const label = typeof title === 'string' ? title : 'Trend';
  const empty = series.every((s) => s.points.length === 0);
  const resolvedState = state === 'ready' && empty ? 'empty' : state;
  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      toolbar={
        actions || toolbar ? (
          <div className="flex flex-wrap items-center gap-2">
            {toolbar}
            {actions}
          </div>
        ) : undefined
      }
      legend={
        legend ?? [
          ...series.map((s) => ({ label: s.label })),
          ...(compare ? [{ label: compare.label, dashed: true as const }] : []),
        ]
      }
      table={trendTable(series, {
        format: format ?? ((v: number) => v.toLocaleString('en')),
        caption: `${label} by day`,
      })}
      height={height}
      state={resolvedState}
      stateTitle={stateTitle ?? 'No days reported in this range'}
      stateDetail={stateDetail}
      stateAction={stateAction}
      className={className}
    >
      <TrendChart
        series={series}
        compare={compare}
        kind={kind}
        markers={markers}
        height={height}
        format={format}
        axisFormat={axisFormat}
        yDomain={yDomain}
        label={label}
      />
    </ChartFrame>
  );
}
