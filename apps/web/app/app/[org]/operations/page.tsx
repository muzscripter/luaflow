'use client';

import { Bot, ListChecks, Sparkles } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { AgentCards } from '@/components/ops/agent-cards';
import { AgentCreator } from '@/components/ops/agent-creator';
import { AskStudio } from '@/components/ops/ask-studio';
import { RunList } from '@/components/ops/run-list';
import { RunView } from '@/components/ops/run-view';
import { EmptyState, ErrorState } from '@/components/states';
import { Skeleton } from '@/components/ui/misc';
import { DraftList, useTaskDrafts } from '@/components/work/task-drafts';
import { useAgentRuns, useAgents } from '@/lib/agents';
import { cn } from '@/lib/cn';

const TABS = [
  { value: 'agents', label: 'Agents' },
  { value: 'runs', label: 'Runs' },
  { value: 'approvals', label: 'Approvals' },
  { value: 'ask', label: 'Ask' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function OperationsView() {
  const { org, can } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab: Tab = TABS.find((t) => t.value === params.get('tab'))?.value ?? 'agents';
  const runId = params.get('run') ?? undefined;
  const agents = useAgents(org.id);
  const runs = useAgentRuns(org.id);
  const drafts = useTaskDrafts(org.id);
  const provider = agents.data?.provider;
  const pending = drafts.data ?? [];

  function go(next: { tab?: Tab; run?: string | null }) {
    const search = new URLSearchParams(params.toString());
    if (next.tab) search.set('tab', next.tab);
    if (next.run === null) search.delete('run');
    else if (next.run) search.set('run', next.run);
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }
  const openRun = (id: string) => go({ tab: 'runs', run: id });

  return (
    <>
      <PageHeader
        title="AI Operations"
        description="Agents that read your studio and say what needs a person. They can propose tasks; nothing happens until someone approves it."
        actions={<AgentCreator onCreated={() => go({ tab: 'agents' })} />}
        meta={
          agents.data?.model && provider === 'anthropic' ? (
            <span className="font-mono">Runs on {agents.data.model}</span>
          ) : null
        }
      />
      <PageBody className="space-y-4">
        {provider === 'off' ? (
          <ErrorState title="AI operations are not set up on this server">
            An administrator needs to add an Anthropic API key. Tasks, releases and audits keep
            working without it.
          </ErrorState>
        ) : null}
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
                onClick={() => go({ tab: option.value, run: null })}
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
                <EmptyState
                  icon={Bot}
                  title="No agents yet"
                  action={can('agent.manage') ? <AgentCreator /> : undefined}
                >
                  An agent reads what you allow, on the schedule you pick, acting with your role and
                  never more. Start with a studio watcher or a release guard.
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
            <section className="rounded-lg bg-surface p-4 hairline">
              <p className="mb-3 text-xs text-fg-3">
                {can('task.write')
                  ? 'Accept a proposal to add it to the board as your task, or dismiss it.'
                  : 'Someone who can create tasks decides on these.'}
              </p>
              <DraftList items={pending} />
            </section>
          )
        ) : null}

        {tab === 'ask' ? (
          <div className="space-y-4">
            {can('agent.run.create') && provider !== 'off' ? (
              <AskStudio
                onStarted={openRun}
                demo={provider === 'mock'}
                model={provider === 'anthropic' ? (agents.data?.model ?? null) : null}
              />
            ) : null}
            {runs.data && runs.data.some((run) => run.trigger === 'QUESTION') ? (
              <section>
                <h2 className="mb-2 text-2xs font-medium text-fg-3">Earlier questions</h2>
                <RunList
                  runs={runs.data.filter((run) => run.trigger === 'QUESTION')}
                  onOpen={openRun}
                />
              </section>
            ) : null}
          </div>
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
