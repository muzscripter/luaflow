'use client';

import type { ReleaseDto, TaskSummaryDto } from '@luaflow/contracts';
import { Rocket } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Skeleton } from '@/components/ui/misc';
import {
  NewReleaseDialog,
  ReleaseBar,
  ReleaseLegend,
  TargetDate,
} from '@/components/work/release-parts';
import { useWorkLookups } from '@/components/work/task-parts';
import { RELEASE_STATUS_LABEL, useReleases, useTasks } from '@/lib/work';

function ReleaseRow({ release, tasks }: { release: ReleaseDto; tasks: TaskSummaryDto[] }) {
  const { href } = useOrg();
  const lookups = useWorkLookups();
  const r = release.readiness;
  const experience = lookups.projectName(release.projectId);
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={href(`/updates/${release.id}`)}
        className="grid grid-cols-1 gap-3 px-4 py-4 hover:bg-surface-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_120px] md:items-center md:gap-6 sm:px-5"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-fg">{release.name}</p>
          <p className="mt-0.5 truncate text-xs text-fg-3">
            {experience ?? 'Whole studio'}
            {', '}
            <TargetDate release={release} />
          </p>
        </div>
        <div className="min-w-0">
          <ReleaseBar tasks={tasks} />
          <p className="mt-1.5 text-xs text-fg-3 tabular-nums">
            {r.total === 0
              ? 'No tasks yet'
              : `${r.done} of ${r.total} done${r.blocked ? `, ${r.blocked} blocked` : ''}${r.overdue ? `, ${r.overdue} overdue` : ''}`}
          </p>
        </div>
        <p className="text-xs text-fg-2 md:text-right">{RELEASE_STATUS_LABEL[release.status]}</p>
      </Link>
    </li>
  );
}

export default function ReleasesPage() {
  const { org, href } = useOrg();
  const router = useRouter();
  const releases = useReleases(org.id);
  const tasks = useTasks(org.id);
  const byRelease = (id: string) => (tasks.data ?? []).filter((task) => task.releaseId === id);

  return (
    <>
      <PageHeader
        title="Updates"
        help={{
          title: 'Updates',
          body: 'A named release with a date, made of the tasks that have to land with it.',
          href: '/docs/update-planner',
        }}
        description="Updates, event builds and milestones, each drawn as the tasks it is made of."
        actions={<NewReleaseDialog onCreated={(id) => router.push(href(`/updates/${id}`))} />}
      />
      <PageBody className="space-y-8">
        <QueryState query={releases} loading={<Skeleton className="h-64 w-full" />}>
          {(items) => {
            if (items.length === 0) {
              return (
                <EmptyState icon={Rocket} title="No updates planned">
                  Create your next update with a target date, then add tasks to it. ShipLua shows
                  how ready it is and what is holding it up.
                </EmptyState>
              );
            }
            const groups: [string, ReleaseDto[]][] = [
              [
                'Upcoming',
                items.filter((r) => r.status === 'PLANNED' || r.status === 'IN_PROGRESS'),
              ],
              ['Released', items.filter((r) => r.status === 'RELEASED').reverse()],
              ['Canceled', items.filter((r) => r.status === 'CANCELED')],
            ];
            return (
              <>
                <ReleaseLegend />
                {groups.map(([title, list]) =>
                  list.length === 0 ? null : (
                    <section key={title} aria-label={title}>
                      <h2 className="mb-2 text-sm font-medium text-fg-2">{title}</h2>
                      <ul className="overflow-hidden rounded-lg bg-surface hairline">
                        {list.map((release) => (
                          <ReleaseRow
                            key={release.id}
                            release={release}
                            tasks={byRelease(release.id)}
                          />
                        ))}
                      </ul>
                    </section>
                  ),
                )}
              </>
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}
