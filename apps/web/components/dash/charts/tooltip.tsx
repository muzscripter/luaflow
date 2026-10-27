import type { ReactNode } from 'react';
import type { TooltipContentProps } from 'recharts';
import { toNumber, type ValueFormat } from './theme';

export interface TooltipRow {
  key: string;
  label: string;
  value: string;
  color?: string;
  dashed?: boolean;
  /** e.g. "projected"; shown muted after the value. */
  note?: string;
}

/** The token-styled box every chart tooltip renders. */
export function TooltipCard({ title, rows }: { title?: ReactNode; rows: readonly TooltipRow[] }) {
  if (rows.length === 0) {
    return null;
  }
  return (
    <div className="min-w-32 rounded-md bg-bg/95 px-2.5 py-1.5 text-2xs shadow-pop backdrop-blur-sm">
      {title ? <p className="mb-1 text-fg-3">{title}</p> : null}
      <ul className="space-y-0.5">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-2">
            {row.color ? (
              <span
                aria-hidden
                className="h-0.5 w-2.5 shrink-0 rounded-full"
                style={
                  row.dashed
                    ? { borderTop: `2px dashed ${row.color}`, height: 0 }
                    : { background: row.color }
                }
              />
            ) : null}
            <span className="min-w-0 flex-1 truncate text-fg-2">{row.label}</span>
            <span className="font-medium text-fg tabular-nums">{row.value}</span>
            {row.note ? <span className="text-fg-3">{row.note}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A recharts `content` renderer for simple charts: one row per payload entry, values through
 * `format`, label through `labelFormat`.
 */
export function payloadTooltip(format: ValueFormat, labelFormat?: (label: string) => string) {
  function PayloadTooltip({ active, payload, label }: TooltipContentProps) {
    if (!active || payload.length === 0) {
      return null;
    }
    const rows: TooltipRow[] = payload.flatMap((entry, i) => {
      const value = toNumber(entry.value);
      if (value === null) {
        return [];
      }
      const color = entry.color ?? entry.stroke ?? entry.fill;
      const dataKey =
        typeof entry.dataKey === 'string' || typeof entry.dataKey === 'number'
          ? String(entry.dataKey)
          : undefined;
      const name = entry.name === undefined ? dataKey : String(entry.name);
      return [
        {
          key: dataKey ?? String(i),
          label: name ?? '',
          value: format(value),
          ...(color ? { color } : {}),
        },
      ];
    });
    const title = label === undefined ? undefined : String(label);
    return <TooltipCard title={title && labelFormat ? labelFormat(title) : title} rows={rows} />;
  }
  return PayloadTooltip;
}

export const tooltipCursor = { stroke: 'var(--color-fg-4)', strokeWidth: 1 } as const;
export const barCursor = { fill: 'var(--color-surface-3)', opacity: 0.5 } as const;
