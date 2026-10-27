'use client';

import type { DashboardDto, DashboardWidget } from '@luaflow/contracts';
import { ChevronLeft, LayoutDashboard, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import { ChartSkeleton } from '@/components/analytics/chart-card';
import { DashboardWidgetView } from '@/components/analytics/dashboard-widget';
import { ControlsRow, DateRangeSelect } from '@/components/analytics/date-range-select';
import { AnalyticsDialog, DialogActions, errorText } from '@/components/analytics/dialog';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { NOT_AVAILABLE } from '@/components/analytics/query-chart';
import { AddWidgetDialog } from '@/components/analytics/widget-dialog';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { formText } from '@/lib/form';
import { plural, timeAgo } from '@/lib/format';
import {
  dashboardKey,
  defaultRange,
  orderWidgets,
  packWidgets,
  resolveRange,
  useDashboards,
  useDeleteDashboard,
  useSaveDashboard,
  type DateRangeState,
} from '@/lib/analytics';

/** Built-in and studio dashboards; each one a grid of Explore queries. */
export function DashboardsPage({ projectId }: { orgSlug: string; projectId: string }) {
  const { org, href } = useOrg();
  const params = useSearchParams();
  const selected = params.get('dashboard');
  const dashboards = useDashboards(org.id, projectId);
  const base = href(`/experiences/${projectId}/dashboards`);
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Dashboards"
      info="Predefined dashboards cover the basics for every experience. Custom dashboards are grids of Explore queries your studio builds; each widget names its source."
    >
      <QueryState
        query={dashboards}
        loading={<ChartSkeleton height={180} />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(items) => {
          const open = selected ? items.find((d) => dashboardKey(d) === selected) : undefined;
          if (selected && !open) {
            return (
              <EmptyState
                icon={LayoutDashboard}
                title="Dashboard not found"
                action={
                  <Button asChild size="sm">
                    <Link href={base}>All dashboards</Link>
                  </Button>
                }
              >
                It may have been deleted, or it is private to someone else.
              </EmptyState>
            );
          }
          return open ? (
            <DashboardView
              key={dashboardKey(open)}
              dashboard={open}
              projectId={projectId}
              base={base}
            />
          ) : (
            <DashboardList items={items} projectId={projectId} base={base} />
          );
        }}
      </QueryState>
    </AnalyticsPageShell>
  );
}

function DashboardList({
  items,
  projectId,
  base,
}: {
  items: DashboardDto[];
  projectId: string;
  base: string;
}) {
  const { can } = useOrg();
  const predefined = items.filter((d) => d.predefined);
  const custom = items.filter((d) => !d.predefined);
  const row = (d: DashboardDto) => (
    <li
      key={dashboardKey(d)}
      className="relative border-b border-line last:border-b-0 hover:bg-surface-2"
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <LayoutDashboard aria-hidden className="size-4 shrink-0 text-fg-3" />
        <span className="min-w-0 flex-1">
          <Link
            href={`${base}?dashboard=${encodeURIComponent(dashboardKey(d))}`}
            className="block truncate text-sm text-fg after:absolute after:inset-0"
          >
            {d.name}
          </Link>
          <span className="text-2xs text-fg-3">
            {plural(d.widgets.length, 'widget')}
            {d.predefined ? '' : ` · updated ${timeAgo(d.updatedAt)}`}
          </span>
        </span>
        {d.visibility === 'PRIVATE' ? (
          <Tag>
            <Lock aria-hidden className="size-3" />
            Private
          </Tag>
        ) : null}
      </div>
    </li>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Panel
        title="Predefined"
        description="Read-only, the same for every experience."
        bodyClassName="p-0"
      >
        {predefined.length ? (
          <ul>{predefined.map(row)}</ul>
        ) : (
          <p className="px-4 py-4 text-sm text-fg-3">No predefined dashboards.</p>
        )}
      </Panel>
      <Panel
        title="Custom"
        description="Built by your studio."
        actions={
          can('analytics.save') ? <CreateDashboardDialog projectId={projectId} base={base} /> : null
        }
        bodyClassName="p-0"
      >
        {custom.length ? (
          <ul>{custom.map(row)}</ul>
        ) : (
          <div className="p-4">
            <EmptyState icon={LayoutDashboard} title="No custom dashboards yet">
              {can('analytics.save')
                ? 'Create one, then add widgets from Explore queries or metrics.'
                : 'Someone with analytics access can create one for the studio.'}
            </EmptyState>
          </div>
        )}
      </Panel>
    </div>
  );
}

