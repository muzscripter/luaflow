'use client';

import type { AgentTeamDto, TeamAgentDto } from '@luaflow/contracts';
import { Columns2, Star } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { useAgentTeamMutations } from '@/lib/agent-team';
import { AgentAvatar } from './agent-avatar';
import { agentStatus, previewLine } from './agent-status';
import { OnSwitch } from './on-switch';

/** The Team view: coordinators as cards, then every other Agent in a table. */
export function TeamView({
  team,
  hostedAi = true,
  onOpen,
}: {
  team: AgentTeamDto;
  /** False on a plan without shipLua-hosted AI (Individual): Agents can be set up but don't run. */
  hostedAi?: boolean;
  onOpen: (agent: TeamAgentDto, split: boolean) => void;
}) {
  const { org, csrfToken } = useOrg();
  const toast = useToast();
  const { update } = useAgentTeamMutations(org.id, csrfToken);
  const coordinators = team.agents.filter((agent) => agent.kind === 'COORDINATOR');
  const others = team.agents.filter((agent) => agent.kind !== 'COORDINATOR');
  const toggle = (agent: TeamAgentDto, enabled: boolean) =>
    update.mutate(
      { id: agent.id, patch: { enabled } },
      {
        onSuccess: () => toast.success(`${agent.name} ${enabled ? 'is on' : 'is paused'}`),
        onError: (error) => toast.fromError(error, 'Could not change that.'),
      },
    );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Your Agents</h1>
        <p className="mt-1 text-sm text-fg-2">
          {coordinators.length} {coordinators.length === 1 ? 'coordinator' : 'coordinators'} and{' '}
          {others.length} {others.length === 1 ? 'Agent' : 'Agents'}.{' '}
          {hostedAi
            ? 'Each answer uses credits from your plan.'
            : 'Agents run on shipLua-hosted AI, which comes with Pro and up.'}
        </p>
      </div>

      <section aria-labelledby="coordinators-heading" className="space-y-2">
        <h2 id="coordinators-heading" className="text-xs text-fg-3">
          Coordinators
        </h2>
        {coordinators.length === 0 ? (
          <p className="rounded-lg p-4 text-sm text-fg-2 hairline">
            No coordinator yet. A manager in your studio gets Brain, the default one, when they open
            this page.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {coordinators.map((agent) => (
              <article
                key={agent.id}
                className="flex items-start gap-3 rounded-lg bg-surface p-4 hairline"
              >
                <AgentAvatar
                  id={agent.id}
                  name={agent.name}
                  size="lg"
                  primary={agent.isPrimary}
                  paused={!agent.enabled || team.stopped !== null}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium text-fg">{agent.name}</span>
                    <span className="text-xs text-fg-3">
                      {agent.isPrimary ? 'Primary coordinator' : 'Coordinator'}
                    </span>
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm text-fg-2">
                    {previewLine(agent, team.stopped)}
                  </p>
                  {agent.role && agent.preview ? (
                    <p className="mt-1 truncate text-xs text-fg-3">{agent.role}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Button size="sm" variant="ghost" onClick={() => onOpen(agent, false)}>
                    Open chat
                  </Button>
                  {team.canManage && !agent.isPrimary ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        update.mutate(
                          { id: agent.id, patch: { isPrimary: true } },
                          {
                            onSuccess: () =>
                              toast.success(`${agent.name} is the primary coordinator`),
                            onError: (error) => toast.fromError(error, 'Could not change that.'),
                          },
                        )
                      }
                    >
                      <Star aria-hidden /> Make primary
                    </Button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="agents-heading" className="space-y-2">
        <h2 id="agents-heading" className="text-xs text-fg-3">
          Agents
        </h2>
        {others.length === 0 ? (
          <p className="rounded-lg p-4 text-sm text-fg-2 hairline">
            {!hostedAi
              ? 'No Agents yet. Agents run on shipLua-hosted AI, which comes with Pro and up and with beta access. On this plan, use your own Anthropic key in the Studio plugin’s Agent tab.'
              : team.canManage
                ? 'No Agents yet. Add one with New Agent, for example a Retention Agent or a Monetization Agent.'
                : 'No Agents yet. A manager in your studio can add them.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg hairline">
            <table className="w-full min-w-[560px] table-fixed text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-fg-3">
                  <th scope="col" className="px-4 py-2 font-normal">
                    Agent and latest message
                  </th>
                  <th scope="col" className="w-36 px-3 py-2 font-normal">
                    Status
                  </th>
                  <th scope="col" className="w-16 px-3 py-2 font-normal">
                    On
                  </th>
                  <th scope="col" className="w-40 px-3 py-2 font-normal">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {others.map((agent) => {
                  const status = agentStatus(agent, team.stopped);
                  return (
                    <tr key={agent.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <AgentAvatar
                            id={agent.id}
                            name={agent.name}
                            paused={!agent.enabled || team.stopped !== null}
                          />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-fg">{agent.name}</p>
                            <p className="truncate text-xs text-fg-2">
                              {previewLine(agent, team.stopped)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="flex items-center gap-1.5 text-xs text-fg-2">
                          <StatusDot tone={status.tone} pulse={status.pulse} />
                          {status.label}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <OnSwitch
                          checked={agent.enabled}
                          label={`${agent.name} on`}
                          disabled={!team.canManage}
                          pending={update.isPending && update.variables?.id === agent.id}
                          onChange={(next) => toggle(agent, next)}
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => onOpen(agent, false)}>
                            Open chat
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Open ${agent.name} beside the other chats`}
                            title="Open beside the other chats"
                            onClick={() => onOpen(agent, true)}
                          >
                            <Columns2 aria-hidden />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-fg-3">
          Agents read your studio as you and never change a game on their own. Anything they propose
          waits in Approvals.
        </p>
      </section>
    </div>
  );
}
