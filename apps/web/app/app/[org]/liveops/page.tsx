'use client';

import type { LiveOpsEventDto, TaskSummaryDto } from '@luaflow/contracts';
import { CalendarRange } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { CardGridSkeleton, QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { EventCalendar, NewEventDialog } from '@/components/work/liveops-parts';
import { ReleaseBar } from '@/components/work/release-parts';
import { useWorkLookups } from '@/components/work/task-parts';
import { cn } from '@/lib/cn';
import { eventWhen, eventWindow, useEvents } from '@/lib/liveops';
import { formatDay, useTasks } from '@/lib/work';

function EventRow({ event, tasks }: { event: LiveOpsEventDto; tasks: TaskSummaryDto[] }) {
  const { href } = useOrg();
  const lookups = useWorkLookups();
  const r = event.readiness;
  const when = eventWhen(event);
  return (
    <li className="border-b border-line last:border-b-0">
      <Link
        href={href(`/liveops/${event.id}`)}
        className="grid grid-cols-1 gap-3 px-4 py-4 hover:bg-surface-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_150px] md:items-center md:gap-6 sm:px-5"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-fg">{event.name}</p>
          <p className="mt-0.5 truncate text-xs text-fg-3">
            {lookups.projectName(event.project?.id ?? null) ?? 'Whole studio'}
            {', '}
            {eventWindow(event)}
          </p>
        </div>
        <div className="min-w-0">
          <ReleaseBar tasks={tasks} />
          <p className="mt-1.5 text-xs tabular-nums text-fg-3">
            {r.total === 0 ? (
              'No prep tasks yet'
            ) : (
              <>
                {r.done} of {r.total} done
                {r.blocked ? <span className="text-fg-3">{`, ${r.blocked} blocked`}</span> : null}
                {r.overdue ? <span className="text-warn">{`, ${r.overdue} overdue`}</span> : null}
              </>
            )}
            {event.nextDeadline ? `, next due ${formatDay(event.nextDeadline)}` : ''}
          </p>
        </div>
        <p
          className={cn(
            'text-xs md:text-right',
            event.phase === 'live'
              ? 'text-fg'
              : event.phase === 'ended'
                ? 'text-warn'
                : 'text-fg-2',
          )}
        >
          {event.phase === 'ended' ? 'Needs a review' : when}
          {event.owner ? <span className="block text-fg-3">{event.owner.displayName}</span> : null}
        </p>
      </Link>
    </li>
  );
}

export default function LiveOpsPage() {
  const { org, href } = useOrg();
  const router = useRouter();
  const events = useEvents(org.id);
  const tasks = useTasks(org.id);
  const byEvent = (id: string) => (tasks.data ?? []).filter((task) => task.eventId === id);

  return (
    <>
      <PageHeader
        title="LiveOps"
        help={{
          title: 'LiveOps',
          body: 'Events and seasons on one calendar, with the prep tasks that have to be done before they start.',
          href: '/docs/liveops',
        }}
        description="Events, sales and seasons on one calendar, each with its owner, prep tasks and readiness."
        actions={<NewEventDialog onCreated={(id) => router.push(href(`/liveops/${id}`))} />}
      />
      <PageBody className="space-y-8">
        <QueryState
          query={events}
          loading={
            <CardGridSkeleton cards={4} className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8" />
          }
        >
          {(items) => {
            if (items.length === 0) {
              return (
                <EmptyState
                  icon={CalendarRange}
                  title="No events planned"
                  action={
                    <NewEventDialog onCreated={(id) => router.push(href(`/liveops/${id}`))} />
                  }
                >
                  Add your next event with its dates and owner, then link the tasks it needs.
                  shipLua shows how ready it is and reminds you on the Overview before it starts.
                </EmptyState>
              );
            }
            const groups: [string, LiveOpsEventDto[]][] = [
              ['Live now', items.filter((e) => e.phase === 'live')],
              ['Upcoming', items.filter((e) => e.phase === 'upcoming')],
              ['Ended, waiting for a review', items.filter((e) => e.phase === 'ended').reverse()],
              ['Completed', items.filter((e) => e.phase === 'completed').reverse()],
              ['Canceled', items.filter((e) => e.phase === 'canceled').reverse()],
            ];
            return (
              <>
                <EventCalendar events={items} />
                {groups.map(([title, list]) =>
                  list.length === 0 ? null : (
                    <section key={title} aria-label={title}>
                      <h2 className="mb-2 text-sm font-medium text-fg-2">{title}</h2>
                      <ul className="overflow-hidden rounded-lg bg-surface hairline">
                        {list.map((event) => (
                          <EventRow key={event.id} event={event} tasks={byEvent(event.id)} />
                        ))}
                      </ul>
                    </section>
                  ),
                )}
                <p className="text-xs text-fg-3">
                  Times are in your timezone. shipLua plans events; it does not switch anything on
                  inside your game.
                </p>
              </>
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}
