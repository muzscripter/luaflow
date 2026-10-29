'use client';

import type { DashboardDto, DashboardWidget } from '@luaflow/contracts';
import { LayoutDashboard, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import { ChartSkeleton } from '@/components/analytics/chart-card';
import { DashboardWidgetView } from '@/components/analytics/dashboard-widget';
import { DateRangeSelect } from '@/components/analytics/date-range-select';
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
import { useToast } from '@/components/ui/toaster';
import { formText } from '@/lib/form';
import { cn } from '@/lib/cn';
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
import { useConfirm } from '@/components/ui/confirm-dialog';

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
          // No list page: the first dashboard (Overview) opens, and tabs switch between them.
          const open = selected ? items.find((d) => dashboardKey(d) === selected) : items[0];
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
          return (
            <div className="space-y-4">
              <DashboardTabs items={items} open={open} projectId={projectId} base={base} />
              {open ? (
                <DashboardView
                  key={dashboardKey(open)}
                  dashboard={open}
                  projectId={projectId}
                  base={base}
                />
              ) : (
                <EmptyState icon={LayoutDashboard} title="No dashboards yet">
                  Create one, then add widgets from Explore queries or metrics.
                </EmptyState>
              )}
            </div>
          );
        }}
      </QueryState>
    </AnalyticsPageShell>
  );
}

/** One tab per dashboard, built-in first, with New dashboard at the end. */
function DashboardTabs({
  items,
  open,
  projectId,
  base,
}: {
  items: DashboardDto[];
  open: DashboardDto | undefined;
  projectId: string;
  base: string;
}) {
  const { can } = useOrg();
  const ordered = [...items.filter((d) => d.predefined), ...items.filter((d) => !d.predefined)];
  return (
    <div className="flex items-end gap-2 border-b border-line">
      <nav
        aria-label="Dashboards"
        className="scrollbar-thin -mb-px flex min-w-0 flex-1 overflow-x-auto"
      >
        {ordered.map((d, index) => {
          const active = open !== undefined && dashboardKey(d) === dashboardKey(open);
          const firstCustom = !d.predefined && ordered[index - 1]?.predefined;
          return (
            <Link
              key={dashboardKey(d)}
              href={`${base}?dashboard=${encodeURIComponent(dashboardKey(d))}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex shrink-0 items-center gap-1.5 border-b-2 px-3 pt-1 pb-2 text-[13px] whitespace-nowrap transition-colors',
                active ? 'border-fg text-fg' : 'border-transparent text-fg-3 hover:text-fg',
                firstCustom && 'ml-3',
              )}
            >
              {d.visibility === 'PRIVATE' ? (
                <Lock aria-label="Private" className="size-3 text-fg-3" />
              ) : null}
              {d.name}
            </Link>
          );
        })}
      </nav>
      {can('analytics.save') ? (
        <div className="shrink-0 pb-1.5">
          <CreateDashboardDialog projectId={projectId} base={base} />
        </div>
      ) : null}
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
        <Button size="sm" variant="ghost">
          <Plus aria-hidden />
          New dashboard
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
  const confirm = useConfirm();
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
        onError: (error) => toast.fromError(error, 'The dashboard was not saved'),
      },
    );
  }

  async function deleteDashboard() {
    const ok = await confirm({
      title: `Delete “${dashboard.name}”?`,
      description: 'This can’t be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    remove.mutate(dashboard.id, {
      onSuccess: () => router.push(base),
      onError: (error) => toast.fromError(error, 'The dashboard was not deleted'),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <h2 className="sr-only">{dashboard.name}</h2>
          <DateRangeSelect value={range} onChange={setRange} />
          {dashboard.predefined ? (
            <span className="text-xs text-fg-3">Built in, the same for every game</span>
          ) : null}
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
                onClick={() => void deleteDashboard()}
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
