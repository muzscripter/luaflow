'use client';

import { Bot, ListChecks, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { AgentCards } from '@/components/ops/agent-cards';
import { AgentCreator } from '@/components/ops/agent-creator';
import { RunList } from '@/components/ops/run-list';
import { RunView } from '@/components/ops/run-view';
import { ScheduledPanel } from '@/components/ops/scheduled-panel';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { Skeleton } from '@/components/ui/misc';
import { DraftList, useTaskDrafts } from '@/components/work/task-drafts';
import { useAgentRuns, useAgents } from '@/lib/agents';
import { cn } from '@/lib/cn';

const TABS = [
  { value: 'agents', label: 'Agents' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'runs', label: 'Runs' },
  { value: 'approvals', label: 'Approvals' },
  { value: 'chat', label: 'Assistant' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function OperationsView() {
  const { org, can, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // Old links to the Ask tab open the assistant.
  const raw = params.get('tab');
  const requested = raw === 'ask' ? 'chat' : raw;
  const tab: Tab = TABS.find((t) => t.value === requested)?.value ?? 'agents';
  const runId = params.get('run') ?? undefined;
  const chat = params.get('c') ?? undefined;
  const agents = useAgents(org.id);
  const runs = useAgentRuns(org.id);
  const drafts = useTaskDrafts(org.id);
  const provider = agents.data?.provider;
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
        title="Agents and approvals"
        description={
          <>
            Agents and an assistant that read your studio and say what needs a person. They can
            propose tasks and plans; nothing happens until someone approves it.{' '}
            <LearnMore href="/docs/agents" />
          </>
        }
        help={{
          title: 'Agents and approvals',
          body: 'Agents read what you allow and propose changes. A person approves every task or plan before it exists. Scheduled runs live on the Scheduled tab.',
          href: '/docs/agents',
        }}
        actions={<AgentCreator onCreated={() => go({ tab: 'agents' })} />}
      />
      <PageBody className="space-y-4">
        {provider === 'off' ? <AiUnavailable reason="server" /> : null}
        <div
          role="tablist"
          aria-label="Section"
          className="inline-flex h-9 rounded-md bg-bg-subtle p-0.5 hairline"
        >
          {TABS.map((option) => {
            const count =
              option.value === 'approvals' && pending.length > 0 ? pending.length : null;
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={tab === option.value}
                onClick={() => go({ tab: option.value, run: null, c: null })}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-[5px] px-3 text-sm text-fg-3 hover:text-fg',
                  tab === option.value && 'bg-surface-3 text-fg',
                )}
              >
                {option.label}
                {count ? (
                  <span className="rounded-sm bg-accent/[0.15] px-1 font-mono text-2xs text-fg tabular-nums">
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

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
                  onOpenApprovals={() => go({ tab: 'approvals' })}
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

        {tab === 'approvals' ? (
          pending.length === 0 ? (
            <EmptyState icon={ListChecks} title="Nothing waiting for you">
              Tasks an agent or an AI tool proposes land here until someone who can create tasks
              accepts or dismisses them.
            </EmptyState>
          ) : (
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
