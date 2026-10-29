'use client';

import { AccessState } from '@/components/app/access-state';
import type { AuditLogEntry } from '@luaflow/contracts';
import { ScrollText, Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Input, Select } from '@/components/ui/field';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useActivity, useMembers } from '@/lib/queries';

const DESCRIBE: Record<string, string> = {
  'org.created': 'created the workspace',
  'org.updated': 'updated workspace settings',
  'org.invitation.created': 'invited a member',
  'org.invitation.revoked': 'revoked an invitation',
  'org.invitation.accepted': 'joined the workspace',
  'org.member.role_changed': 'changed a member’s role',
  'org.member.removed': 'removed a member',
  'org.member.left': 'left the workspace',
  'project.created': 'created an experience',
  'project.updated': 'updated an experience',
  'org.icon.updated': 'changed the studio icon',
  'org.icon.removed': 'removed the studio icon',
  'org.invite_link.created': 'created an invite link',
  'org.invite_link.revoked': 'revoked an invite link',
  'org.invite_link.accepted': 'joined with an invite link',
  'connection.created': 'connected a Roblox account',
  'connection.updated': 'updated a Roblox connection',
  'connection.revoked': 'disconnected a Roblox account',
  'connection.expired': 'saw a Roblox connection expire',
  'connection.project_linked': 'linked a Roblox connection to an experience',
  'connection.project_unlinked': 'unlinked a Roblox connection from an experience',
  'connection.oauth_failed': 'tried to connect Roblox, which failed',
  'studio.pairing_approved': 'signed in a Roblox Studio',
  'studio.pairing_denied': 'turned down a Roblox Studio sign-in',
  'studio.token_revoked': 'disconnected a Roblox Studio',
  'studio.switched': 'switched Roblox Studio to another experience',
  'audit.run.completed': 'ran a code review',
  'audit.run.failed': 'ran a code review that failed',
  'audit.ai_review_requested': 'asked for an AI code review',
  'studio.fix_requested': 'asked for AI fix suggestions in Studio',
  'studio.fix_applied': 'applied an AI fix in Studio',
  'studio.fix_dismissed': 'dismissed an AI fix in Studio',
  'task.deleted': 'deleted a task',
  'release.created': 'created an update',
  'release.updated': 'updated an update',
  'liveops_event.created': 'planned a LiveOps event',
  'liveops_event.updated': 'updated a LiveOps event',
  'liveops_event.deleted': 'deleted a LiveOps event',
  'liveops_event.reminded': 'sent a LiveOps reminder',
  'agent.created': 'created an agent',
  'agent.updated': 'updated an agent',
  'agent.deleted': 'deleted an agent',
  'agent_run.requested': 'started an agent run',
  'agent_run.finished': 'finished an agent run',
  'agent_tool.denied': 'was stopped from using an agent tool',
  'agent_token.created': 'created an AI tool token',
  'agent_token.revoked': 'revoked an AI tool token',
  'task_draft.created': 'proposed a task',
  'task_draft.accepted': 'accepted a proposed task',
  'task_draft.dismissed': 'dismissed a proposed task',
  'analytics.ingest_key.created': 'created an SDK key',
  'analytics.ingest_key.revoked': 'revoked an SDK key',
  'experiment.created': 'created an A/B test',
  'experiment.started': 'started an A/B test',
  'experiment.stopped': 'stopped an A/B test',
  'experiment.decided': 'picked an A/B test winner',
  'experiment.proposal_accepted': 'accepted an AI-drafted A/B test',
  'experiment.proposal_dismissed': 'dismissed an AI-drafted A/B test',
  'remote_config.created': 'created a remote config',
  'remote_config.updated': 'changed a remote config',
  'remote_config.rolled_back': 'rolled back a remote config',
  'segment.created': 'created a segment',
  'segment.updated': 'updated a segment',
  'billing.spend_limit_changed': 'changed the AI spending limit',
  'experience_candidate.accepted': 'added an experience from Studio',
  'experience_candidate.dismissed': 'dismissed an experience from Studio',
  'finding.status_changed': 'changed a finding’s status',
  'work_log.settings_changed': 'changed their work log setting',
  'work_session.tasks_made': 'made tasks from their work log',
  'authz.denied': 'was denied an action',
};

