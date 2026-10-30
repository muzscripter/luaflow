'use client';

import { Plus } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { FeatureHelp } from '@/components/app/feature-help';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { LibraryView } from '@/components/library/library-view';
import { AgentCreator } from '@/components/ops/agent-creator';
import { ApprovalsPanel, RunsPanel, SpecialistsPanel } from '@/components/ops/brain-ops-panels';
import { Conversations } from '@/components/ops/conversations';
import { ScheduledPanel } from '@/components/ops/scheduled-panel';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useTaskDrafts } from '@/components/work/task-drafts';
import { useAgents } from '@/lib/agents';
import { BRAIN_TABS, brainSearch, brainTab, type BrainTab } from '@/lib/brain-tabs';

/**
 * Brain: conversations at full height on Ask, and the specialists, runs, schedules and approvals
 * that used to live on Agents and approvals, one tab each.
 */
function Workspace() {
  const { org } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const agents = useAgents(org.id);
  const drafts = useTaskDrafts(org.id);
  const tab = brainTab(params.get('tab'));
  const view = params.get('c') ?? undefined;
  const runId = params.get('run') ?? undefined;
  const provider = agents.data?.provider;
  const pending = drafts.data?.length ?? 0;

  function go(next: BrainTab, extra: { run?: string; c?: string } = {}) {
    router.replace(`${pathname}${brainSearch(next, extra)}`, { scroll: false });
  }
  const openRun = (run: string) => go('runs', { run });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 sm:px-6">
        <h1 className="sr-only">Brain</h1>
        <SegmentedTabs
          label="Brain"
          tabs={BRAIN_TABS.map((option) => ({
            ...option,
            count: option.value === 'approvals' ? pending : null,
          }))}
          value={tab}
          onChange={(next) => go(next)}
        />
        <FeatureHelp
          help={{
            title: 'Brain',
            body: 'Ask about this studio and get plans to accept. Specialists check on a schedule; Runs shows what each one read. Nothing changes a game until a person approves it.',
            href: '/docs/agents',
          }}
        />
        <Link
          href="/docs/ai-tools"
          className="hidden text-xs text-fg-2 underline underline-offset-4 hover:text-fg sm:inline"
        >
          Learn more
        </Link>
      </div>
      {tab === 'library' ? (
        <LibraryView embedded />
      ) : tab === 'ask' ? (
        agents.isPending ? (
          <Skeleton className="m-6 h-96" />
        ) : provider === 'off' ? (
          <div className="mx-auto w-full max-w-2xl p-6">
            <AiUnavailable reason="server" />
          </div>
        ) : (
          <Conversations
            layout="page"
            view={view}
            demo={provider === 'mock'}
            onSelect={(next) => go('ask', next ? { c: next } : {})}
            onOpenRun={openRun}
          />
        )
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PageBody className="space-y-4">
            {provider === 'off' ? <AiUnavailable reason="server" /> : null}
            {tab === 'specialists' ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="max-w-xl text-sm text-fg-3">
                    Specialists read what you allow and propose work. A person approves every task
                    or plan before it exists.
                  </p>
                  <AgentCreator
                    onCreated={() => go('specialists')}
                    trigger={
                      <Button variant="primary" size="sm">
                        <Plus aria-hidden />
                        New specialist
                      </Button>
                    }
                  />
                </div>
                <SpecialistsPanel onOpenRun={openRun} onOpenApprovals={() => go('approvals')} />
              </>
            ) : null}
            {tab === 'runs' ? (
              <RunsPanel runId={runId} onOpenRun={openRun} onBack={() => go('runs')} />
            ) : null}
            {tab === 'monitoring' ? <ScheduledPanel /> : null}
            {tab === 'approvals' ? <ApprovalsPanel /> : null}
          </PageBody>
        </div>
      )}
    </div>
  );
}

export default function BrainPage() {
  return (
    <Suspense>
      <Workspace />
    </Suspense>
  );
}
