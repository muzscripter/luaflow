'use client';

import type { ApprovalItemDto, ApprovalTrailEntryDto } from '@luaflow/contracts';
import { ArrowLeft, ShieldCheck, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Skeleton, Tag } from '@/components/ui/misc';
import { DraftList } from '@/components/work/task-drafts';
import { requirementWords, useApprovalTrail } from '@/lib/approvals';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';

/**
 * One proposal opened from the inbox: what approving would change (the same diff and plan cards
 * as everywhere else), what the policy says it needs, and its audit trail.
 */
export function ApprovalDetail({ item, onBack }: { item: ApprovalItemDto; onBack: () => void }) {
  const { org, href, can } = useOrg();
  const { draft } = item;
  const needs = requirementWords(item.requires).filter((need) => need.risk !== 'approval');
  return (
    <article className="mx-auto max-w-2xl px-4 py-6 sm:px-8 lg:py-10">
      <Button size="sm" variant="ghost" onClick={onBack} className="mb-4 lg:hidden">
        <ArrowLeft aria-hidden />
        Inbox
      </Button>
      <p className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
        <RiskTag risk={item.risk} />
        {draft.status === 'PENDING' ? 'Waiting for a person' : null}
      </p>
      <div className="mt-4">
        <DraftList items={[draft]} confirmDecisions />
      </div>
      <section aria-labelledby="approval-needs" className="mt-6">
        <h3 id="approval-needs" className="text-xs font-medium text-fg-2">
          What approving does
        </h3>
        <ul className="mt-2 space-y-1 text-sm text-fg-2">
          {needs.map((need) => (
            <li key={need.label} className="flex items-center gap-2">
              <span aria-hidden className="size-1 rounded-full bg-fg-4" />
              {need.label}
            </li>
          ))}
          <li className="flex items-center gap-2">
            <ShieldCheck aria-hidden className="size-3.5 text-ok" />
            Only a person can approve or reject this. Agents never can.
          </li>
        </ul>
        {draft.status === 'PENDING' && !can('agent.approval.decide.development') ? (
          <p className="mt-2 text-xs text-fg-3">Someone who can create tasks decides on this.</p>
        ) : null}
        {draft.agentRunId ? (
          <Link
            href={href(`/operations?tab=runs&run=${draft.agentRunId}`)}
            className="mt-2 inline-block text-xs text-fg-2 underline-offset-2 hover:underline"
          >
            See what the agent read
          </Link>
        ) : null}
      </section>
      <AuditTrail orgId={org.id} draftId={draft.id} />
    </article>
  );
}

export function RiskTag({ risk }: { risk: ApprovalItemDto['risk'] }) {
  return risk === 'approval' ? (
    <Tag className="text-warn">
      <TriangleAlert aria-hidden className="size-3" />
      Touches a live game, money or players
    </Tag>
  ) : (
    <Tag>Changes shipLua only</Tag>
  );
}

const EVENT_TEXT: Record<ApprovalTrailEntryDto['event'], string> = {
  proposed: 'Proposed',
  approved: 'Approved',
  rejected: 'Rejected',
};

function viaText(entry: ApprovalTrailEntryDto): string {
  if (entry.event === 'proposed') {
    return entry.via === 'agent'
      ? ` by a shipLua agent acting for ${entry.actor}`
      : ` by ${entry.actor}’s AI tool`;
  }
  return entry.via === 'always_allow'
    ? ` for ${entry.actor} by their “Always allow” setting`
    : ` by ${entry.actor}`;
}

function AuditTrail({ orgId, draftId }: { orgId: string; draftId: string }) {
  const trail = useApprovalTrail(orgId, draftId);
  return (
    <section aria-labelledby="approval-trail" className="mt-6">
      <h3 id="approval-trail" className="text-xs font-medium text-fg-2">
        Audit trail
      </h3>
      {trail.isPending ? (
        <Skeleton className="mt-2 h-12 w-full" />
      ) : trail.isError ? (
        <p className="mt-2 text-xs text-fg-3">The audit trail did not load. Try again.</p>
      ) : (
        <ol className="mt-2 space-y-2 border-l border-line pl-3">
          {trail.data.items.map((entry) => (
            <li key={entry.id} className="relative text-sm text-fg-2">
              <span
                aria-hidden
                className={cn(
                  'absolute top-2 -left-[15.5px] size-1.5 rounded-full',
                  entry.event === 'approved'
                    ? 'bg-ok'
                    : entry.event === 'rejected'
                      ? 'bg-danger'
                      : 'bg-fg-4',
                )}
              />
              <span className="text-fg">{EVENT_TEXT[entry.event]}</span>
              {viaText(entry)}
              <time dateTime={entry.at} className="block text-2xs text-fg-3">
                {formatDateTime(entry.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
