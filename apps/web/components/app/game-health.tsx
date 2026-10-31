'use client';

import type { HealthAlertDto, HealthReportDto, ProjectDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Loader2, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { FormError } from '@/components/app/form-error';
import { HealthChart } from '@/components/app/health-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { RobloxConnectButton } from '@/components/app/reconnect-roblox';
import { DemoDataBadge, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { keys, useHealth } from '@/lib/queries';

/** Reports older than this are refreshed automatically when someone opens the tab. */
const STALE_MS = 12 * 3_600_000;

const SEVERITY = {
  high: { icon: AlertOctagon, label: 'High', className: 'text-danger' },
  medium: { icon: AlertTriangle, label: 'Medium', className: 'text-status-warn' },
  low: { icon: Info, label: 'Low', className: 'text-fg-2' },
} as const;

function Alert({ alert }: { alert: HealthAlertDto }) {
  const { icon: Icon, label, className } = SEVERITY[alert.severity];
  return (
    <li className="flex gap-3 px-4 py-3">
      <Icon className={`mt-0.5 size-4 shrink-0 ${className}`} aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">
          <span className={`mr-2 font-mono text-2xs uppercase ${className}`}>{label}</span>
          {alert.title}
        </p>
        <p className="mt-1 text-sm text-fg-2">{alert.detail}</p>
        <p className="mt-1 text-xs text-fg-3">{alert.advice}</p>
      </div>
    </li>
  );
}

export function GameHealth({ project }: { project: ProjectDto }) {
  const { org, can, csrfToken, href } = useOrg();
  const queryClient = useQueryClient();
  const health = useHealth(org.id, project.id);
  const refresh = useMutation({
    mutationFn: () =>
      apiFetch<{ report: HealthReportDto }>(
        `/orgs/${org.id}/projects/${project.id}/health/refresh`,
        { method: 'POST', csrfToken },
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.health(org.id, project.id) }),
  });

  // Open the tab, get fresh numbers: refresh once when the last report is missing or old.
  const autoRefreshed = useRef(false);
  useEffect(() => {
    const data = health.data;
    if (!data || autoRefreshed.current || !can('health.refresh')) return;
    if (data.availability.state !== 'ready') return;
    const report = data.report;
    const stale = !report || Date.now() - new Date(report.createdAt).getTime() > STALE_MS;
    if (stale && report?.status !== 'QUEUED' && report?.status !== 'RUNNING') {
      autoRefreshed.current = true;
      refresh.mutate();
    }
  }, [health.data, can, refresh]);

  return (
    <QueryState query={health} loading={<LoadingState />} permission="view game health">
      {({ availability, report }) => {
        const working = report?.status === 'QUEUED' || report?.status === 'RUNNING';
        if (availability.state !== 'ready' && !report) {
          return (
            <Panel title="Game health" description="Crashes, memory and server speed from Roblox.">
              <p className="text-sm text-fg-2">{availability.detail}</p>
              <div className="mt-3">
                {availability.state === 'needs_scope' ? (
                  <RobloxConnectButton
                    projectId={project.id}
                    returnTo={href(`/experiences/${project.id}/integration`)}
                    label="Reconnect"
                  />
                ) : (
                  <Button asChild size="sm">
                    <Link
                      href={
                        availability.state === 'needs_universe'
                          ? href(`/experiences/${project.id}/settings`)
                          : href(`/experiences/${project.id}/integration`)
                      }
                    >
                      {availability.state === 'needs_universe'
                        ? 'Open settings'
                        : 'Open integrations'}
                    </Link>
                  </Button>
                )}
              </div>
            </Panel>
          );
        }
        return (
          <div className="space-y-4">
            <Panel
              title="Game health"
              description={
                report?.finishedAt
                  ? `From Roblox analytics, read ${timeAgo(report.finishedAt)}. Roblox keeps 28 days.`
                  : 'Crashes, memory and server speed from Roblox analytics.'
              }
              actions={
                <div className="flex items-center gap-2">
                  {report?.isMock ? <DemoDataBadge label="Demo data" /> : null}
                  {can('health.refresh') ? (
                    <Button
                      size="sm"
                      disabled={working || refresh.isPending || availability.state !== 'ready'}
                      onClick={() => refresh.mutate()}
                    >
                      {working || refresh.isPending ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <RefreshCw aria-hidden />
                      )}
                      {working ? 'Reading…' : 'Refresh'}
                    </Button>
                  ) : null}
                </div>
              }
              bodyClassName="p-0"
            >
              <FormError
                message={refresh.error instanceof ApiError ? refresh.error.body.message : null}
              />
              {availability.state !== 'ready' ? (
                <div className="border-b border-line px-4 py-2 text-xs text-status-warn">
                  <p>{availability.detail}</p>
                  {availability.state === 'needs_scope' ? (
                    <div className="mt-2">
                      <RobloxConnectButton
                        projectId={project.id}
                        returnTo={href(`/experiences/${project.id}/integration`)}
                        label="Reconnect"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
              {!report || working ? (
                <p className="flex items-center gap-2 px-4 py-6 text-sm text-fg-2">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Reading crash, memory and frame-rate data from Roblox…
                </p>
              ) : report.status === 'FAILED' ? (
                <p className="px-4 py-6 text-sm text-danger">{report.errorMessage}</p>
              ) : report.alerts.length === 0 ? (
                <p className="flex items-center gap-2 px-4 py-6 text-sm text-fg-2">
                  <CheckCircle2 className="size-4 text-ok" aria-hidden />
                  No problems in the last two weeks: crashes, memory and server speed look steady.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {report.alerts.map((alert) => (
                    <Alert key={alert.check} alert={alert} />
                  ))}
                </ul>
              )}
              {report && report.gaps.length > 0 ? (
                <p className="border-t border-line px-4 py-2 text-xs text-fg-3">
                  {report.gaps.join(' ')}
                </p>
              ) : null}
            </Panel>
            {report && report.charts.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {report.charts.map((chart) => (
                  <HealthChart key={chart.id} chart={chart} />
                ))}
              </div>
            ) : null}
          </div>
        );
      }}
    </QueryState>
  );
}
