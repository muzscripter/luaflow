'use client';

import { Bot, ListChecks, Sparkles } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { Skeleton } from '@/components/ui/misc';
import { DraftList, useTaskDrafts } from '@/components/work/task-drafts';
import { useAgentRuns, useAgents } from '@/lib/agents';
import { AgentCards } from './agent-cards';
import { RunList } from './run-list';
import { RunView } from './run-view';

/** Named helpers that read the studio on their own, from the templates in AgentCreator. */
export function SpecialistsPanel({
  onOpenRun,
  onOpenApprovals,
}: {
  onOpenRun: (id: string) => void;
  onOpenApprovals: () => void;
}) {
  const { org } = useOrg();
  const agents = useAgents(org.id);
  return (
    <QueryState query={agents} loading={<Skeleton className="h-48 w-full" />}>
      {({ items }) =>
        items.length === 0 ? (
          <EmptyState icon={Bot} title="No specialists yet">
            A specialist reads what you allow, on the schedule you pick, acting with your role and
            never more. Start with a studio watcher or an update guard.
          </EmptyState>
        ) : (
          <AgentCards agents={items} onOpenRun={onOpenRun} onOpenApprovals={onOpenApprovals} />
        )
      }
    </QueryState>
  );
}

/** Every run, from a chat answer or a specialist, with what it read and concluded. */
export function RunsPanel({
  runId,
  onOpenRun,
  onBack,
}: {
  runId: string | undefined;
  onOpenRun: (id: string) => void;
  onBack: () => void;
}) {
  const { org } = useOrg();
  const runs = useAgentRuns(org.id);
  if (runId) return <RunView runId={runId} onBack={onBack} />;
  return (
    <QueryState query={runs} loading={<Skeleton className="h-48 w-full" />}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState icon={Sparkles} title="No runs yet">
            Run a specialist, or ask your studio a question. Every run lists what it read and what
            it concluded.
          </EmptyState>
        ) : (
          <RunList runs={items} onOpen={onOpenRun} />
        )
      }
    </QueryState>
  );
}

/** Tasks Brain or an AI tool proposed, waiting for a person. */
export function ApprovalsPanel() {
  const { org, can } = useOrg();
  const drafts = useTaskDrafts(org.id);
  const pending = drafts.data ?? [];
  if (pending.length === 0) {
    return (
      <EmptyState icon={ListChecks} title="Nothing waiting for you">
        Tasks Brain or an AI tool proposes land here until someone who can create tasks accepts or
        dismisses them.
      </EmptyState>
    );
  }
  return (
    <CollapsiblePanel
      foldKey={`lf:proposals-folded:${org.id}:approvals`}
      title={
        <span className="inline-flex items-center gap-2">
          Proposed by AI
          <span className="text-fg-3 tabular-nums">{pending.length}</span>
        </span>
      }
      description={
        can('task.write')
          ? 'Accept a proposal to add it to the board as your task, or dismiss it. Minimize a card to keep the list short.'
          : 'Someone who can create tasks decides on these.'
      }
    >
      <DraftList items={pending} />
    </CollapsiblePanel>
  );
}
