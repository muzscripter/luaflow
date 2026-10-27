'use client';

import type { AuditReportDto, FindingDto, SeverityDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Upload } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AiReviewPanel } from '@/components/app/ai-review-panel';
import { FindingsExplorer } from '@/components/app/findings-explorer';
import { InventoryPanel } from '@/components/app/inventory-panel';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SEVERITIES, SeverityMeter, severityBar, severityLabel } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import { formatBytes, formatDateTime, plural, timeAgo } from '@/lib/format';
import { keys, useProject, useReport, useRuns } from '@/lib/queries';

export default function AuditReportPage() {
  const { projectId, runId } = useParams<{ projectId: string; runId: string }>();
  const { org, href } = useOrg();
  const project = useProject(org.id, projectId);
  const report = useReport(org.id, projectId, runId);
  return (
    <QueryState query={report} notFound="This code review doesn’t exist or was removed.">
      {(data) => (
        <Report report={data} projectName={project.data?.name ?? 'Experience'} href={href} />
      )}
    </QueryState>
  );
}

function Report({
  report,
  projectName,
  href,
}: {
  report: AuditReportDto;
  projectName: string;
  href: (path?: string) => string;
}) {
  const { org } = useOrg();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'findings' | 'inventory'>('findings');
  const { run } = report;
  const runs = useRuns(org.id, run.projectId);
  // Runs are newest first; the oldest successful run has nothing to compare against.
  const isFirst = runs.data?.filter((r) => r.status === 'SUCCEEDED').at(-1)?.id === run.id;
  const projectHref = href(`/experiences/${run.projectId}`);

  function onFindingChange(updated: FindingDto) {
    queryClient.setQueryData<AuditReportDto>(
      keys.report(org.id, run.projectId, run.id),
      (current) =>
        current
          ? {
              ...current,
              findings: current.findings.map((f) => (f.id === updated.id ? updated : f)),
            }
          : current,
    );
  }

  const counts = Object.fromEntries(
    SEVERITIES.map((s) => [s, report.findings.filter((f) => f.severity === s).length]),
  ) as Record<SeverityDto, number>;

  return (
    <>
      <PageHeader
        crumbs={[
          { label: 'Experiences', href: href('/experiences') },
          { label: projectName, href: projectHref },
        ]}
        title={run.source?.fileName ?? 'Code review'}
        meta={
          <>
            <span title={formatDateTime(run.createdAt)}>Reviewed {timeAgo(run.createdAt)}</span>
            {run.requestedBy ? <span>by {run.requestedBy.displayName}</span> : null}
            {run.source ? <span>{plural(run.source.scriptCount, 'script')}</span> : null}
            {run.source ? <span>{formatBytes(run.source.sizeBytes)}</span> : null}
            {run.durationMs !== null ? <span>{run.durationMs} ms</span> : null}
            <span className="font-mono">rules {run.ruleSetVersion}</span>
            {run.source ? (
              <span className="font-mono" title={`SHA-256 ${run.source.sha256}`}>
                sha256 {run.source.sha256.slice(0, 12)}
              </span>
            ) : null}
          </>
        }
        actions={
          <Button asChild variant="secondary">
            <Link href={`${projectHref}?upload=1`}>
              <Upload aria-hidden />
              Review again
            </Link>
          </Button>
        }
      />
      <PageBody className="space-y-6">
        {run.status === 'FAILED' ? (
          <ErrorState
            title="This code review failed"
            action={
              <Button asChild size="sm">
                <Link href={projectHref}>
                  <ArrowLeft aria-hidden />
                  Back to the experience
                </Link>
              </Button>
            }
          >
            {run.errorMessage ?? 'The export could not be analyzed.'}
          </ErrorState>
        ) : (
          <>
            <section
              aria-label="Summary"
              className="grid gap-px overflow-hidden rounded-lg bg-line hairline sm:grid-cols-[1.4fr_repeat(5,1fr)]"
            >
              <div className="bg-surface p-4">
                <p className="text-xs text-fg-3">Findings</p>
                <p className="mt-1 text-3xl font-semibold tracking-[-0.03em]">
                  {report.findings.length}
                </p>
                <SeverityMeter counts={counts} className="mt-3" />
                <p className="mt-3 text-xs text-fg-3">
                  {isFirst ? (
                    'First code review of this experience'
                  ) : (
                    <>
                      <span className="text-fg-2">{run.findingsOpened} new</span> ·{' '}
                      <span className="text-ok">{run.findingsResolved} resolved</span> since the
                      previous review
                    </>
                  )}
                </p>
              </div>
              {SEVERITIES.map((s) => (
                <div
                  key={s}
                  className="flex items-center justify-between bg-surface px-4 py-2.5 sm:block sm:p-4"
                >
                  <p className="flex items-center gap-1.5 text-xs text-fg-3">
                    <span aria-hidden className={cn('size-1.5 rounded-full', severityBar(s))} />
                    {severityLabel(s)}
                  </p>
                  <p
                    className={cn(
                      'text-lg font-semibold tracking-[-0.02em] sm:mt-1 sm:text-2xl',
                      counts[s] === 0 && 'text-fg-3',
                    )}
                  >
                    {counts[s]}
                  </p>
                </div>
              ))}
            </section>

            {report.warnings.length > 0 || report.ruleErrors.length > 0 ? (
              <div className="rounded-lg border border-warn/25 bg-warn/[0.05] p-4">
                <p className="flex items-center gap-2 text-sm font-medium text-fg">
                  <AlertTriangle className="size-4 text-warn" aria-hidden />
                  Notes on this review
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-6 text-sm text-fg-2 marker:text-fg-3">
                  {report.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                  {report.ruleErrors.map((ruleError) => (
                    <li key={ruleError.ruleId}>
                      Rule <code className="font-mono text-xs">{ruleError.ruleId}</code> could not
                      run: {ruleError.message}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <AiReviewPanel projectId={run.projectId} runId={run.id} />

            <div
              role="tablist"
              aria-label="Report sections"
              className="flex gap-1 border-b border-line"
            >
              {(['findings', 'inventory'] as const).map((value) => (
                <button
                  key={value}
                  role="tab"
                  type="button"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className={cn(
                    '-mb-px border-b-2 px-3 py-2 text-sm capitalize transition-colors',
                    tab === value
                      ? 'border-fg text-fg'
                      : 'border-transparent text-fg-3 hover:text-fg',
                  )}
                >
                  {value}
                </button>
              ))}
            </div>

            {tab === 'findings' ? (
              <FindingsExplorer
                findings={report.findings}
                onFindingChange={onFindingChange}
                emptyTitle="No issues found"
                emptyBody={`All ${report.rules.length} rules passed on this export.`}
              />
            ) : report.inventory ? (
              <InventoryPanel inventory={report.inventory} />
            ) : null}
          </>
        )}
      </PageBody>
    </>
  );
}
