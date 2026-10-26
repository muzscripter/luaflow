'use client';

import type { AuditReportDto, ProjectDto } from '@luaflow/contracts';
import { useQueries } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Coins } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState, LoadingState } from '@/components/states';
import { SeverityBadge } from '@/components/ui/severity';
import { apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { keys, useProjects } from '@/lib/queries';

export default function MonetizationPage() {
  const { org } = useOrg();
  const projects = useProjects(org.id);
  return (
    <>
      <PageHeader
        title="Monetization"
        description="Purchase handling across your experiences, from the latest audit of each. Catalog prices and revenue will appear once Roblox connections are available."
      />
      <PageBody>
        <QueryState query={projects}>
          {(items) => {
            const audited = items.filter(
              (p) => p.status === 'ACTIVE' && p.lastAudit?.status === 'SUCCEEDED',
            );
            return audited.length === 0 ? (
              <EmptyState icon={Coins} title="No audited experiences">
                Run an audit to see which developer products and game passes your scripts use and
                whether purchases are handled safely.
              </EmptyState>
            ) : (
              <MonetizationTable projects={audited} />
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}

function MonetizationTable({ projects }: { projects: ProjectDto[] }) {
  const { org, href } = useOrg();
  const reports = useQueries({
    queries: projects.map((project) => ({
      queryKey: keys.report(org.id, project.id, project.lastAudit?.id ?? ''),
      queryFn: () =>
        apiFetch<AuditReportDto>(
          `/orgs/${org.id}/projects/${project.id}/audit-runs/${project.lastAudit?.id}`,
        ),
      staleTime: Infinity,
    })),
  });

  return (
    <div className="space-y-4">
      {projects.map((project, index) => {
        const report = reports[index];
        const data = report?.data;
        const inventory = data?.inventory?.monetization;
        const issues = data?.findings.filter(
          (f) =>
            f.category === 'monetization' &&
            f.status !== 'RESOLVED' &&
            f.status !== 'FALSE_POSITIVE',
        );
        return (
          <section key={project.id} className="overflow-hidden rounded-lg bg-surface hairline">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <Link
                href={href(`/experiences/${project.id}`)}
                className="text-sm font-medium text-fg hover:underline"
              >
                {project.name}
              </Link>
              <span className="text-xs text-fg-3">
                {project.lastAudit?.finishedAt
                  ? `Audited ${timeAgo(project.lastAudit.finishedAt)}`
                  : null}
              </span>
            </header>
            {!data || !inventory ? (
              report?.isError ? (
                <p className="p-4 text-sm text-danger">The latest report could not be loaded.</p>
              ) : (
                <LoadingState />
              )
            ) : (
              <div className="grid gap-px bg-line md:grid-cols-[1fr_1fr_1.4fr]">
                <Cell
                  label="Developer products referenced"
                  value={inventory.developerProductIds.length}
                  ids={inventory.developerProductIds}
                />
                <Cell
                  label="Game passes referenced"
                  value={inventory.gamePassIds.length}
                  ids={inventory.gamePassIds}
                />
                <div className="bg-surface p-4">
                  <p className="text-xs text-fg-3">Purchase handling</p>
                  {issues && issues.length > 0 ? (
                    <ul className="mt-2 space-y-2">
                      {issues.slice(0, 4).map((finding) => (
                        <li key={finding.id} className="flex items-start gap-2 text-sm">
                          <SeverityBadge severity={finding.severity} className="shrink-0" />
                          <span className="text-fg-2">{finding.title}</span>
                        </li>
                      ))}
                    </ul>
                  ) : inventory.promptsProductPurchase || inventory.receiptHandlers.length > 0 ? (
                    <p className="mt-2 flex items-center gap-2 text-sm text-ok">
                      <CheckCircle2 className="size-4" aria-hidden />
                      No purchase handling issues found
                    </p>
                  ) : (
                    <p className="mt-2 flex items-center gap-2 text-sm text-fg-3">
                      <AlertTriangle className="size-4" aria-hidden />
                      No purchases found in this export
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Cell({ label, value, ids }: { label: string; value: number; ids: string[] }) {
  return (
    <div className="bg-surface p-4">
      <p className="text-xs text-fg-3">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</p>
      {ids.length > 0 ? (
        <p className="mt-1 truncate font-mono text-2xs text-fg-3" title={ids.join(', ')}>
          {ids.slice(0, 4).join(' · ')}
          {ids.length > 4 ? ` +${ids.length - 4}` : ''}
        </p>
      ) : null}
    </div>
  );
}
