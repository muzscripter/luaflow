import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type MeterTone = 'accent' | 'ok' | 'warn' | 'danger' | 'neutral';

const FILL: Record<MeterTone, string> = {
  accent: 'bg-accent',
  ok: 'bg-ok',
  warn: 'bg-status-warn',
  danger: 'bg-danger',
  neutral: 'bg-fg-3',
};

const STROKE: Record<MeterTone, string> = {
  accent: 'var(--color-accent)',
  ok: 'var(--color-ok)',
  warn: 'var(--color-status-warn)',
  danger: 'var(--color-danger)',
  neutral: 'var(--color-fg-3)',
};

const SEGMENT_COLORS = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
  'var(--color-chart-4)',
  'var(--color-chart-5)',
];

const clampRatio = (value: number, max: number) =>
  max > 0 && Number.isFinite(value) ? Math.min(Math.max(value / max, 0), 1) : 0;

/** A thin progress bar with a label row. Uses role="meter" with the raw value and bounds. */
export function Meter({
  value,
  max = 100,
  label,
  valueText,
  tone = 'accent',
  size = 'sm',
  className,
}: {
  value: number;
  max?: number;
  label?: string;
  /** Formatted value for the label row and aria-valuetext, e.g. "62 of 100". */
  valueText?: string;
  tone?: MeterTone;
  size?: 'xs' | 'sm';
  className?: string;
}) {
  const ratio = clampRatio(value, max);
  return (
    <div className={cn('min-w-0', className)}>
      {label || valueText ? (
        <div className="mb-1 flex items-baseline justify-between gap-2 text-2xs">
          {label ? <span className="truncate text-fg-3">{label}</span> : <span />}
          {valueText ? <span className="text-fg-2 tabular-nums">{valueText}</span> : null}
        </div>
      ) : null}
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
        className={cn('overflow-hidden rounded-full bg-surface-3', size === 'xs' ? 'h-1' : 'h-1.5')}
      >
        <div
          className={cn('h-full rounded-full', FILL[tone])}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

export interface MeterSegment {
  id: string;
  label: string;
  value: number;
  /** CSS colour; defaults step through the chart palette. */
  color?: string;
}

/** One bar split into labelled parts, with a legend underneath that carries the numbers. */
export function SegmentedMeter({
  segments,
  total,
  label,
  format = (v) => v.toLocaleString('en-US'),
  className,
}: {
  segments: readonly MeterSegment[];
  /** Defaults to the sum of segments; a larger total leaves an unfilled remainder. */
  total?: number;
  label?: string;
  format?: (value: number) => string;
  className?: string;
}) {
  const sum = segments.reduce((acc, s) => acc + Math.max(s.value, 0), 0);
  const whole = Math.max(total ?? sum, sum);
  const colorOf = (s: MeterSegment, i: number) =>
    s.color ?? SEGMENT_COLORS[i % SEGMENT_COLORS.length];
  return (
    <figure className={cn('min-w-0', className)}>
      {label ? <figcaption className="mb-1 text-2xs text-fg-3">{label}</figcaption> : null}
      <div aria-hidden className="flex h-1.5 gap-px overflow-hidden rounded-full bg-surface-3">
        {segments.map((s, i) =>
          s.value > 0 ? (
            <div
              key={s.id}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{ width: `${(s.value / (whole || 1)) * 100}%`, background: colorOf(s, i) }}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-2xs">
        {segments.map((s, i) => (
          <li key={s.id} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="size-1.5 rounded-full"
              style={{ background: colorOf(s, i) }}
            />
            <span className="text-fg-3">{s.label}</span>
            <span className="text-fg-2 tabular-nums">{format(s.value)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** A 270° SVG arc gauge with the value in the middle. */
export function RadialGauge({
  value,
  max = 100,
  label,
  valueText,
  tone = 'accent',
  size = 96,
  children,
  className,
}: {
  value: number;
  max?: number;
  label: string;
  valueText?: string;
  tone?: MeterTone;
  size?: number;
  /** Replaces the centre text. */
  children?: ReactNode;
  className?: string;
}) {
  const stroke = Math.max(size / 14, 4);
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const arc = circumference * 0.75;
  const ratio = clampRatio(value, max);
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      className={cn('relative inline-flex shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <g transform={`rotate(135 ${size / 2} ${size / 2})`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--color-surface-3)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${arc} ${circumference}`}
          />
          {ratio > 0 ? (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={STROKE[tone]}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${arc * ratio} ${circumference}`}
            />
          ) : null}
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children ?? (
          <>
            <span className="text-sm font-medium text-fg tabular-nums">
              {valueText ?? value.toLocaleString('en-US')}
            </span>
            <span className="max-w-[70%] truncate text-2xs text-fg-3">{label}</span>
          </>
        )}
      </div>
    </div>
  );
}