type Tab = 'all' | 'work' | 'games' | 'team' | 'connections' | 'ai' | 'problems';

/** Which tab an entry belongs to, from its action's prefix. Failed actions also show in Problems. */
const TAB_PREFIXES: Record<Exclude<Tab, 'all' | 'problems'>, string[]> = {
  work: ['task.', 'task_draft.', 'release.', 'liveops_event.', 'work_session.', 'work_log.'],
  games: [
    'project.',
    'experience_candidate.',
    'audit.',
    'finding.',
    'experiment.',
    'remote_config.',
    'segment.',
    'analytics.',
  ],
  team: ['org.'],
  connections: ['connection.', 'studio.'],
  ai: ['agent.', 'agent_run.', 'agent_tool.', 'agent_token.', 'billing.'],
};

function inTab(entry: AuditLogEntry, tab: Tab): boolean {
  if (tab === 'all') return true;
  if (tab === 'problems') return entry.outcome !== 'success' || entry.action === 'authz.denied';
  return TAB_PREFIXES[tab].some((prefix) => entry.action.startsWith(prefix));
}

const TAB_LABELS: { value: Tab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'work', label: 'Tasks and updates' },
  { value: 'games', label: 'Games' },
  { value: 'team', label: 'Team' },
  { value: 'connections', label: 'Roblox and Studio' },
  { value: 'ai', label: 'Agents' },
  { value: 'problems', label: 'Failed or denied' },
];

const dayHeading = new Intl.DateTimeFormat('en', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return dayHeading.format(date);
}

export default function ActivityPage() {
  const { org, can } = useOrg();
  const allowed = can('audit_log.read');
  const activity = useActivity(org.id, allowed);
  const members = useMembers(org.id);
  const names = new Map((members.data ?? []).map((m) => [m.userId, m.displayName]));
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = TAB_LABELS.find((t) => t.value === params.get('tab'))?.value ?? 'all';
  const person = params.get('person') ?? 'everyone';
  const [search, setSearch] = useState('');
  // Filters live in the URL so a filtered view can be shared or reloaded.
  const setParam = (key: string, value: string, empty: string) => {
    const next = new URLSearchParams(params.toString());
    if (value === empty) next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <>
      <PageHeader
        title="Team activity"
        help={{
          title: 'Team activity',
          body: 'An append-only record of what changed in this studio. It is not the same as the system log.',
          href: '/docs/data-handling',
        }}
        description="Everything that changed in this studio, newest first. Entries can't be edited or deleted."
      />
      <PageBody>
        {!allowed ? (
          <AccessState reason="role" action="view the activity log" />
        ) : (
          <QueryState query={activity}>
            {({ items }) => {
              const filtered = items.filter((entry) => {
                if (!inTab(entry, tab)) return false;
                if (person === 'agents' && entry.actorType === 'USER') return false;
                if (person !== 'everyone' && person !== 'agents' && entry.actorUserId !== person)
                  return false;
                if (!search.trim()) return true;
                const text = `${actorName(entry, names)} ${describe(entry)} ${entry.action}`;
                return text.toLowerCase().includes(search.trim().toLowerCase());
              });
              const counts = new Map(
                TAB_LABELS.map((t) => [t.value, items.filter((e) => inTab(e, t.value)).length]),
              );
              const days: { label: string; entries: AuditLogEntry[] }[] = [];
              for (const entry of filtered) {
                const label = dayLabel(entry.createdAt);
                const last = days.at(-1);
                if (last?.label === label) last.entries.push(entry);
                else days.push({ label, entries: [entry] });
              }
              return (
                <div className="space-y-4">
                  <SegmentedTabs
                    label="Kind of activity"
                    tabs={TAB_LABELS.map((t) => ({
                      ...t,
                      count: t.value === 'all' ? null : (counts.get(t.value) ?? 0) || null,
                    }))}
                    value={tab}
                    onChange={(value) => setParam('tab', value, 'all')}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="relative min-w-56 flex-1 sm:max-w-xs">
                      <span className="sr-only">Search activity</span>
                      <Search
                        aria-hidden
                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
                      />
                      <Input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search activity"
                        className="h-8 pl-8 text-[13px]"
                      />
                    </label>
                    <Select
                      aria-label="Who"
                      value={person}
                      onChange={(event) => setParam('person', event.target.value, 'everyone')}
                      className="w-48 [&_.field-select]:h-8 [&_.field-select]:text-[13px]"
                    >
                      <option value="everyone">Everyone</option>
                      <option value="agents">Agents and shipLua</option>
                      {(members.data ?? []).map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.displayName}
                        </option>
                      ))}
                    </Select>
                    <span className="ml-auto text-xs text-fg-3">
                      {filtered.length === items.length
                        ? `${items.length} entries`
                        : `${filtered.length} of ${items.length} entries`}
                    </span>
                  </div>
                  {items.length === 0 ? (
                    <EmptyState icon={ScrollText} title="No activity yet">
                      Changes to tasks, games, the team and connections show up here.
                    </EmptyState>
                  ) : filtered.length === 0 ? (
                    <EmptyState icon={ScrollText} title="Nothing matches these filters">
                      Try another tab, or clear the search.
                    </EmptyState>
                  ) : (
                    days.map((day) => (
                      <section key={day.label} aria-label={day.label}>
                        <h2 className="mb-2 px-1 text-xs font-medium text-fg-3">{day.label}</h2>
                        <ol className="overflow-hidden rounded-xl bg-surface hairline shadow-panel">
                          {day.entries.map((entry) => (
                            <Entry key={entry.id} entry={entry} actor={actorName(entry, names)} />
                          ))}
                        </ol>
                      </section>
                    ))
                  )}
                </div>
              );
            }}
          </QueryState>
        )}
      </PageBody>
    </>
  );
}

