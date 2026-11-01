'use client';

import type { TeamAgentDto } from '@luaflow/contracts';
import { ArrowLeft, OctagonX } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { AgentChatPane } from '@/components/agents/agent-chat-pane';
import { AgentsSidebar } from '@/components/agents/agents-sidebar';
import { NewAgentDialog } from '@/components/agents/new-agent-dialog';
import { OnSwitch } from '@/components/agents/on-switch';
import { TeamView } from '@/components/agents/team-view';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { parsePanes, useAgentTeam, useAgentTeamMutations, withPane } from '@/lib/agent-team';
import { useAgents } from '@/lib/agents';
import { cn } from '@/lib/cn';
import { useAiModels } from '@/lib/conversations';

/** The Agents page: the team, chats with up to four Agents side by side, and Stop all. */
function AgentsPage() {
  const { org, csrfToken, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();
  const team = useAgentTeam(org.id);
  const provider = useAgents(org.id).data?.provider;
  const models = useAiModels(org.id).data;
  // The server runs AI but this plan includes no hosted model (Individual without beta access).
  const noHostedAi = !!models && models.provider !== 'off' && models.models.length === 0;
  const mutations = useAgentTeamMutations(org.id, csrfToken);
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState<Record<string, string>>({});

  const byId = useMemo(
    () => new Map((team.data?.agents ?? []).map((agent) => [agent.id, agent] as const)),
    [team.data],
  );
  const panes = parsePanes(params.get('chats'), new Set(byId.keys()));

  function show(next: string[]) {
    router.replace(next.length ? `${pathname}?chats=${next.join(',')}` : pathname, {
      scroll: false,
    });
  }

  async function open(agent: TeamAgentDto, split: boolean) {
    if (!agent.conversationId && !opened[agent.id]) {
      try {
        const { conversationId } = await mutations.openChat.mutateAsync(agent.id);
        setOpened((current) => ({ ...current, [agent.id]: conversationId }));
      } catch (error) {
        toast.fromError(error, 'Could not open that chat.');
        return;
      }
    }
    show(withPane(panes, agent.id, split));
  }

  async function setAllOn(on: boolean) {
    if (!team.data) return;
    if (!on) {
      const count = team.data.agents.length;
      const ok = await confirm({
        title: `Stop ${count} ${count === 1 ? 'Agent' : 'Agents'}?`,
        description:
          'Work in progress ends at its next step and nothing new starts until you turn them back on. Nothing is applied. Approvals still work.',
        confirmLabel: 'Stop all Agents',
        tone: 'danger',
      });
      if (!ok) return;
      mutations.stopAll.mutate(undefined, {
        onSuccess: () => toast.success('All Agents stopped'),
        onError: (error) => toast.fromError(error, 'Could not stop the Agents.'),
      });
      return;
    }
    mutations.resumeAll.mutate(undefined, {
      onSuccess: () => toast.success('Agents are back on'),
      onError: (error) => toast.fromError(error, 'Could not turn the Agents back on.'),
    });
  }

  if (team.isPending) return <Skeleton className="m-6 h-96" />;
  if (team.isError || !team.data) {
    return (
      <p className="p-6 text-sm text-danger">Could not load your Agents. Reload to try again.</p>
    );
  }
  if (provider === 'off') {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <AiUnavailable reason="server" />
      </div>
    );
  }
  const data = team.data;
  // Only coordinators: the team page already shows them, so the side list would be empty.
  const listEmpty = data.agents.every((agent) => agent.kind === 'COORDINATOR');
  const switching = mutations.stopAll.isPending || mutations.resumeAll.isPending;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 sm:px-6">
        {panes.length > 0 ? (
          <Button size="sm" variant="ghost" className="md:hidden" onClick={() => show([])}>
            <ArrowLeft aria-hidden /> Agents
          </Button>
        ) : null}
        <p
          className={cn(
            'min-w-0 flex-1 truncate text-sm text-fg-2',
            panes.length > 0 && 'max-md:invisible',
          )}
        >
          {panes.length > 0 ? (
            <>
              <button type="button" className="hover:text-fg" onClick={() => show([])}>
                Agents
              </button>{' '}
              /{' '}
              <span className="text-fg">
                {panes.length === 1 ? byId.get(panes[0]!)?.name : `${panes.length} chats open`}
              </span>
            </>
          ) : null}
        </p>
        <Link
          href={href('/operations?tab=approvals')}
          className="text-xs text-fg-2 underline-offset-4 hover:text-fg hover:underline"
        >
          Approvals
        </Link>
        {data.canManage ? (
          <label className="flex items-center gap-2 text-xs text-fg-2">
            All Agents on
            <OnSwitch
              checked={data.stopped === null}
              label="All Agents on"
              pending={switching}
              onChange={(next) => void setAllOn(next)}
            />
          </label>
        ) : null}
        {data.canManage && panes.length === 0 ? (
          <Button variant="brand" size="sm" onClick={() => setCreating(true)}>
            New Agent
          </Button>
        ) : null}
      </header>

      {data.stopped ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 border-b border-danger/40 bg-danger/10 px-4 py-2 sm:px-6"
        >
          <OctagonX aria-hidden className="size-4 text-danger" />
          <p className="flex-1 text-sm text-fg">
            All Agents are stopped{data.stopped.byYou ? ' by you' : ` by ${data.stopped.by}`}.
            Nothing new runs until they are turned back on. Approvals still work.
          </p>
          {data.canManage ? (
            <Button
              size="sm"
              variant="primary"
              disabled={switching}
              onClick={() => void setAllOn(true)}
            >
              Turn Agents back on
            </Button>
          ) : null}
        </div>
      ) : null}
      {noHostedAi && !data.stopped ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 border-b border-line bg-bg-subtle px-4 py-2 sm:px-6"
        >
          <p className="flex-1 text-sm text-fg">
            Your plan has no shipLua AI, so Agents don&rsquo;t run here and scheduled Agents are
            paused. They pick up again on their next run after an upgrade.
          </p>
          <Button asChild size="sm" variant="secondary">
            <Link href={href('/billing')}>See plans</Link>
          </Button>
        </div>
      ) : null}
      {provider === 'mock' ? (
        <p className="border-b border-line px-4 py-1.5 text-xs text-fg-3 sm:px-6">
          Demo answers: this server has no AI model set up, so Agents reply with example text.
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {listEmpty ? null : (
          <aside
            className={cn(
              'min-h-0 w-full shrink-0 overflow-hidden border-line md:flex md:w-64 md:border-r',
              panes.length > 0 ? 'hidden' : 'flex',
            )}
          >
            <AgentsSidebar
              team={data}
              openIds={panes}
              onOpen={(agent, split) => void open(agent, split)}
              onNew={data.canManage ? () => setCreating(true) : null}
            />
          </aside>
        )}
        <main
          className={cn(
            'min-h-0 min-w-0 flex-1',
            panes.length === 0 && !listEmpty && 'hidden md:block',
          )}
        >
          {panes.length === 0 ? (
            <div className="h-full overflow-y-auto">
              <TeamView team={data} onOpen={(agent, split) => void open(agent, split)} />
            </div>
          ) : (
            <div className="flex h-full min-h-0">
              {panes.map((id, index) => {
                const agent = byId.get(id)!;
                return (
                  <div
                    key={id}
                    className={cn(
                      'min-h-0 min-w-0 flex-1 border-line md:not-first:border-l',
                      // Phones show the newest chat only.
                      index < panes.length - 1 ? 'hidden md:flex' : 'flex',
                    )}
                  >
                    <AgentChatPane
                      agent={agent}
                      team={data}
                      conversationId={agent.conversationId ?? opened[id] ?? null}
                      onClose={() => show(panes.filter((pane) => pane !== id))}
                      onOpenAgent={(agentId) => {
                        const target = byId.get(agentId);
                        if (target) void open(target, true);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>
      <NewAgentDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(id) => {
          // Make its chat now so the pane opens ready to type in.
          mutations.openChat.mutate(id, {
            onSuccess: ({ conversationId }) => {
              setOpened((current) => ({ ...current, [id]: conversationId }));
              show(withPane(panes, id, false));
            },
          });
        }}
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <AgentsPage />
    </Suspense>
  );
}
