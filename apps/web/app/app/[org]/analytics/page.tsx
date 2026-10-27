'use client';

import type { HealthOverviewDto, ProjectDto, ReleaseDto } from '@luaflow/contracts';
import { BarChart3, Boxes, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { CategoryBars, FindingsPerAudit } from '@/components/app/guardian-charts';
import { HealthChart, type ChartMarker } from '@/components/app/health-chart';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { PageSkeleton, QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { severityLabel, SEVERITIES } from '@/components/ui/severity';
import { formatNumber, plural, timeAgo } from '@/lib/format';
import { useGuardianTrend, useHealth, useProjects } from '@/lib/queries';
import { useReleases } from '@/lib/work';

export default function AnalyticsPage() {
  // useSearchParams needs a Suspense boundary for the static shell.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AnalyticsRoute />
    </Suspense>
  );
}

function AnalyticsRoute() {
  const { org, href } = useOrg();
  const projects = useProjects(org.id);
  return (
    <QueryState query={projects} loading={<PageSkeleton />}>
      {(items) => {
        const active = items.filter((p) => p.status === 'ACTIVE');
        return active.length === 0 ? (
          <>
            <PageHeader title="Analytics" description={DESCRIPTION} />
            <PageBody>
              <EmptyState
                icon={Boxes}
                title="Add an experience first"
                action={
                  <Button asChild size="sm">
                    <Link href={href('/experiences')}>Add an experience</Link>
                  </Button>
                }
              >
                Health numbers and Guardian trends belong to one experience. Link a Roblox
                experience to see them here.
              </EmptyState>
            </PageBody>
          </>
        ) : (
          <Analytics projects={active} />
        );
      }}
    </QueryState>
  );
}

const DESCRIPTION =
  'Crashes, memory, server speed and Guardian results for one experience, with your releases marked on the same days.';

function Analytics({ projects }: { projects: ProjectDto[] }) {
  const { org, href } = useOrg();
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get('experience');
  const project = projects.find((p) => p.id === requested) ?? projects[0];
  const releases = useReleases(org.id);
  if (!project) return null;
  const select = (
    <Select
      aria-label="Experience"
      value={project.id}
      onChange={(event) => router.replace(`${href('/analytics')}?experience=${event.target.value}`)}
      className="w-full sm:w-56"
    >
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </Select>
  );
  const shipped = (releases.data ?? []).filter(
    (r) => r.releasedAt !== null && (r.projectId === null || r.projectId === project.id),
  );
  return (
    <>
      <PageHeader
        title="Analytics"
        description={DESCRIPTION}
        actions={projects.length > 1 ? select : null}
      />
      <PageBody className="space-y-10">
        <HealthSection project={project} shipped={shipped} />
        <GuardianSection project={project} />
        <NotFromRoblox />
      </PageBody>
    </>
  );
}

/** A titled block, a heading on a rule, like the briefing. */
function Section({
  title,
  note,
  aside,
  children,
}: {
  title: string;
  note?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
          {note ? <p className="mt-0.5 text-xs text-fg-3">{note}</p> : null}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** Releases shipped on a chart day, matched by the chart's MM-DD labels. */
function markersFor(labels: string[], shipped: ReleaseDto[], year: number): ChartMarker[] {
  const markers: ChartMarker[] = [];
  for (const release of shipped) {
    if (!release.releasedAt) continue;
    const date = new Date(release.releasedAt);
    if (date.getUTCFullYear() < year - 1) continue;
    const index = labels.indexOf(release.releasedAt.slice(5, 10));
    if (index >= 0 && !markers.some((m) => m.index === index)) {
      markers.push({ index, label: release.name });
    }
  }
  return markers;
}

function HealthSection({ project, shipped }: { project: ProjectDto; shipped: ReleaseDto[] }) {
  const { org, href } = useOrg();
  const health = useHealth(org.id, project.id);
  const healthTab = href(`/experiences/${project.id}?tab=health`);
  return (
    <QueryState query={health} permission="view game health">
      {(data: HealthOverviewDto) => {
        const report = data.report;
        const usable = report?.status === 'SUCCEEDED' && report.charts.length > 0;
        const aside = usable ? (
          <span className="flex items-center gap-2 text-xs text-fg-3">
            {report.isMock ? <DemoDataBadge label="Sample numbers" /> : null}
            Read {timeAgo(report.createdAt)}
            <Link href={healthTab} className="text-fg-2 underline underline-offset-4">
              Refresh on the Health tab
            </Link>
          </span>
        ) : null;
        return (
          <Section
            title={`${project.name}: game health, last 14 days`}
            note="Daily values from Roblox's analytics. Dashed lines mark the day a release shipped."
            aside={aside}
          >
            {usable ? (
              <div className="grid gap-3 md:grid-cols-2">
                {report.charts.map((chart) => (
                  <HealthChart
                    key={chart.id}
                    chart={chart}
                    markers={markersFor(
                      chart.points.map((p) => p.label),
                      shipped,
                      new Date(report.createdAt).getUTCFullYear(),
                    )}
                  />
                ))}
              </div>
            ) : (
              <p className="border-t border-line py-4 text-sm text-fg-2">
                {data.availability.state === 'ready'
                  ? report?.status === 'FAILED'
                    ? `The last read failed: ${report.errorMessage ?? 'unknown error'}.`
                    : report
                      ? 'Roblox is being read now.'
                      : 'No health report yet.'
                  : data.availability.detail}{' '}
                <Link href={healthTab} className="text-fg underline underline-offset-4">
                  Open the Health tab
                </Link>
              </p>
            )}
          </Section>
        );
      }}
    </QueryState>
  );
}

function GuardianSection({ project }: { project: ProjectDto }) {
  const { org, href } = useOrg();
  const trend = useGuardianTrend(org.id, project.id);
  return (
    <QueryState query={trend} permission="view Guardian results">
      {(data) => {
        const open = SEVERITIES.reduce((sum, s) => sum + (data.openBySeverity[s] ?? 0), 0);
        const worst = SEVERITIES.find((s) => (data.openBySeverity[s] ?? 0) > 0);
        const latest = data.runs.at(-1);
        return (
          <Section
            title="Guardian"
            note={
              latest
                ? `Last audit ${timeAgo(latest.createdAt)} found ${plural(latest.total, 'finding')}${
                    latest.scriptCount !== null ? ` in ${plural(latest.scriptCount, 'script')}` : ''
                  }. ${formatNumber(open)} open now${
                    worst ? `, highest ${severityLabel(worst).toLowerCase()}` : ''
                  }.`
                : 'Findings per audit and what is still open.'
            }
            aside={
              <Link
                href={href(`/experiences/${project.id}?tab=findings`)}
                className="text-xs text-fg-3 hover:text-fg"
              >
                Open findings
              </Link>
            }
          >
            {data.runs.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No finished audit yet">
                Upload an export of this experience, or audit it from the Studio plugin, and the
                trend starts here.
              </EmptyState>
            ) : (
              <div className="grid gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <FindingsPerAudit runs={data.runs} />
                <CategoryBars
                  title="Open findings by category"
                  note="Open and acknowledged findings, counted now."
                  rows={data.openByCategory}
                />
              </div>
            )}
          </Section>
        );
      }}
    </QueryState>
  );
}

function NotFromRoblox() {
  return (
    <Section title="Not shown here, on purpose">
      <div className="flex gap-3 border-t border-line py-4 text-sm text-fg-2">
        <BarChart3 className="mt-0.5 size-4 shrink-0 text-fg-3" aria-hidden />
        <p className="max-w-2xl">
          Roblox&apos;s API does not give out retention, revenue by product or in-game player
          feedback, so ShipLua does not draw them. They are in the Creator Hub, and nothing here is
          estimated to fill the gap. The numbers above are the ones Roblox reports: crashes, memory,
          server frame rate and peak players.
        </p>
      </div>
    </Section>
  );
}
