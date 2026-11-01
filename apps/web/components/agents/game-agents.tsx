'use client';

import {
  STARTER_ROLES,
  STARTER_ROLE_IDS,
  type AgentBoardDto,
  type AgentTeamDto,
  type DailyPlanStepDto,
  type ProjectDto,
  type StarterRoleId,
} from '@luaflow/contracts';
import { Plus } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { useAgentBoard, useAgentTeamMutations } from '@/lib/agent-team';
import { useProjects } from '@/lib/queries';

/**
 * Game Agents: the starter roles per game (Stats analyst, Structure scout, Retention,
 * Monetization), the plan's Agent slots, and one game's shared board with Brain's daily plan.
 */
export function GameAgents({ team }: { team: AgentTeamDto }) {
  const { org, csrfToken } = useOrg();
  const toast = useToast();
  const params = useSearchParams();
  const projects = useProjects(org.id);
  const { createStarter } = useAgentTeamMutations(org.id, csrfToken);
  const games = (projects.data ?? []).filter((project) => project.status === 'ACTIVE');
  const [open, setOpen] = useState<string | null>(params.get('board'));
  const shown = open ?? games[0]?.id ?? null;
  const free = team.slots.total - team.slots.used;

  if (games.length === 0) return null;

  const add = (game: ProjectDto, role: StarterRoleId) =>
    createStarter.mutate(
      { starterRole: role, projectId: game.id },
      {
        onSuccess: (result) =>
          toast.success(
            result.created
              ? `${STARTER_ROLES[role].name} works on ${game.name} now`
              : `${STARTER_ROLES[role].name} already works on ${game.name}`,
          ),
        onError: (error) => toast.fromError(error, 'Could not add that Agent.'),
      },
    );

  return (
    <section aria-labelledby="game-agents-heading" className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="game-agents-heading" className="text-xs text-fg-3">
          Game Agents
        </h2>
        <p className="text-xs text-fg-3">
          {team.slots.total === 0
            ? 'Game Agents come with Pro and up.'
            : `${team.slots.used} of ${team.slots.total} Agent slots in use`}
        </p>
      </div>
      <div className="space-y-3 rounded-lg p-4 hairline">
        <p className="text-sm text-fg-2">
          Each one works on one game by itself, posts to that game’s board, and Brain plans their
          day every night. Brain can add them too when you ask.
        </p>
        <ul className="divide-y divide-line">
          {games.map((game) => {
            const have = new Set(
              team.agents
                .filter((agent) => agent.projectId === game.id && agent.starterRole)
                .map((agent) => agent.starterRole),
            );
            const missing = STARTER_ROLE_IDS.filter((role) => !have.has(role));
            return (
              <li key={game.id} className="flex flex-wrap items-center gap-2 py-2">
                <button
                  type="button"
                  className="mr-auto truncate text-left text-sm font-medium text-fg underline-offset-2 hover:underline"
                  aria-pressed={shown === game.id}
                  onClick={() => setOpen(game.id)}
                >
                  {game.name}
                  <span className="ml-2 text-xs font-normal text-fg-3">
                    {have.size} of {STARTER_ROLE_IDS.length} roles
                  </span>
                </button>
                {team.canManage && free > 0
                  ? missing.map((role) => (
                      <Button
                        key={role}
                        size="sm"
                        variant="ghost"
                        title={STARTER_ROLES[role].role}
                        disabled={createStarter.isPending}
                        onClick={() => add(game, role)}
                      >
                        <Plus aria-hidden /> {STARTER_ROLES[role].name}
                      </Button>
                    ))
                  : null}
              </li>
            );
          })}
        </ul>
        {shown ? (
          <Board orgId={org.id} projectId={shown} name={games.find((g) => g.id === shown)?.name} />
        ) : null}
      </div>
    </section>
  );
}

function Board({ orgId, projectId, name }: { orgId: string; projectId: string; name?: string }) {
  const board = useAgentBoard(orgId, projectId);
  const data: AgentBoardDto | undefined = board.data;
  return (
    <div className="space-y-3 border-t border-line pt-3">
      <h3 className="text-sm font-semibold text-fg">{name ?? 'Game'}: board and plan</h3>
      {board.isLoading ? (
        <p className="text-sm text-fg-3">Loading…</p>
      ) : !data ? (
        <p className="text-sm text-fg-3">Could not load the board.</p>
      ) : (
        <>
          {data.plan ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.plan.summary ? (
                <p className="text-sm text-fg sm:col-span-2">{data.plan.summary}</p>
              ) : null}
              <PlanList title={`Today (${data.plan.day})`} steps={data.plan.today} />
              <PlanList title="Tomorrow" steps={data.plan.tomorrow} />
            </div>
          ) : (
            <p className="text-sm text-fg-2">
              No plan yet. Each night Brain plans Today / Tomorrow for every game with Agents, and
              while slots are free it adds the first Agents a game needs.
            </p>
          )}
          {data.items.length > 0 ? (
            <ul className="space-y-1.5">
              {data.items.slice(0, 12).map((item) => (
                <li key={item.id} className="text-sm">
                  <span className="text-xs text-fg-3">
                    {item.kind === 'ASK'
                      ? `Ask${item.forAgent ? ` for ${item.forAgent}` : ''}`
                      : 'Finding'}{' '}
                    · {item.author}
                    {item.status === 'DONE' ? ' · done' : ''}
                  </span>
                  <p className={item.status === 'DONE' ? 'text-fg-3 line-through' : 'text-fg-2'}>
                    {item.text}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-fg-3">Nothing on the board yet.</p>
          )}
        </>
      )}
    </div>
  );
}

function PlanList({ title, steps }: { title: string; steps: DailyPlanStepDto[] }) {
  return (
    <div>
      <p className="text-xs text-fg-3">{title}</p>
      {steps.length === 0 ? (
        <p className="text-sm text-fg-2">Nothing planned.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {steps.map((step, index) => (
            <li key={index} className="text-sm text-fg-2">
              <span className="font-medium text-fg">{step.agentName}:</span> {step.step}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
