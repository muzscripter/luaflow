'use client';

import { Bot, ListChecks, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { AgentCards } from '@/components/ops/agent-cards';
import { AgentCreator } from '@/components/ops/agent-creator';
import { RunList } from '@/components/ops/run-list';
import { RunView } from '@/components/ops/run-view';
import { ScheduledPanel } from '@/components/ops/scheduled-panel';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useTaskDrafts } from '@/components/work/task-drafts';
import { useAgentRuns, useAgents } from '@/lib/agents';
import { useHostedAiBlocked } from '@/lib/ai-access';

const TABS = [
  { value: 'agents', label: 'Agents' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'runs', label: 'Runs' },
  { value: 'chat', label: 'Chat' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function OperationsView() {
  const { org, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // Old links to the Ask tab open the assistant.
  const raw = params.get('tab');
  // Approvals moved to the Inbox; old links land there.
  useEffect(() => {
    if (raw === 'approvals') router.replace(href('/inbox'));
  }, [raw]);
  const requested = raw === 'ask' ? 'chat' : raw;
  const tab: Tab = TABS.find((t) => t.value === requested)?.value ?? 'agents';
  const runId = params.get('run') ?? undefined;
  const chat = params.get('c') ?? undefined;
  const agents = useAgents(org.id);
  const runs = useAgentRuns(org.id);
  const drafts = useTaskDrafts(org.id);
  const provider = agents.data?.provider;
  const hostedAiBlocked = useHostedAiBlocked(org.id);
  const pending = drafts.data ?? [];

  function go(next: { tab?: Tab; run?: string | null; c?: string | null }) {
    const search = new URLSearchParams(params.toString());
    if (next.tab) search.set('tab', next.tab);
    if (next.run === null) search.delete('run');
    else if (next.run) search.set('run', next.run);
    if (next.c === null) search.delete('c');
    else if (next.c) search.set('c', next.c);
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }
  const openRun = (id: string) => go({ tab: 'runs', run: id });

  return (
    <>
      <PageHeader
        title="Approvals and runs"
        description={
          <>
            Agents and an assistant that read your studio and say what needs a person. They can
            propose tasks and plans; nothing happens until someone approves it.
          </>
        }
        help={{
          title: 'Approvals and runs',
          body: 'Agents read what you allow and propose changes. A person approves every task or plan in the Inbox before it exists. Scheduled runs live on the Scheduled tab.',
          href: '/docs/agents',
        }}
        actions={
          <>
            <Button asChild size="sm" variant="secondary">
              <Link href={href('/inbox')}>
                <ListChecks aria-hidden />
                Approvals{pending.length > 0 ? ` (${pending.length})` : ''}
              </Link>
            </Button>
            <AgentCreator onCreated={() => go({ tab: 'agents' })} />
          </>
        }
      />
      <PageBody className="space-y-4">
        {provider === 'off' ? (
          <AiUnavailable reason="server" />
        ) : hostedAiBlocked ? (
          <AiUnavailable reason="plan" message={hostedAiBlocked} />
        ) : null}
        <SegmentedTabs
          tabs={TABS}
          value={tab}
          onChange={(next) => go({ tab: next, run: null, c: null })}
        />

        {tab === 'agents' ? (
          <QueryState query={agents} loading={<Skeleton className="h-48 w-full" />}>
            {({ items }) =>
              items.length === 0 ? (
                <EmptyState icon={Bot} title="No agents yet">
                  An agent reads what you allow, on the schedule you pick, acting with your role and
                  never more. Start with a studio watcher or an update guard.
                </EmptyState>
              ) : (
                <AgentCards
                  agents={items}
                  onOpenRun={openRun}
                  onOpenApprovals={() => router.push(href('/inbox'))}
                />
              )
            }
          </QueryState>
        ) : null}

        {tab === 'scheduled' ? <ScheduledPanel /> : null}

        {tab === 'runs' ? (
          runId ? (
            <RunView runId={runId} onBack={() => go({ run: null })} />
          ) : (
            <QueryState query={runs} loading={<Skeleton className="h-48 w-full" />}>
              {(items) =>
                items.length === 0 ? (
                  <EmptyState icon={Sparkles} title="No runs yet">
                    Run an agent, or ask your studio a question. Every run lists what it read and
                    what it concluded.
                  </EmptyState>
                ) : (
                  <RunList runs={items} onOpen={openRun} />
                )
              }
            </QueryState>
          )
        ) : null}

        {tab === 'chat' && provider !== 'off' ? (
          <EmptyState
            icon={Sparkles}
            title="The assistant has its own workspace now"
            action={
              <Button asChild size="sm">
                <Link href={href(chat ? `/ai?c=${chat}` : '/ai')}>Open the AI workspace</Link>
              </Button>
            }
          >
            Your conversations, with the sources each answer read and the plans it proposed.
          </EmptyState>
        ) : null}
      </PageBody>
    </>
  );
}

export default function OperationsPage() {
  return (
    <Suspense>
      <OperationsView />
    </Suspense>
  );
}