function CreateDashboardDialog({ projectId, base }: { projectId: string; base: string }) {
  const { org, csrfToken } = useOrg();
  const id = useId();
  const router = useRouter();
  const save = useSaveDashboard(org.id, projectId, csrfToken);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    save.mutate(
      {
        body: {
          name: formText(form, 'name').trim(),
          visibility: form.get('visibility') === 'PRIVATE' ? 'PRIVATE' : 'STUDIO',
          widgets: [],
        },
      },
      {
        onSuccess: (dashboard) => {
          setOpen(false);
          router.push(`${base}?dashboard=${encodeURIComponent(dashboardKey(dashboard))}&edit=1`);
        },
        onError: (caught) => setError(errorText(caught)),
      },
    );
  }

  return (
    <AnalyticsDialog
      open={open}
      onOpenChange={setOpen}
      title="New dashboard"
      description="Give it a name, then add widgets."
      trigger={
        <Button size="sm" variant="primary">
          <Plus aria-hidden />
          Create
        </Button>
      }
    >
      <form onSubmit={submit} className="mt-6 space-y-4">
        <FormError message={error} />
        <Field label="Name" htmlFor={`${id}-name`}>
          <Input
            id={`${id}-name`}
            name="name"
            required
            maxLength={100}
            placeholder="Weekend event"
            autoFocus
          />
        </Field>
        <Field label="Who can see it" htmlFor={`${id}-vis`}>
          <Select id={`${id}-vis`} name="visibility" defaultValue="STUDIO">
            <option value="STUDIO">Everyone in the studio</option>
            <option value="PRIVATE">Only me</option>
          </Select>
        </Field>
        <DialogActions pending={save.isPending} submitLabel="Create" />
      </form>
    </AnalyticsDialog>
  );
}

function DashboardView({
  dashboard,
  projectId,
  base,
}: {
  dashboard: DashboardDto;
  projectId: string;
  base: string;
}) {
  const { org, csrfToken, can } = useOrg();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const save = useSaveDashboard(org.id, projectId, csrfToken);
  const remove = useDeleteDashboard(org.id, projectId, csrfToken);
  const editable = !dashboard.predefined && can('analytics.save');
  const [editing, setEditing] = useState(editable && params.get('edit') === '1');
  const [draft, setDraft] = useState<DashboardWidget[]>(() => orderWidgets(dashboard.widgets));
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('14d'));
  const days = resolveRange(range);
  const widgets = editing ? draft : orderWidgets(dashboard.widgets);

  const change = (next: DashboardWidget[]) => setDraft(packWidgets(next));
  function move(index: number, by: number) {
    const next = [...draft];
    const [item] = next.splice(index, 1);
    if (item) next.splice(index + by, 0, item);
    change(next);
  }

  function saveDraft() {
    save.mutate(
      {
        id: dashboard.id,
        body: { name: dashboard.name, visibility: dashboard.visibility, widgets: draft },
      },
      {
        onSuccess: () => {
          setEditing(false);
          toast({ title: 'Dashboard saved' });
        },
        onError: (error) =>
          toast({ title: 'The dashboard was not saved', description: errorText(error) }),
      },
    );
  }

  function deleteDashboard() {
    if (!window.confirm(`Delete “${dashboard.name}”? This can’t be undone.`)) return;
    remove.mutate(dashboard.id, {
      onSuccess: () => router.push(base),
      onError: (error) =>
        toast({ title: 'The dashboard was not deleted', description: errorText(error) }),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={base}
            className="inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg"
          >
            <ChevronLeft aria-hidden className="size-3.5" />
            All dashboards
          </Link>
          <h2 className="mt-1 flex flex-wrap items-center gap-2 text-base font-medium">
            {dashboard.name}
            {dashboard.predefined ? <Tag>Predefined</Tag> : null}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <AddWidgetDialog
                projectId={projectId}
                onAdd={(widget) => change([...draft, { ...widget, x: 0, y: 0 }])}
              />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft(orderWidgets(dashboard.widgets));
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" variant="primary" disabled={save.isPending} onClick={saveDraft}>
                Save
              </Button>
            </>
          ) : editable ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                disabled={remove.isPending}
                onClick={deleteDashboard}
              >
                <Trash2 aria-hidden />
                Delete
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                <Pencil aria-hidden />
                Edit
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <ControlsRow>
        <DateRangeSelect value={range} onChange={setRange} />
      </ControlsRow>
      {widgets.length === 0 ? (
        <EmptyState icon={LayoutDashboard} title="This dashboard is empty">
          {editing
            ? 'Add a widget from a saved Explore query or a metric.'
            : editable
              ? 'Edit it to add widgets.'
              : 'There is nothing on it yet.'}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          {widgets.map((widget, index) => (
            <div
              key={widget.id}
              className="min-w-0 md:[grid-column:span_var(--w)/span_var(--w)]"
              style={{ '--w': Math.min(widget.w, 12) } as CSSProperties}
            >
              <DashboardWidgetView
                widget={widget}
                projectId={projectId}
                range={days}
                editing={
                  editing
                    ? {
                        index,
                        count: widgets.length,
                        onMove: (by) => move(index, by),
                        onResize: (w) =>
                          change(draft.map((d) => (d.id === widget.id ? { ...d, w } : d))),
                        onRemove: () => change(draft.filter((d) => d.id !== widget.id)),
                      }
                    : undefined
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
