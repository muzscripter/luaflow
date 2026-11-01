'use client';

import {
  type ExpandedState,
  functionalUpdate,
  type PaginationState,
  type RowData,
  type SortingState,
  useTable,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronRight, ChevronsUpDown, Download } from 'lucide-react';
import {
  Fragment,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useMemo,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { downloadText, toCsv } from '@/lib/csv';
import { ColumnsMenu, DensityToggle, TablePagination, TableSearch } from './data-table-controls';
import { type DataTableColumn, dataTableFeatures } from './data-table-features';
import { type Density, useTablePrefs } from './data-table-prefs';
import { InlineEmpty } from './empty';
import { LoadingRegion } from '@/components/states/loading-region';
import { Skeleton } from './skeleton';
import { DataState, type DataStateProps } from './state';

export interface DataTableProps<T extends RowData> extends DataStateProps {
  /** Stable id; preferences persist under `lf:table:${id}`. */
  id: string;
  /** Build with `dataTableColumns<T>()`; keep the array stable (module scope or memo). */
  columns: readonly DataTableColumn<T>[];
  /** Keep stable between renders; pass a module-level empty array while loading. */
  data: readonly T[];
  getRowId?: (row: T, index: number) => string;
  /** Accessible table name. */
  label: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  pageSizes?: readonly number[];
  defaultPageSize?: number;
  defaultSorting?: SortingState;
  defaultDensity?: Density;
  /** A detail row under each row, toggled by a disclosure button. */
  renderExpanded?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  /** Extra controls on the toolbar row (left of the column menu). */
  toolbar?: ReactNode;
  /** Max height of the scroll area; the header sticks within it. */
  maxHeight?: string;
  className?: string;
}

const EMPTY_SORT: SortingState = [];
const PAGE_SIZES = [10, 25, 50, 100] as const;

function expanderColumn<T extends RowData>(): DataTableColumn<T> {
  return {
    id: '__expand',
    header: () => <span className="sr-only">Details</span>,
    enableSorting: false,
    enableHiding: false,
    enableGlobalFilter: false,
    cell: ({ row }) => (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => row.toggleExpanded()}
        aria-expanded={row.getIsExpanded()}
        aria-label={row.getIsExpanded() ? 'Hide details' : 'Show details'}
        className="size-5 rounded-sm text-fg-3 hover:bg-surface-3"
      >
        <ChevronRight
          aria-hidden
          className={cn('size-3.5 transition-transform', row.getIsExpanded() && 'rotate-90')}
        />
      </Button>
    ),
    meta: { className: 'w-8' },
  };
}

const isInteractive = (target: EventTarget | null) =>
  target instanceof Element && target.closest('a, button, input, select, textarea, label') !== null;

/**
 * A dense, sortable, searchable table on TanStack Table v9 with column visibility, pagination,
 * optional detail rows and density. Sorting, visible columns, page size and density persist.
 */
