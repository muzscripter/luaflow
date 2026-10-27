'use client';

import type { AuditRunDto, FindingDto, ProjectDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Cable, CheckCircle2, ShieldCheck, Upload, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { CapabilityList, ConnectionStatus } from '@/components/app/connections';
import { GameHealth } from '@/components/app/game-health';
import { FeedbackInbox } from '@/components/app/feedback-inbox';
import { GameProfilePanel } from '@/components/app/studio-assistant';
import { AdReadiness } from '@/components/insights/ads';
import { MetricsOverview } from '@/components/insights/metrics';
import { MonetizationTable } from '@/components/app/monetization-table';
import { useReleases } from '@/lib/work';
import { ExperienceSettings } from '@/components/app/experience-settings';
import { FindingsExplorer } from '@/components/app/findings-explorer';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { UploadAudit } from '@/components/app/upload-audit';
import { PinButton } from '@/components/library/pin-button';
import {
  DemoDataBadge,
  EmptyState,
  LoadingState,
  PermissionDeniedState,
} from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { SEVERITIES, SeverityMeter, severityBar, severityLabel } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import { formatBytes, formatDateTime, plural, timeAgo } from '@/lib/format';
import { useRememberExperience } from '@/lib/library';
import {
  keys,
  useCapabilities,
  useConnections,
  useFindings,
  useProject,
  useRuns,
} from '@/lib/queries';

/** Everything about one game in one place: its numbers, its code, its store and its players. */
const TABS = ['overview', 'insights', 'reviews', 'store', 'feedback', 'settings'] as const;
type Tab = (typeof TABS)[number];

const TAB_LABEL: Record<Tab, string> = {
  overview: 'Overview',
  insights: 'Insights',
  reviews: 'Code reviews',
  store: 'Store',
  feedback: 'Player feedback',
  settings: 'Settings',
};

/** Tabs from before the regroup, so old links and AI citations still land in the right place. */
const LEGACY_TAB: Record<string, Tab> = {
  health: 'insights',
  findings: 'reviews',
  audits: 'reviews',
  integrations: 'settings',
  assistant: 'settings',
};

export default function ExperiencePage() {
  return (
    <Suspense>
      <Experience />
    </Suspense>
  );
}

function Experience() {
  const { projectId } = useParams<{ projectId: string }>();
  const { org } = useOrg();
  const project = useProject(org.id, projectId);
  return (
    <QueryState
      query={project}
      notFound="This experience doesn’t exist, or it belongs to another workspace."
    >
      {(data) => <ExperienceView project={data} />}
    </QueryState>
  );
}

function ExperienceView({ project }: { project: ProjectDto }) {
  const { org, csrfToken, href, can } = useOrg();
  useRememberExperience(org.id, csrfToken, project.id);
  const params = useSearchParams();
  const requested = params.get('tab');
  const tab: Tab = (TABS as readonly string[]).includes(requested ?? '')
    ? (requested as Tab)
    : (LEGACY_TAB[requested ?? ''] ?? 'overview');
  const [uploadOpen, setUploadOpen] = useState(params.get('upload') === '1');
  const base = href(`/experiences/${project.id}`);

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Experiences', href: href('/experiences') }]}
        title={project.name}
        meta={
          <>
            <span className="font-mono">
              {project.robloxUniverseId
                ? `universe ${project.robloxUniverseId}`
                : 'No universe linked'}
            </span>
            {project.status === 'ARCHIVED' ? <span className="text-warn">Archived</span> : null}
            <span>Created {timeAgo(project.createdAt)}</span>
          </>
        }
        actions={
          <>
            <PinButton kind="experience" id={project.id} />
            {can('audit.run') && project.lastAudit ? (
              <Button
                variant="primary"
                onClick={() => setUploadOpen((v) => !v)}
                aria-expanded={uploadOpen}
              >
                <Upload aria-hidden />
                New code review
              </Button>
            ) : null}
          </>
        }
      />
      <div className="border-b border-line">
        <nav
          aria-label="Experience"
          className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8"
        >
          {TABS.map((value) => (
            <Link
              key={value}
              href={value === 'overview' ? base : `${base}?tab=${value}`}
              aria-current={tab === value ? 'page' : undefined}
              className={cn(
                '-mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm transition-colors',
                tab === value ? 'border-fg text-fg' : 'border-transparent text-fg-3 hover:text-fg',
              )}
            >
              {TAB_LABEL[value]}
            </Link>
          ))}
        </nav>
      </div>
      <PageBody className="space-y-6">
        {uploadOpen || (!project.lastAudit && (tab === 'overview' || tab === 'reviews')) ? (
          <section aria-label="Run a code review">
            {!project.lastAudit ? (
              <div className="mb-4">
                <h2 className="text-base font-medium">Run the first code review</h2>
                <p className="mt-1 text-sm text-fg-2">
                  Export the place from Studio as .rbxlx, or choose your Rojo project folder.{' '}
                  <Link
                    href="/docs/exporting-your-place"
                    className="text-fg underline underline-offset-4"
                  >
                    How to export
                  </Link>
                </p>
              </div>
            ) : null}
            <UploadAudit projectId={project.id} />
          </section>
        ) : null}
        {tab === 'overview' ? <Overview project={project} /> : null}
        {tab === 'insights' ? <ExperienceInsightsTab project={project} /> : null}
        {tab === 'reviews' ? (
          <>
            <Findings project={project} />
            <AuditHistory project={project} />
          </>
        ) : null}
        {tab === 'store' ? <MonetizationTable projects={[project]} /> : null}
        {tab === 'feedback' ? <FeedbackInbox project={project} /> : null}
        {tab === 'settings' ? (
          <>
            <ExperienceSettings project={project} />
            <GameProfilePanel project={project} />
            <Integrations project={project} />
          </>
        ) : null}
      </PageBody>
    </>
  );
}

