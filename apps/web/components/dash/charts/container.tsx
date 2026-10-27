'use client';

import type { ReactElement } from 'react';
import { ResponsiveContainer } from 'recharts';
import { cn } from '@/lib/cn';
import { useChartHeight } from './motion';

/** Sizes a recharts chart: full width, height from props, ChartFrame, or 200px. */
export function ChartContainer({
  height,
  className,
  children,
}: {
  height?: number;
  className?: string;
  children: ReactElement;
}) {
  const h = useChartHeight(height);
  return (
    <div
      className={cn('w-full min-w-0 text-[10px] select-none', h === '100%' && 'h-full', className)}
      style={h === '100%' ? undefined : { height: h }}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
/** Axis ticks: 1.2K, 3.4M. */
export const axisFormat = (value: number) => compact.format(value);

/** A safe SVG id from React's useId output. */
export const svgId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, '');
