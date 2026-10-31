'use client';

import { Check, ChevronLeft, ChevronRight, Columns3, Rows2, Rows3, Search } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import type { Density } from './data-table-prefs';

const CONTROL =
  'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-3 hairline hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-40';

export function TableSearch({
  value,
  onChange,
  placeholder = 'Search',
  label = 'Search rows',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <label className="relative flex min-w-40 flex-1 items-center sm:max-w-64">
      <span className="sr-only">{label}</span>
      <Search aria-hidden className="pointer-events-none absolute left-2 size-3.5 text-fg-4" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-7 w-full rounded-md bg-bg-subtle pr-2 pl-7 text-xs text-fg hairline placeholder:text-fg-4 focus-visible:outline-offset-0"
      />
    </label>
  );
}

export interface ColumnToggle {
  id: string;
  label: string;
  visible: boolean;
  toggle: (visible: boolean) => void;
}

/** Checkbox menu for showing and hiding columns; stays open while toggling. */
export function ColumnsMenu({ columns }: { columns: readonly ColumnToggle[] }) {
  if (columns.length === 0) {
    return null;
  }
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={CONTROL}>
        <Columns3 aria-hidden className="size-3.5" />
        Columns
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-40 rounded-md bg-surface-2 p-1 text-xs shadow-pop"
        >
          <DropdownMenu.Label className="px-2 py-1 text-2xs text-fg-3">
            Visible columns
          </DropdownMenu.Label>
          {columns.map((c) => (
            <DropdownMenu.CheckboxItem
              key={c.id}
              checked={c.visible}
              onCheckedChange={(checked) => c.toggle(checked)}
              onSelect={(e) => e.preventDefault()}
              className="flex h-7 cursor-default items-center gap-2 rounded-sm px-2 text-fg-2 outline-none data-highlighted:bg-surface-3 data-highlighted:text-fg"
            >
              <span className="flex size-3.5 items-center justify-center">
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden className="size-3.5" />
                </DropdownMenu.ItemIndicator>
              </span>
              {c.label}
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function DensityToggle({
  density,
  onChange,
}: {
  density: Density;
  onChange: (density: Density) => void;
}) {
  const compact = density === 'compact';
  return (
    <button
      type="button"
      className={CONTROL}
      aria-pressed={compact}
      onClick={() => onChange(compact ? 'comfortable' : 'compact')}
      title={compact ? 'Comfortable rows' : 'Compact rows'}
    >
      {compact ? (
        <Rows3 aria-hidden className="size-3.5" />
      ) : (
        <Rows2 aria-hidden className="size-3.5" />
      )}
      <span className="sr-only">Compact rows</span>
    </button>
  );
}

export function TablePagination({
  pageIndex,
  pageCount,
  rowCount,
  pageSize,
  pageSizes,
  onPageSize,
  onPrevious,
  onNext,
  canPrevious,
  canNext,
}: {
  pageIndex: number;
  pageCount: number;
  rowCount: number;
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  canPrevious: boolean;
  canNext: boolean;
}) {
  const selectId = useId();
  const first = rowCount === 0 ? 0 : pageIndex * pageSize + 1;
  const last = Math.min(rowCount, (pageIndex + 1) * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-fg-3">
      <p aria-live="polite" className="tabular-nums">
        {first}–{last} of {rowCount.toLocaleString('en-US')}
      </p>
      <div className="flex items-center gap-2">
        <label htmlFor={selectId}>Rows</label>
        <Select
          id={selectId}
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="w-fit [&_.field-select]:h-6 [&_.field-select]:w-auto [&_.field-select]:rounded-sm [&_.field-select]:px-1 [&_.field-select]:text-2xs [&_.field-select]:text-fg-2"
        >
          {pageSizes.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <span className="tabular-nums">
          Page {pageCount === 0 ? 0 : pageIndex + 1} of {pageCount}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className={cn(CONTROL, 'h-6 w-auto px-1')}
          onClick={onPrevious}
          disabled={!canPrevious}
          aria-label="Previous page"
        >
          <ChevronLeft aria-hidden className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={cn(CONTROL, 'h-6 w-auto px-1')}
          onClick={onNext}
          disabled={!canNext}
          aria-label="Next page"
        >
          <ChevronRight aria-hidden className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}
