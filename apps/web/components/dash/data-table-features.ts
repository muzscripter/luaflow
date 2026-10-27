import {
  type ColumnDef,
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createExpandedRowModel,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  type RowData,
  rowExpandingFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
} from '@tanstack/react-table';
import type { ReactNode } from 'react';

/** Per-column presentation options read by DataTable. */
export interface DataTableColumnMeta {
  /** Right-align and use tabular numbers. */
  numeric?: boolean;
  /** Name in the column visibility menu when the header is not plain text. */
  label?: string;
  /** Extra classes for this column's cells. */
  className?: string;
  /** Shown in place of an empty cell value. */
  empty?: ReactNode;
}

/** Type-only slot: tells TanStack the shape of `columnDef.meta`. */
const columnMeta: DataTableColumnMeta = {};

/** The fixed feature set every DataTable registers (module scope, so it stays stable). */
export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: { includesString: filterFn_includesString },
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnVisibilityFeature,
  rowExpandingFeature,
  expandedRowModel: createExpandedRowModel(),
  columnMeta,
});

export type DataTableFeatures = typeof dataTableFeatures;

/**
 * A column for DataTable. Build columns with `dataTableColumns<T>()` at module scope (or in a
 * memo) so the table does not recompute its models every render.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors the library's helper.columns()
export type DataTableColumn<T extends RowData> = ColumnDef<DataTableFeatures, T, any>;

/** The column helper bound to DataTable's features: `const col = dataTableColumns<Row>()`. */
export const dataTableColumns = <T extends RowData>() => createColumnHelper<DataTableFeatures, T>();
