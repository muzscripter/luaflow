'use client';

import { Maximize2, Sparkles, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { DialogOverlay } from '@/components/ui/dialog';
import { type ReactNode, useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import {
  ChartPickContext,
  chartQuestion,
  type ChartDigest,
  type PickedPoint,
  useChartAsk,
  useRegisterChart,
} from './chart-ask';
import { ChartHeightContext } from './charts/motion';
import { DataState, type DataStateProps } from './state';
import { useReturnFocus } from '@/lib/use-return-focus';

export interface LegendItem {
  label: string;
  color?: string;
  /** Drawn as a dashed swatch, e.g. the comparison period or projected points. */
  dashed?: boolean;
}

export interface ChartTableColumn {
  id: string;
  header: string;
  numeric?: boolean;
}

/** The same numbers as the chart, for screen readers and exact values. */
export interface ChartTable {
  caption?: string;
  columns: readonly ChartTableColumn[];
  rows: readonly { id: string; cells: Readonly<Record<string, ReactNode>> }[];
}

export interface ChartFrameProps extends DataStateProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Controls such as a metric switcher, shown on the header row. */
  toolbar?: ReactNode;
  legend?: readonly LegendItem[];
  /** Rows for the Table toggle. Without it the toggle is hidden. */
  table?: ChartTable;
  /** Chart height in px; charts inside read it from context. */
  height?: number;
  /** Show the focus (full-viewport) toggle. */
  expandable?: boolean;
  /** Plain name for "Ask about this chart" when the title is not plain text. */
  askTitle?: string;
  className?: string;
  children: ReactNode;
}

function Legend({ items }: { items: readonly LegendItem[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-3">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="w-3 shrink-0"
            style={
              item.dashed
                ? { borderTop: `2px dashed ${item.color ?? 'var(--color-chart-muted)'}` }
                : { height: 2, borderRadius: 1, background: item.color ?? 'var(--color-chart-1)' }
            }
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

function DataTableView({ table }: { table: ChartTable }) {
  return (
    <div className="scrollbar-thin max-h-80 overflow-auto">
      <table className="w-full text-xs">
        {table.caption ? <caption className="sr-only">{table.caption}</caption> : null}
        <thead className="sticky top-0 bg-surface">
          <tr className="text-fg-3">
            {table.columns.map((c) => (
              <th
                key={c.id}
                scope="col"
                className={cn('py-1.5 pr-3 font-normal', c.numeric ? 'text-right' : 'text-left')}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.id} className="border-t border-line">
              {table.columns.map((c, i) =>
                i === 0 ? (
                  <th key={c.id} scope="row" className="py-1 pr-3 text-left font-normal text-fg-2">
                    {row.cells[c.id]}
                  </th>
                ) : (
                  <td
                    key={c.id}
                    className={cn('py-1 pr-3', c.numeric ? 'text-right text-fg tabular-nums' : '')}
                  >
                    {row.cells[c.id]}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const TEXT_BUTTON =
  'inline-flex h-6 items-center gap-1 rounded-sm px-1.5 text-2xs text-fg-3 hover:bg-surface-2 hover:text-fg aria-pressed:text-fg';

const ICON_BUTTON = 'size-6 rounded-sm text-fg-3';

const plain = (node: ReactNode): string | null =>
  typeof node === 'string' ? node : typeof node === 'number' ? String(node) : null;

/** The table's rows as "Oct 28: Players 1,204" lines, plain text only. */
function digestRows(table: ChartTable | undefined): string[] {
  if (!table) return [];
  const [first, ...rest] = table.columns;
  if (!first) return [];
  return table.rows.flatMap((row) => {
    const label = plain(row.cells[first.id]);
    if (label === null) return [];
    const values = rest.flatMap((c) => {
      const v = plain(row.cells[c.id]);
      return v === null ? [] : [`${c.header} ${v}`];
    });
    return values.length ? [`${label}: ${values.join(', ')}`] : [];
  });
}

/**
 * The frame around every chart: header with title, toolbar and toggles; legend; then the chart,
 * its table, or a compact state line. The focus toggle shows the same chart full-viewport.
 */
export function ChartFrame({
  title,
  subtitle,
  toolbar,
  legend,
  table,
  height = 200,
  expandable = true,
  askTitle,
  className,
  children,
  ...stateProps
}: ChartFrameProps) {
  const [showTable, setShowTable] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [picked, setPicked] = useState<PickedPoint | null>(null);
  const returnFocus = useReturnFocus(expanded);
  const ready = (stateProps.state ?? 'ready') === 'ready';
  const asker = useChartAsk();
  const name = plain(title) ?? askTitle ?? null;
  const digest = useMemo<ChartDigest | null>(
    () =>
      asker && name && ready
        ? { title: name, subtitle: plain(subtitle) ?? undefined, rows: digestRows(table) }
        : null,
    [asker, name, ready, subtitle, table],
  );
  useRegisterChart(digest);

  const askButton = digest ? (
    <button
      type="button"
      className={TEXT_BUTTON}
      onClick={() => asker?.ask(chartQuestion(digest))}
      title="Ask shipLua about this chart"
    >
      <Sparkles aria-hidden className="size-3 text-brand" />
      Ask
    </button>
  ) : null;

  const pickedStrip =
    digest && picked ? (
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-2 px-2.5 py-1.5 text-xs">
        <span className="min-w-0 text-fg-2 tabular-nums">{picked.text}</span>
        <span className="flex items-center gap-1">
          <button
            type="button"
            className="inline-flex h-6 items-center gap-1 rounded-sm px-1.5 font-medium text-fg hover:bg-surface-3"
            onClick={() => {
              asker?.ask(chartQuestion(digest, { point: picked.text }));
              setPicked(null);
            }}
          >
            <Sparkles aria-hidden className="size-3 text-brand" />
            Why did this happen?
          </button>
          <button
            type="button"
            className="inline-flex size-6 items-center justify-center rounded-sm text-fg-3 hover:bg-surface-3 hover:text-fg"
            onClick={() => setPicked(null)}
            aria-label="Clear the picked point"
          >
            <X aria-hidden className="size-3" />
          </button>
        </span>
      </div>
    ) : null;

  const tableToggle =
    ready && table ? (
      <button
        type="button"
        className={TEXT_BUTTON}
        aria-pressed={showTable}
        onClick={() => setShowTable((v) => !v)}
      >
        Table
      </button>
    ) : null;

  const body = (fill: boolean) =>
    showTable && table ? (
      <DataTableView table={table} />
    ) : (
      <ChartHeightContext.Provider value={fill ? '100%' : height}>
        <ChartPickContext.Provider value={digest ? setPicked : null}>
          <div className={cn(fill && 'h-full min-h-0')}>{children}</div>
        </ChartPickContext.Provider>
      </ChartHeightContext.Provider>
    );

  return (
    <figure className={cn('min-w-0 text-[13px]', className)}>
      <figcaption className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <span className="block truncate font-medium text-fg">{title}</span>
          {subtitle ? <span className="block truncate text-2xs text-fg-3">{subtitle}</span> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {toolbar}
          {askButton}
          {tableToggle}
          {expandable && ready ? (
            <Button
              variant="ghost"
              size="icon"
              className={ICON_BUTTON}
              onClick={() => setExpanded(true)}
              aria-label="Focus chart"
              title="Focus chart"
            >
              <Maximize2 aria-hidden className="size-3" />
            </Button>
          ) : null}
        </div>
      </figcaption>
      {legend && legend.length > 0 && ready ? (
        <div className="mt-1.5">
          <Legend items={legend} />
        </div>
      ) : null}
      <div className="mt-2">
        <DataState height={height} {...stateProps}>
          {expanded ? <div style={{ height }} aria-hidden /> : body(false)}
        </DataState>
        {expanded ? null : pickedStrip}
      </div>
      {expandable ? (
        <Dialog.Root open={expanded} onOpenChange={setExpanded}>
          <Dialog.Portal>
            <DialogOverlay className="z-50" />
            <Dialog.Content
              onCloseAutoFocus={returnFocus}
              aria-describedby={undefined}
              className="fixed inset-3 z-50 flex flex-col rounded-lg bg-surface p-4 text-[13px] shadow-pop sm:inset-6"
            >
              <div className="flex items-center justify-between gap-3">
                <Dialog.Title className="truncate font-medium text-fg">{title}</Dialog.Title>
                <div className="flex items-center gap-1">
                  {toolbar}
                  {tableToggle}
                  <Dialog.Close asChild>
                    <Button variant="ghost" size="icon" className={ICON_BUTTON} aria-label="Close">
                      <X aria-hidden className="size-3.5" />
                    </Button>
                  </Dialog.Close>
                </div>
              </div>
              {subtitle ? <p className="text-2xs text-fg-3">{subtitle}</p> : null}
              {legend && legend.length > 0 ? (
                <div className="mt-2">
                  <Legend items={legend} />
                </div>
              ) : null}
              <div className="mt-3 min-h-0 flex-1">{body(true)}</div>
              {pickedStrip}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : null}
    </figure>
  );
}