export function DataTable<T extends RowData>({
  id,
  columns,
  data,
  getRowId,
  label,
  searchable = true,
  searchPlaceholder,
  pageSizes = PAGE_SIZES,
  defaultPageSize = 25,
  defaultSorting = EMPTY_SORT,
  defaultDensity = 'compact',
  renderExpanded,
  onRowClick,
  toolbar,
  maxHeight = 'min(70vh, 40rem)',
  className,
  ...stateProps
}: DataTableProps<T>) {
  const [prefs, setPrefs] = useTablePrefs(
    id,
    {
      sorting: defaultSorting,
      columnVisibility: {},
      pageSize: pageSizes.includes(defaultPageSize) ? defaultPageSize : (pageSizes[0] ?? 25),
      density: defaultDensity,
    },
    pageSizes,
  );
  const [pageIndex, setPageIndex] = useState(0);
  const [globalFilter, setGlobalFilter] = useState('');
  const [expanded, setExpanded] = useState<ExpandedState>({});

  const hasExpand = renderExpanded !== undefined;
  const allColumns = useMemo(
    () => (hasExpand ? [expanderColumn<T>(), ...columns] : [...columns]),
    [columns, hasExpand],
  );
  const pagination: PaginationState = { pageIndex, pageSize: prefs.pageSize };

  const table = useTable({
    features: dataTableFeatures,
    columns: allColumns,
    data: data,
    ...(getRowId ? { getRowId } : {}),
    state: {
      sorting: prefs.sorting,
      columnVisibility: prefs.columnVisibility,
      pagination,
      globalFilter,
      expanded,
    },
    onSortingChange: (u) => setPrefs((p) => ({ ...p, sorting: functionalUpdate(u, p.sorting) })),
    onColumnVisibilityChange: (u) =>
      setPrefs((p) => ({ ...p, columnVisibility: functionalUpdate(u, p.columnVisibility) })),
    onPaginationChange: (u) => {
      const next = functionalUpdate(u, pagination);
      setPageIndex(next.pageIndex);
      if (next.pageSize !== prefs.pageSize) {
        setPrefs((p) => ({ ...p, pageSize: next.pageSize }));
      }
    },
    onGlobalFilterChange: (u) => setGlobalFilter((prev) => String(functionalUpdate(u, prev) ?? '')),
    onExpandedChange: setExpanded,
    globalFilterFn: 'includesString',
    getRowCanExpand: () => hasExpand,
  });

  const compact = prefs.density === 'compact';
  const cellY = compact ? 'py-1.5' : 'py-2.5';
  const rows = table.getRowModel().rows;
  const visibleCount = table.getVisibleLeafColumns().length;
  const toggles = table
    .getAllLeafColumns()
    .filter((c) => c.getCanHide())
    .map((c) => ({
      id: c.id,
      label:
        c.columnDef.meta?.label ??
        (typeof c.columnDef.header === 'string' ? c.columnDef.header : c.id),
      visible: c.getIsVisible(),
      toggle: (v: boolean) => c.toggleVisibility(v),
    }));

  const activate = (row: T) => (event: MouseEvent | KeyboardEvent) => {
    if (!onRowClick || isInteractive(event.target)) {
      return;
    }
    if ('key' in event && event.key !== 'Enter' && event.key !== ' ') {
      return;
    }
    event.preventDefault();
    onRowClick(row);
  };

  const ready = (stateProps.state ?? 'ready') === 'ready';

  // Every row that passes the search, in the current order, with the visible data columns.
  const exportCsv = () => {
    const cols = table
      .getVisibleLeafColumns()
      .filter((c) => c.id !== '__expand' && c.accessorFn !== undefined);
    const header = cols.map(
      (c) =>
        c.columnDef.meta?.label ??
        (typeof c.columnDef.header === 'string' ? c.columnDef.header : c.id),
    );
    const body = table
      .getPrePaginatedRowModel()
      .rows.map((r) => cols.map((c) => r.getValue(c.id)));
    downloadText(`${id}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(header, body));
  };

  return (
    <div className={cn('min-w-0 text-[13px]', className)}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {searchable ? (
          <TableSearch
            value={globalFilter}
            onChange={(v) => {
              setGlobalFilter(v);
              setPageIndex(0);
            }}
            placeholder={searchPlaceholder}
          />
        ) : null}
        <div className="ml-auto flex items-center gap-1.5">
          {toolbar}
          {ready && data.length > 0 ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={exportCsv}
              aria-label="Download as CSV"
              title="Download as CSV"
              className="size-7 text-fg-3"
            >
              <Download aria-hidden className="size-3.5" />
            </Button>
          ) : null}
          <ColumnsMenu columns={toggles} />
          <DensityToggle
            density={prefs.density}
            onChange={(density) => setPrefs((p) => ({ ...p, density }))}
          />
        </div>
      </div>
      <DataState height={160} {...stateProps}>
        <div
          className="scrollbar-thin overflow-auto rounded-lg bg-surface hairline"
          style={{ maxHeight }}
        >
          <table aria-label={label} className="w-full border-collapse">
            <thead className="sticky top-0 z-10 bg-surface shadow-[inset_0_-1px_0_var(--color-line)]">
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((header) => {
                    const meta = header.column.columnDef.meta;
                    const canSort = header.column.getCanSort();
                    const sorted = header.column.getIsSorted();
                    const Icon =
                      sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronsUpDown;
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={
                          !canSort
                            ? undefined
                            : sorted === 'asc'
                              ? 'ascending'
                              : sorted === 'desc'
                                ? 'descending'
                                : 'none'
                        }
                        className={cn(
                          'h-8 px-3 text-2xs font-medium whitespace-nowrap text-fg-3',
                          meta?.numeric ? 'text-right' : 'text-left',
                          meta?.className,
                        )}
                      >
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className={cn(
                              'group inline-flex items-center gap-1 rounded-sm hover:text-fg',
                              meta?.numeric && 'flex-row-reverse',
                              sorted && 'text-fg-2',
                            )}
                          >
                            <table.FlexRender header={header} />
                            <Icon
                              aria-hidden
                              className={cn(
                                'size-3',
                                sorted
                                  ? 'text-fg-2'
                                  : 'text-fg-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
                              )}
                            />
                          </button>
                        ) : (
                          <table.FlexRender header={header} />
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {rows.map((row) => (
                <Fragment key={row.id}>
                  <tr
                    onClick={onRowClick ? activate(row.original) : undefined}
                    onKeyDown={onRowClick ? activate(row.original) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    className={cn(
                      'border-t border-line first:border-t-0',
                      onRowClick &&
                        'cursor-pointer outline-none hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:shadow-[inset_2px_0_0_var(--color-accent)]',
                    )}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const meta = cell.column.columnDef.meta;
                      const value = cell.getValue();
                      const isEmpty = value === null || value === undefined || value === '';
                      return (
                        <td
                          key={cell.id}
                          className={cn(
                            'px-3 text-fg-2',
                            cellY,
                            meta?.numeric && 'text-right text-fg tabular-nums',
                            meta?.className,
                          )}
                        >
                          {isEmpty && meta?.empty !== undefined ? (
                            meta.empty
                          ) : (
                            <table.FlexRender cell={cell} />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  {renderExpanded && row.getIsExpanded() ? (
                    <tr className="bg-bg-subtle">
                      <td colSpan={visibleCount} className="px-3 py-3 pl-11">
                        {renderExpanded(row.original)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
          {rows.length === 0 ? (
            <div className="px-3">
              <InlineEmpty
                title={globalFilter ? 'No rows match your search' : 'Nothing here yet'}
                detail={globalFilter ? 'Try a shorter search.' : undefined}
              />
            </div>
          ) : null}
        </div>
      </DataState>
      {ready && table.getRowCount() > Math.min(...pageSizes) ? (
        <div className="mt-2">
          <TablePagination
            pageIndex={pageIndex}
            pageCount={table.getPageCount()}
            rowCount={table.getRowCount()}
            pageSize={prefs.pageSize}
            pageSizes={pageSizes}
            onPageSize={(size) => table.setPageSize(size)}
            onPrevious={() => table.previousPage()}
            onNext={() => table.nextPage()}
            canPrevious={table.getCanPreviousPage()}
            canNext={table.getCanNextPage()}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Skeleton rows matching DataTable's compact density, for custom loading layouts. */
export function DataTableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <LoadingRegion className="space-y-2 rounded-lg bg-surface p-3 hairline">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-5 w-full" />
      ))}
    </LoadingRegion>
  );
}