function describe(entry: AuditLogEntry): string {
  return DESCRIBE[entry.action] ?? entry.action.replaceAll(/[._]/g, ' ');
}

function actorName(entry: AuditLogEntry, names: Map<string, string>) {
  if (entry.actorType === 'SYSTEM') {
    return 'shipLua';
  }
  if (entry.actorType === 'AGENT') {
    return 'Agent';
  }
  return (entry.actorUserId && names.get(entry.actorUserId)) ?? 'A former member';
}

function Entry({ entry, actor }: { entry: AuditLogEntry; actor: string }) {
  const description = describe(entry);
  const meta = entry.metadata ?? {};
  const lower = (value: unknown) =>
    typeof value === 'string' ? value.toLowerCase().replaceAll('_', ' ') : null;
  const detail = [
    lower(meta.to) && `to ${lower(meta.to)}`,
    lower(meta.toRole) && `${lower(meta.fromRole)} → ${lower(meta.toRole)}`,
    !meta.toRole && lower(meta.role) && `as ${lower(meta.role)}`,
    typeof meta.findings === 'number' && `${meta.findings} findings`,
    typeof meta.opened === 'number' && meta.opened > 0 && `${meta.opened} new`,
    typeof meta.resolved === 'number' && meta.resolved > 0 && `${meta.resolved} resolved`,
    lower(meta.reason) && `reason: ${lower(meta.reason)}`,
  ].filter((part): part is string => typeof part === 'string');
  return (
    <li className="flex gap-3 border-b border-line px-4 py-3 last:border-b-0">
      <span
        aria-hidden
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full text-2xs font-medium',
          entry.outcome === 'success'
            ? entry.actorType === 'USER'
              ? 'bg-surface-3 text-fg-2'
              : 'bg-brand/15 text-accent'
            : 'bg-danger/15 text-danger',
        )}
      >
        {actor.slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-fg-2">
          <span className="text-fg">{actor}</span> {description}
          {detail.length > 0 ? <span className="text-fg-3"> · {detail.join(' · ')}</span> : null}
        </p>
        <p className="mt-0.5 font-mono text-2xs text-fg-3">
          {entry.action}
          {entry.ipAddress ? ` · ${entry.ipAddress}` : ''}
        </p>
      </div>
      <time
        dateTime={entry.createdAt}
        title={formatDateTime(entry.createdAt)}
        className="shrink-0 text-xs text-fg-3"
      >
        {timeAgo(entry.createdAt)}
      </time>
    </li>
  );
}
