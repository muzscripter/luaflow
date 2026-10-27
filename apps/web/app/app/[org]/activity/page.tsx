'use client';

import type { AuditLogEntry } from '@luaflow/contracts';
import { ScrollText } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState, PermissionDeniedState } from '@/components/states';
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
  'audit.run.completed': 'ran an audit',
  'audit.run.failed': 'ran an audit that failed',
  'finding.status_changed': 'changed a finding’s status',
  'work_log.settings_changed': 'changed their work log setting',
  'work_session.tasks_made': 'made tasks from their work log',
  'authz.denied': 'was denied an action',
};

export default function ActivityPage() {
  const { org, can } = useOrg();
  const allowed = can('audit_log.read');
  const activity = useActivity(org.id, allowed);
  const members = useMembers(org.id);
  const names = new Map((members.data ?? []).map((m) => [m.userId, m.displayName]));

  return (
    <>
      <PageHeader
        title="Activity"
        description="An append-only record of changes in this workspace. Entries cannot be edited or deleted."
      />
      <PageBody>
        {!allowed ? (
          <PermissionDeniedState action="view the activity log" />
        ) : (
          <QueryState query={activity}>
            {({ items }) =>
              items.length === 0 ? (
                <EmptyState icon={ScrollText} title="No activity yet" />
              ) : (
                <ol className="overflow-hidden rounded-lg bg-surface hairline">
                  {items.map((entry) => (
                    <Entry key={entry.id} entry={entry} actor={actorName(entry, names)} />
                  ))}
                </ol>
              )
            }
          </QueryState>
        )}
      </PageBody>
    </>
  );
}

function actorName(entry: AuditLogEntry, names: Map<string, string>) {
  if (entry.actorType === 'SYSTEM') {
    return 'ShipLua';
  }
  if (entry.actorType === 'AGENT') {
    return 'Agent';
  }
  return (entry.actorUserId && names.get(entry.actorUserId)) ?? 'A former member';
}

function Entry({ entry, actor }: { entry: AuditLogEntry; actor: string }) {
  const description = DESCRIBE[entry.action] ?? entry.action;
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
          'mt-1.5 size-1.5 shrink-0 rounded-full',
          entry.outcome === 'success' ? 'bg-fg-3' : 'bg-danger',
        )}
      />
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
