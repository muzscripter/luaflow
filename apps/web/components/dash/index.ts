/**
 * Dashboard component kit. Every data component renders only the props it is given and accepts
 * a `state` ('loading' | 'empty' | 'unavailable' | 'error' | 'ready') for honest states.
 */

export { DataState, type DashState, type DataStateProps } from './state';
export { InlineEmpty, Unavailable } from './empty';
export { Skeleton } from './skeleton';
export { Hint } from './hint';

export { CardSeparator, DashCard } from './card';
export { Kpi, KpiRow, TENTATIVE_HINT, type KpiPercentile, type KpiProps } from './kpi';
export { DeltaBadge, type DeltaBadgeProps } from './delta-badge';
export {
  type Better,
  computeDelta,
  deltaDirection,
  deltaLabel,
  deltaTone,
  type DeltaTone,
  formatDelta,
  NEEDS_DATA_TEXT,
} from './delta';
export {
  type PercentileBetter,
  type PercentileLayout,
  type PercentileMarks,
  percentileAt,
  percentileLayout,
  percentileTop,
  strongEndLabel,
} from './percentile';
export { PercentileBar, type PercentileBarProps } from './percentile-bar';
export {
  BrainBriefingCard,
  type BrainBriefingAction,
  type BrainBriefingCardProps,
} from './brain-briefing-card';
export { StatusLivePill, type StatusLivePillProps, type StatusLiveTone } from './status-live-pill';
export { RelativeTime, type RelativeTimeProps } from './relative-time';
export { TrendChartCard, type TrendChartCardProps } from './trend-chart-card';
export { Spark } from './spark';
export { Meter, type MeterSegment, type MeterTone, RadialGauge, SegmentedMeter } from './meter';

export {
  ChartFrame,
  type ChartFrameProps,
  type ChartTable,
  type ChartTableColumn,
  type LegendItem,
} from './chart-frame';
export { TrendChart, type TrendChartProps } from './charts/trend-chart';
export {
  buildTrendRows,
  hasTentative,
  isTentative,
  type PointStatus,
  type TrendPoint,
  type TrendSeries,
} from './charts/trend-data';
export type { TrendMarker } from './charts/trend-parts';
export { trendTable } from './charts/trend-table';
export { BarChart, type BarChartProps, type BarSeries } from './charts/bar-chart';
export { ComposedChart, type ComposedChartProps, type ComposedPart } from './charts/composed-chart';
export { Donut, type DonutSlice } from './charts/donut';
export { ScatterChart, type ScatterPoint } from './charts/scatter-chart';
export { Histogram, type HistogramBin } from './charts/histogram';
export { FunnelBars, type FunnelStep } from './charts/funnel-bars';
export {
  type ChartDatum,
  type ChartValue,
  formatShortDate,
  SERIES_COLORS,
  seriesColor,
  type ValueFormat,
} from './charts/theme';
export { TooltipCard, type TooltipRow } from './charts/tooltip';
export { usePrefersReducedMotion } from './charts/motion';

export {
  type Cohort,
  CohortGrid,
  Heatmap,
  type HeatmapColumn,
  type HeatmapProps,
  type HeatmapRow,
} from './heatmap';
export { ActivityCalendar } from './activity-calendar';
export { calendarWeeks, type CalendarDay, type CalendarWeek } from './calendar';
export { heatColor, heatLevel, intensity } from './heat';

export {
  BarList,
  type BarListItem,
  CategoryBar,
  type CategorySegment,
  type Contribution,
  ContributionList,
} from './breakdown';

export { DataTable, type DataTableProps, DataTableSkeleton } from './data-table';
export {
  type DataTableColumn,
  type DataTableColumnMeta,
  dataTableColumns,
  dataTableFeatures,
  type DataTableFeatures,
} from './data-table-features';
export type { Density } from './data-table-prefs';

export {
  CompareToggle,
  type DashboardFilters,
  DashboardFiltersProvider,
  DateRangeSelect,
  FilterBar,
  useDashboardFilters,
} from './filters';
export {
  DEFAULT_RANGE,
  isRange,
  priorLabel,
  type Range,
  rangeDays,
  rangeLabel,
  RANGES,
  slicePrior,
  sliceToRange,
} from './range';

export { ResizableSidePanel, SplitView } from './split-view';
export {
  type ActivityItem,
  ActivityFeed,
  Timeline,
  type TimelineItem,
  type TimelineTone,
} from './timeline';
export { TabsNav, type TabsNavItem } from './tabs-nav';
export { ToggleGroup, type ToggleOption } from './toggle-group';
export { safeStorage } from './storage';
export { useMediaQuery } from './use-media-query';
export { VerdictChip } from './verdict-chip';
export { MoreFold } from './more-fold';
export { AnimatedNumber } from './animated-number';
