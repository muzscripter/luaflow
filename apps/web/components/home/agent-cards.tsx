'use client';

import type { AgentRunDto, ProjectDto, ScheduledAgentDto } from '@luaflow/contracts';
import { CalendarClock, Loader2, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { RUN_STATUS_LABEL, SCHEDULE_LABEL } from '@/components/ops/labels';
import { StatusDot } from '@/components/ui/misc';
import { isActiveRun } from '@/lib/agents';
import { displayTitle, useConversations } from '@/lib/conversations';
import { formatDateTime, timeAgo } from '@/lib/format';
import { CardNote, Section, SectionLink } from './section';

/** Agents, scheduled checks and conversations on Home. */

const CONVERSATIONS_SHOWN = 4;

/** The member's latest conversations. Hidden until there is one. */
export function RecentConversations() {
  const { org, href } = useOrg();
  const list = useConversations(org.id, '');
  const items = (list.data ?? []).slice(0, CONVERSATIONS_SHOWN);
  if (items.length === 0) return null;
  return (
    <Section
      title="Recent conversations"
      action={<SectionLink href={href('/ai')}>All</SectionLink>}
    >
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={href(`/ai?c=${item.id}`)}
              className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
            >
              {item.answering ? (
                <Loader2
                  aria-label="Answering"
                  className="size-3.5 shrink-0 animate-spin text-fg-3"
                />
              ) : (
                <MessageSquare aria-hidden className="size-3.5 shrink-0 text-fg-3" />
              )}
              <span className="min-w-0 flex-1 truncate text-sm text-fg">{displayTitle(item)}</span>
              <time dateTime={item.lastMessageAt} className="shrink-0 text-xs text-fg-3">
                {timeAgo(item.lastMessageAt)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Agent runs still working, outside a conversation. Hidden when nothing is running. */
export function ActiveRuns({ runs }: { runs: AgentRunDto[] }) {
  const { href } = useOrg();
  if (runs.length === 0) return null;
  return (
    <Section title="Running now">
      <ul className="divide-y divide-line">
        {runs.slice(0, 4).map((run) => (
          <li key={run.id}>
            <Link
              href={href(`/operations?tab=runs&run=${run.id}`)}
              className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
            >
              <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-fg-3" />
              <span className="min-w-0 flex-1 truncate text-sm text-fg">
                {run.agent?.name ?? run.question ?? 'Question'}
              </span>
              <span className="shrink-0 text-xs text-fg-3">{RUN_STATUS_LABEL[run.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Runs still working outside a conversation (conversation runs show in the chat). */
export function activeAgentRuns(runs: AgentRunDto[] | undefined): AgentRunDto[] {
  return (runs ?? []).filter((run) => isActiveRun(run.status) && !run.conversationId);
}

/**
 * What keeps an eye on the studio: agents with a schedule, and which games have a code review.
 * Both come from stored records; nothing is watched that is not listed here.
 */
export function Watchers({
  scheduled,
  projects,
}: {
  scheduled: ScheduledAgentDto[];
  projects: ProjectDto[];
}) {
  const { href } = useOrg();
  return (
    <Section
      title="Agents on a schedule"
      action={<SectionLink href={href('/operations?tab=scheduled')}>Manage</SectionLink>}
    >
      {scheduled.length === 0 ? (
        <CardNote>
          Give an agent a schedule, such as a daily studio check, and it shows up here.
        </CardNote>
      ) : (
        <ul className="divide-y divide-line">
          {scheduled.map((item) => {
            const on = item.enabled && item.nextRunAt !== null;
            return (
              <li key={item.id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                <StatusDot tone={on ? 'ok' : 'idle'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-fg">{item.name}</span>
                  <span className="block truncate text-xs text-fg-3">
                    {item.project ? `${item.project.name} · ` : 'Whole studio · '}
                    {on ? SCHEDULE_LABEL[item.schedule] : 'Paused'}
                  </span>
                </span>
                {item.lastRun ? (
                  <span className="shrink-0 text-xs text-fg-3">
                    Last {timeAgo(item.lastRun.finishedAt ?? item.lastRun.createdAt)}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {projects.length > 0 ? (
        <div className="border-t border-line px-3 py-2.5">
          <p className="text-xs font-medium text-fg-3">Code review per game</p>
          <ul className="mt-1.5 space-y-1">
            {projects.map((project) => (
              <li key={project.id} className="flex items-center gap-2 text-[13px]">
                <Link
                  href={href(`/experiences/${project.id}/reviews`)}
                  className="min-w-0 flex-1 truncate text-fg-2 hover:text-fg"
                >
                  {project.name}
                </Link>
                <span className="shrink-0 text-xs text-fg-3">
                  {project.lastAudit?.finishedAt
                    ? `Checked ${timeAgo(project.lastAudit.finishedAt)}`
                    : 'Not reviewed'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Section>
  );
}

const UPCOMING_SHOWN = 4;

/** The next scheduled runs, soonest first. */
export function UpcomingRuns({ scheduled }: { scheduled: ScheduledAgentDto[] }) {
  const { href } = useOrg();
  const next = scheduled
    .filter((item) => item.enabled && item.nextRunAt)
    .sort((a, b) => (a.nextRunAt ?? '').localeCompare(b.nextRunAt ?? ''))
    .slice(0, UPCOMING_SHOWN);
  const now = Date.now();
  return (
    <Section
      title="Next scheduled runs"
      action={<SectionLink href={href('/operations?tab=scheduled')}>Scheduled</SectionLink>}
    >
      {next.length === 0 ? (
        <CardNote>Nothing is scheduled.</CardNote>
      ) : (
        <ul className="divide-y divide-line">
          {next.map((item) => {
            const at = item.nextRunAt ?? '';
            const due = new Date(at).getTime() <= now;
            return (
              <li key={item.id} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                <CalendarClock aria-hidden className="size-3.5 shrink-0 text-fg-3" />
                <span className="min-w-0 flex-1 truncate text-fg">{item.name}</span>
                <time
                  dateTime={at}
                  title={formatDateTime(at)}
                  className="shrink-0 text-xs text-fg-3 tabular-nums"
                >
                  {due ? 'Due now' : timeAgo(at, now)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
