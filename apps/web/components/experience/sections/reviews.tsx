'use client';

import type { AuditRunDto, FindingDto, ProjectDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, MonitorSmartphone, ShieldCheck, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { FindingsExplorer } from '@/components/app/findings-explorer';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { UploadAudit } from '@/components/app/upload-audit';
import { EmptyState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { SEVERITIES, SeverityMeter, severityBar, severityLabel } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import { formatBytes, formatDateTime, plural, timeAgo } from '@/lib/format';
import { keys, useFindings, useRuns } from '@/lib/queries';
import { useExperience } from '../experience-context';
import { useSetupStatus } from '../setup-status';
import { SectionPage } from '../section';

/**
 * Code reviews of this game's scripts. They run from Roblox Studio through the ShipLua plugin,
 * which reads the open place directly; uploading an export is a fallback for Rojo projects.
 */
export function ReviewsPage() {
  const { project } = useExperience();
  const params = useSearchParams();
  const [uploadOpen, setUploadOpen] = useState(params.get('upload') === '1');
  return (
    <SectionPage
      title="Code reviews"
      description="Rule checks on your place’s scripts: data saves, session locks, leaks, remote spam and more."
    >
      <ReviewFromStudio uploadOpen={uploadOpen} onToggleUpload={() => setUploadOpen((v) => !v)} />
      {uploadOpen ? (
        <section aria-label="Upload a place file">
          <UploadAudit projectId={project.id} />
        </section>
      ) : null}
      {/* Before the first review, the card above is the whole page. */}
      {project.lastAudit ? (
        <>
          <Findings project={project} />
          <AuditHistory project={project} />
        </>
      ) : null}
    </SectionPage>
  );
}

/** How a review starts: from Studio when it is connected, or the steps to connect it. */
function ReviewFromStudio({
  uploadOpen,
  onToggleUpload,
}: {
  uploadOpen: boolean;
  onToggleUpload: () => void;
}) {
  const { href, can } = useOrg();
  const { studio, studioConnected, pending } = useSetupStatus();
  if (pending) return <LoadingState />;
  const lastUsed = studio
    .map((token) => token.lastUsedAt)
    .filter((value): value is string => value !== null)
    .sort()
    .at(-1);
  const upload = can('audit.run') ? (
    <button
      type="button"
      onClick={onToggleUpload}
      aria-expanded={uploadOpen}
      className="text-xs text-fg-3 underline-offset-4 hover:text-fg hover:underline"
    >
      {uploadOpen ? 'Hide file upload' : 'Using Rojo? Upload a file instead'}
    </button>
  ) : null;
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-surface p-4 hairline shadow-panel sm:flex-row sm:items-center">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-fg-2 hairline">
        <MonitorSmartphone aria-hidden className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        {studioConnected ? (
          <>
            <p className="text-sm font-medium text-fg">Review from Roblox Studio</p>
            <p className="mt-0.5 text-sm text-fg-3">
              Open this game in Studio and press <b className="text-fg-2">Check this place</b> in
              the ShipLua panel. The review lands here.
              {lastUsed ? ` Studio was last used ${timeAgo(lastUsed)}.` : ''}
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-fg">Connect Roblox Studio to review your code</p>
            <p className="mt-0.5 text-sm text-fg-3">
              The ShipLua plugin reads the open place’s scripts directly, so there’s nothing to
              export. Install it, press Connect in Studio, and confirm the “Is this you?” prompt
              here.
            </p>
          </>
        )}
        <div className="mt-2">{upload}</div>
      </div>
      {studioConnected ? null : (
        <Button asChild variant="primary" size="sm">
          <Link href={`${href('/settings')}?tab=studio`}>Install the plugin</Link>
        </Button>
      )}
    </div>
  );
}

export function ReviewSummary({ project }: { project: ProjectDto }) {
  const { org, href } = useOrg();
  const runs = useRuns(org.id, project.id);
  if (!project.lastAudit) {
    return null;
  }
  const open = SEVERITIES.reduce((sum, s) => sum + project.openFindings[s], 0);
  const latest = runs.data?.[0];
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel
        title="Open findings"
        className="lg:col-span-2"
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link href={href(`/experiences/${project.id}/reviews`)}>View all</Link>
          </Button>
        }
      >
        <div className="flex items-end gap-6">
          <p className="font-display text-4xl font-semibold tabular-nums">{open}</p>
          <div className="flex-1 pb-2">
            <SeverityMeter counts={project.openFindings} />
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-5 gap-2">
          {SEVERITIES.map((s) => (
            <div key={s}>
              <dt className="flex items-center gap-1.5 text-2xs text-fg-3">
                <span aria-hidden className={cn('size-1.5 rounded-full', severityBar(s))} />
                {severityLabel(s)}
              </dt>
              <dd
                className={cn(
                  'mt-0.5 text-lg font-medium tabular-nums',
                  project.openFindings[s] === 0 && 'text-fg-3',
                )}
              >
                {project.openFindings[s]}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-fg-3">
          Excludes resolved findings and findings marked as false positive or accepted risk.
        </p>
      </Panel>
      <Panel title="Latest code review">
        {latest ? <RunSummary run={latest} /> : <LoadingState />}
      </Panel>
    </div>
  );
}

function RunSummary({ run }: { run: AuditRunDto }) {
  const { href } = useOrg();
  return (
    <div className="space-y-3 text-sm">
      <p className="flex items-center gap-2">
        {run.status === 'SUCCEEDED' ? (
          <CheckCircle2 className="size-4 text-ok" aria-hidden />
        ) : (
          <XCircle className="size-4 text-danger" aria-hidden />
        )}
        <span className="truncate text-fg">{run.source?.fileName ?? 'Upload'}</span>
      </p>
      <p className="text-xs text-fg-3">
        {timeAgo(run.createdAt)}
        {run.requestedBy ? ` by ${run.requestedBy.displayName}` : ''}
      </p>
      {run.status === 'SUCCEEDED' ? (
        <p className="text-xs text-fg-2">
          {plural(run.findingsTotal, 'finding')} · {run.findingsOpened} new · {run.findingsResolved}{' '}
          resolved
        </p>
      ) : (
        <p className="text-xs text-danger">{run.errorMessage}</p>
      )}
      <Button asChild variant="secondary" size="sm">
        <Link href={href(`/experiences/${run.projectId}/audits/${run.id}`)}>Open report</Link>
      </Button>
    </div>
  );
}

function Findings({ project }: { project: ProjectDto }) {
  const { org } = useOrg();
  const [status, setStatus] = useState<'active' | 'FALSE_POSITIVE' | 'ACCEPTED_RISK' | 'RESOLVED'>(
    'active',
  );
  const findings = useFindings(org.id, project.id, status);
  const queryClient = useQueryClient();
  function onChange(updated: FindingDto) {
    queryClient.setQueryData<FindingDto[]>(keys.findings(org.id, project.id, status), (current) =>
      current?.map((f) => (f.id === updated.id ? updated : f)),
    );
  }
  const filters = [
    ['active', 'Open'],
    ['RESOLVED', 'Resolved'],
    ['FALSE_POSITIVE', 'False positives'],
    ['ACCEPTED_RISK', 'Accepted risk'],
  ] as const;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Finding status">
        {filters.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
            className={cn(
              'h-7 rounded-md px-2.5 text-xs transition-colors',
              status === value
                ? 'bg-surface-3 text-fg hairline'
                : 'text-fg-3 hover:bg-surface-2 hover:text-fg',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <QueryState query={findings} loading={<LoadingState />}>
        {(items) => (
          <FindingsExplorer
            findings={items}
            onFindingChange={onChange}
            emptyTitle={status === 'active' ? 'No open findings' : 'Nothing here'}
            emptyBody={
              status === 'active'
                ? project.lastAudit
                  ? 'The latest code review found nothing that needs attention.'
                  : 'Run a code review from Studio to see findings.'
                : undefined
            }
          />
        )}
      </QueryState>
    </div>
  );
}

function AuditHistory({ project }: { project: ProjectDto }) {
  const { org, href } = useOrg();
  const runs = useRuns(org.id, project.id);
  return (
    <QueryState query={runs} loading={<LoadingState />}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState icon={ShieldCheck} title="No code reviews yet">
            Press Check this place in the ShipLua panel in Studio to run the first one.
          </EmptyState>
        ) : (
          <ol className="overflow-hidden rounded-lg bg-surface hairline">
            {items.map((run, index) => (
              <li
                key={run.id}
                className="relative border-b border-line last:border-b-0 hover:bg-surface-2"
              >
                <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <span className="flex min-w-0 flex-1 items-center gap-2.5">
                    {run.status === 'SUCCEEDED' ? (
                      <CheckCircle2 className="size-4 shrink-0 text-ok" aria-hidden />
                    ) : (
                      <XCircle className="size-4 shrink-0 text-danger" aria-hidden />
                    )}
                    <Link
                      href={href(`/experiences/${project.id}/audits/${run.id}`)}
                      className="truncate text-sm text-fg after:absolute after:inset-0"
                    >
                      {run.source?.fileName ?? 'Upload'}
                    </Link>
                    {index === 0 ? (
                      <span className="rounded-sm bg-surface-3 px-1.5 font-mono text-2xs text-fg-2">
                        latest
                      </span>
                    ) : null}
                  </span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1 pl-6.5 text-xs text-fg-3 sm:pl-0">
                    {run.status === 'SUCCEEDED' ? (
                      <span className="text-fg-2">
                        {run.findingsTotal} findings
                        {run.findingsOpened ? (
                          <span className="text-fg"> · +{run.findingsOpened} new</span>
                        ) : null}
                        {run.findingsResolved ? (
                          <span className="text-ok"> · {run.findingsResolved} resolved</span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-danger">Failed</span>
                    )}
                    {run.source ? <span>{formatBytes(run.source.sizeBytes)}</span> : null}
                    <span title={formatDateTime(run.createdAt)}>{timeAgo(run.createdAt)}</span>
                    {run.requestedBy ? <span>{run.requestedBy.displayName}</span> : null}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )
      }
    </QueryState>
  );
}