/** Roblox's numbers, game health and ad readiness for this experience. */
function ExperienceInsightsTab({ project }: { project: ProjectDto }) {
  const { org, href } = useOrg();
  const params = useSearchParams();
  const router = useRouter();
  const releases = useReleases(org.id);
  const shipped = (releases.data ?? []).filter(
    (r) => r.releasedAt !== null && (r.projectId === null || r.projectId === project.id),
  );
  return (
    <div className="space-y-12">
      <MetricsOverview
        project={project}
        shipped={shipped}
        selected={params.get('metric')}
        onSelect={(metric) =>
          router.replace(`${href(`/experiences/${project.id}`)}?tab=insights&metric=${metric}`, {
            scroll: false,
          })
        }
      />
      <GameHealth project={project} />
      <AdReadiness project={project} />
    </div>
  );
}

function Overview({ project }: { project: ProjectDto }) {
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
            <Link href={href(`/experiences/${project.id}?tab=findings`)}>View all</Link>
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
                  : 'Run a code review to see findings.'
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
            Upload an export above to run the first audit.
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

function Integrations({ project }: { project: ProjectDto }) {
  const { org, href, can } = useOrg();
  const allowed = can('connection.read');
  const connections = useConnections(org.id, allowed);
  const linked = (connections.data?.items ?? []).filter(
    (c) => c.status !== 'REVOKED' && c.projectIds.includes(project.id),
  );
  const waiting = linked.some((c) => !c.lastVerifiedAt);
  const capabilities = useCapabilities(org.id, project.id, waiting);
  if (!allowed) {
    return <PermissionDeniedState action="view Roblox connections" />;
  }
  if (connections.isPending) {
    return <LoadingState />;
  }
  const manage = (
    <Button asChild variant="ghost" size="sm">
      <Link href={href('/integrations')}>Manage</Link>
    </Button>
  );
  if (linked.length === 0) {
    return (
      <EmptyState
        icon={Cable}
        title="No Roblox connection for this experience"
        action={
          <Button asChild size="sm">
            <Link href={href('/integrations')}>Go to Integrations</Link>
          </Button>
        }
      >
        Connect Roblox and link it to {project.name} to read its developer products, game passes and
        analytics. Audits work without a connection.
      </EmptyState>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel
        title="What Roblox allows"
        className="lg:col-span-2"
        description={
          waiting && !capabilities.data?.length
            ? 'Checking with Roblox…'
            : 'Read-only permissions this experience’s connections grant. Features that use them are rolling out; code reviews still use uploads.'
        }
        bodyClassName="py-1"
      >
        <CapabilityList statuses={capabilities.data ?? []} />
      </Panel>
      <Panel title="Connections" actions={manage}>
        <ul className="space-y-3">
          {linked.map((connection) => (
            <li key={connection.id} className="space-y-1">
              <p className="flex flex-wrap items-center gap-2 text-sm text-fg">
                {connection.label}
                {connection.isMock ? <DemoDataBadge label="Demo data" /> : null}
              </p>
              <ConnectionStatus status={connection.status} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
