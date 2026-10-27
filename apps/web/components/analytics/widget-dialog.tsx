'use client';

import {
  AnalyticsQuerySchema,
  EVENT_CATEGORIES,
  type AnalyticsQuery,
  type DashboardWidget,
  type EventCategory,
} from '@luaflow/contracts';
import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { WIDTHS } from '@/components/analytics/dashboard-widget';
import { AnalyticsDialog, DialogActions } from '@/components/analytics/dialog';
import { MetricSelect } from '@/components/analytics/metric-select';
import { PillGroup } from '@/components/analytics/pill-group';
import { useOrg } from '@/components/app/org-context';
import { FormError } from '@/components/app/form-error';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import {
  normalizeQuery,
  resolveRange,
  defaultRange,
  useMetricCatalog,
  useSavedAnalyses,
} from '@/lib/analytics';

const CHARTS: { value: DashboardWidget['chart']; label: string }[] = [
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'bar', label: 'Bars' },
  { value: 'kpi', label: 'Single number' },
  { value: 'table', label: 'Table' },
];

const SOURCES = [
  { value: 'saved', label: 'Saved query' },
  { value: 'metric', label: 'Metric' },
] as const;

/** Add a widget from a saved Explore query, or straight from a metric. */
export function AddWidgetDialog({
  projectId,
  onAdd,
}: {
  projectId: string;
  onAdd: (widget: Omit<DashboardWidget, 'x' | 'y'>) => void;
}) {
  const { org } = useOrg();
  const id = useId();
  const saved = useSavedAnalyses(org.id, projectId);
  const catalog = useMetricCatalog(org.id, projectId);
  const queries = (saved.data ?? []).filter((s) => s.kind === 'QUERY');
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<'saved' | 'metric'>('saved');
  const [savedId, setSavedId] = useState('');
  const [metric, setMetric] = useState('sdk.active_users');
  const [category, setCategory] = useState<EventCategory>('design');
  const [eventName, setEventName] = useState('');
  const [title, setTitle] = useState('');
  const [chart, setChart] = useState<DashboardWidget['chart']>('line');
  const [width, setWidth] = useState(6);
  const [error, setError] = useState<string | null>(null);
  const effectiveSource = queries.length === 0 ? 'metric' : source;
  const metricDef = catalog.data?.find((m) => m.id === metric);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    let query: AnalyticsQuery;
    let fallbackTitle: string;
    if (effectiveSource === 'saved') {
      const item = queries.find((q) => q.id === savedId);
      const parsed = AnalyticsQuerySchema.safeParse(item?.definition);
      if (!item || !parsed.success) {
        setError('Choose a saved query.');
        return;
      }
      query = parsed.data;
      fallbackTitle = item.name;
    } else {
      if (!metricDef) {
        setError('Choose a metric.');
        return;
      }
      query = normalizeQuery({
        metric: metricDef.id,
        ...resolveRange(defaultRange('14d')),
        ...(metricDef.needsEvent
          ? { event: { category, ...(eventName.trim() ? { name: eventName.trim() } : {}) } }
          : {}),
      });
      fallbackTitle = metricDef.label;
    }
    onAdd({
      id: `w${Date.now().toString(36)}`,
      title: (title.trim() || fallbackTitle).slice(0, 80),
      chart,
      query,
      w: width,
      h: chart === 'kpi' ? 2 : 3,
    });
    setOpen(false);
    setTitle('');
  }

  return (
    <AnalyticsDialog
      open={open}
      onOpenChange={setOpen}
      title="Add widget"
      description="A widget is an Explore query. The dashboard's date range replaces the one it was saved with."
      trigger={
        <Button size="sm" variant="secondary">
          <Plus aria-hidden />
          Add widget
        </Button>
      }
    >
      <form onSubmit={submit} className="mt-6 space-y-4">
        <FormError message={error} />
        {queries.length > 0 ? (
          <PillGroup label="Widget source" options={SOURCES} value={source} onChange={setSource} />
        ) : (
          <p className="text-xs text-fg-3">
            No saved queries yet. Save one on Explore, or pick a metric here.
          </p>
        )}
        {effectiveSource === 'saved' ? (
          <Field label="Saved query" htmlFor={`${id}-saved`}>
            <Select
              id={`${id}-saved`}
              value={savedId}
              onChange={(event) => setSavedId(event.target.value)}
            >
              <option value="">Choose…</option>
              {queries.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <div className="space-y-4">
            <MetricSelect
              metrics={catalog.data ?? []}
              value={metric}
              onChange={(m) => setMetric(m.id)}
              className="w-full"
            />
            {metricDef?.needsEvent ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Event category" htmlFor={`${id}-cat`}>
                  <Select
                    id={`${id}-cat`}
                    value={category}
                    onChange={(event) => setCategory(event.target.value as EventCategory)}
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Event name (prefix)" htmlFor={`${id}-ev`}>
                  <Input
                    id={`${id}-ev`}
                    value={eventName}
                    maxLength={160}
                    onChange={(event) => setEventName(event.target.value)}
                  />
                </Field>
              </div>
            ) : null}
          </div>
        )}
        <Field label="Title" htmlFor={`${id}-title`} hint="Leave empty to use the query's name.">
          <Input
            id={`${id}-title`}
            value={title}
            maxLength={80}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Show as" htmlFor={`${id}-chart`}>
            <Select
              id={`${id}-chart`}
              value={chart}
              onChange={(event) => setChart(event.target.value as DashboardWidget['chart'])}
            >
              {CHARTS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Width" htmlFor={`${id}-width`}>
            <Select
              id={`${id}-width`}
              value={width}
              onChange={(event) => setWidth(Number(event.target.value))}
            >
              {WIDTHS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <DialogActions pending={false} submitLabel="Add widget" />
      </form>
    </AnalyticsDialog>
  );
}
