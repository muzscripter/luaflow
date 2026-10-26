'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { NextSteps } from '@/components/app/next-steps';
import { NoExperiences } from '@/components/app/no-experiences';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { PageSkeleton, QueryState } from '@/components/app/query-state';
import { RecentRuns } from '@/components/app/recent-runs';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { SEVERITIES, SeverityBadge, SeverityMeter } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { useMe, useProjects, useRecentRuns } from '@/lib/queries';

export default function OverviewPage() {
  const { org } = useOrg();
  const me = useMe();
  const projects = useProjects(org.id);
  const firstName = me.data?.user.displayName.split(' ')[0];
  return (
    <>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : 'Overview'}
        description={org.name}
      />
      <PageBody>
        <QueryState query={projects} loading={<PageSkeleton />}>
          {(items) =>
            items.length === 0 ? (
              <GettingStarted />
            ) : (
              <Dashboard projects={items.filter((p) => p.status === 'ACTIVE')} />
            )
          }
        </QueryState>
      </PageBody>
    </>
  );
}

function GettingStarted() {
  const steps = [
    { title: 'Create your workspace', done: true },
    { title: 'Add an experience', done: false },
    { title: 'Run your first audit', done: false },
    { title: 'Invite your team', done: false },
  ];
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      <NoExperiences />
      <Panel title="Getting started">
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex items-center gap-3 text-sm">
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-2xs',
                  step.done ? 'bg-fg text-bg' : 'text-fg-3 hairline',
                )}
              >
                {step.done ? <Check className="size-3" aria-hidden /> : index + 1}
              </span>
              <span className={step.done ? 'text-fg-3 line-through' : 'text-fg'}>{step.title}</span>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

function Dashboard({ projects }: { projects: ProjectDto[] }) {
  const { org, href } = useOrg();
  const runs = useRecentRuns(org.id);
  const totals = Object.fromEntries(
    SEVERITIES.map((s) => [s, projects.reduce((sum, p) => sum + p.openFindings[s], 0)]),
  ) as Record<(typeof SEVERITIES)[number], number>;
  const open = SEVERITIES.reduce((sum, s) => sum + totals[s], 0);
  const urgent = totals.CRITICAL + totals.HIGH;
  const audited = projects.filter((p) => p.lastAudit).length;
  // Most severe first: compare critical counts, then high, and so on.
  const ranked = [...projects].sort((a, b) => {
    for (const s of SEVERITIES) {
      const diff = b.openFindings[s] - a.openFindings[s];
      if (diff !== 0) {
        return diff;
      }
    }
    return a.name.localeCompare(b.name);
  });
  const month = Date.now() - 30 * 86_400_000;
  const recentCount = runs.data?.filter((r) => new Date(r.createdAt).getTime() > month).length;

  return (
    <div className="space-y-6">
      <NextSteps projects={projects} />
      <section
        aria-label="Summary"
        className="grid gap-px overflow-hidden rounded-lg bg-line hairline sm:grid-cols-2 lg:grid-cols-4"
      >
        <Stat label="Experiences" value={projects.length} detail={`${audited} audited`} />
        <Stat
          label="Open findings"
          value={open}
          detail={<SeverityMeter counts={totals} className="mt-1" />}
        />
        <Stat
          label="Critical and high"
          value={urgent}
          tone={urgent > 0 ? 'danger' : 'ok'}
          detail={urgent > 0 ? 'Fix these first' : 'Nothing urgent'}
        />
        <Stat
          label="Audits, last 30 days"
          value={recentCount ?? '—'}
          detail="Across all experiences"
        />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel
          title="Needs attention"
          bodyClassName="p-0"
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link href={href('/experiences')}>All experiences</Link>
            </Button>
          }
        >
          <ul className="divide-y divide-line">
            {ranked.slice(0, 6).map((project) => {
              const worst = SEVERITIES.find((s) => project.openFindings[s] > 0);
              const total = SEVERITIES.reduce((sum, s) => sum + project.openFindings[s], 0);
              return (
                <li
                  key={project.id}
                  className="relative flex items-center gap-4 px-4 py-3 hover:bg-surface-2"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={href(
                        `/experiences/${project.id}${project.lastAudit ? '?tab=findings' : ''}`,
                      )}
                      className="block truncate text-sm text-fg after:absolute after:inset-0"
                    >
                      {project.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-fg-3">
                      {project.lastAudit
                        ? `${total} open · audited ${project.lastAudit.finishedAt ? timeAgo(project.lastAudit.finishedAt) : ''}`
                        : 'Not audited yet'}
                    </p>
                  </div>
                  {worst ? (
                    <SeverityBadge severity={worst} />
                  ) : project.lastAudit ? (
                    <span className="text-xs text-ok">All clear</span>
                  ) : (
                    <ArrowRight className="size-4 text-fg-3" aria-hidden />
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Recent audits" bodyClassName="p-0">
          <QueryState query={runs} loading={<LoadingState />}>
            {(items) =>
              items.length === 0 ? (
                <p className="p-4 text-sm text-fg-3">No audits yet.</p>
              ) : (
                <RecentRuns runs={items.slice(0, 6)} projects={projects} />
              )
            }
          </QueryState>
        </Panel>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: number | string;
  detail?: React.ReactNode;
  tone?: 'danger' | 'ok';
}) {
  return (
    <div className="bg-surface p-4">
      <p className="text-xs text-fg-3">{label}</p>
      <p
        className={cn(
          'mt-1 text-3xl font-semibold tracking-[-0.03em]',
          tone === 'danger' && 'text-danger',
        )}
      >
        {value}
      </p>
      {detail ? <div className="mt-1 text-xs text-fg-3">{detail}</div> : null}
    </div>
  );
}
