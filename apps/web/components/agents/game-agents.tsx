'use client';

import {
  STARTER_ROLES,
  STARTER_ROLE_IDS,
  STARTER_RUN_EVERY_HOURS,
  type AgentBoardDto,
  type AgentBoardItemDto,
  type AgentTeamDto,
  type DailyPlanStepDto,
  type ProjectDto,
  type StarterRoleId,
  type TeamAgentDto,
} from '@luaflow/contracts';
import { Check, Circle, Copy, FlaskConical, Pause, Play, Plus, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useAskBrain } from '@/components/ai/use-ask-brain';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toaster';
import { useAgentActivity, useAgentBoard, useAgentTeamMutations } from '@/lib/agent-team';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { useProjects } from '@/lib/queries';

/**
 * Game Agents: the starter roles per game, the plan's Agent slots, and one game's board with what
 * the Agents know about the game, Brain's day summary, each Agent's activity and the controls.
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
          Each one works on one game every {STARTER_RUN_EVERY_HOURS} hours from that game’s real
          data, posts to its board, and Brain sums up the day at 20:00 UTC. While slots are free,
          Brain adds the first Agents a game needs by itself.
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
                  className={cn(
                    'mr-auto -ml-2 max-w-full truncate rounded-md px-2 py-1 text-left text-sm font-medium text-fg ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                    shown === game.id
                      ? 'bg-surface-3 ring-2 ring-selected-ring'
                      : 'ring-transparent hover:bg-surface-2 hover:ring-line-strong',
                  )}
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
          <Board
            team={team}
            projectId={shown}
            name={games.find((g) => g.id === shown)?.name ?? 'Game'}
          />
        ) : null}
      </div>
    </section>
  );
}

function Board({ team, projectId, name }: { team: AgentTeamDto; projectId: string; name: string }) {
  const { org } = useOrg();
  const board = useAgentBoard(org.id, projectId);
  const data: AgentBoardDto | undefined = board.data;
  const agents = team.agents.filter((agent) => agent.projectId === projectId && agent.starterRole);
  return (
    <div className="space-y-4 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-fg">{name}</h3>
        {data && team.canManage && agents.length > 0 ? (
          <PauseButton projectId={projectId} paused={data.paused} />
        ) : null}
      </div>
      {board.isLoading ? (
        <p className="text-sm text-fg-3">Loading…</p>
      ) : !data ? (
        <p className="text-sm text-fg-3">Could not load the board.</p>
      ) : (
        <>
          <Facts facts={data.facts} />
          <DaySummary board={data} />
          {agents.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-fg-3">Agents on this game</p>
              <ul className="space-y-2">
                {agents.map((agent) => (
                  <AgentRow key={agent.id} agent={agent} canManage={team.canManage} />
                ))}
              </ul>
            </div>
          ) : null}
          <BoardLines board={data} agents={agents} />
        </>
      )}
    </div>
  );
}

/** What Agents know about the game, and the one step that fills each missing source. */
function Facts({ facts }: { facts: AgentBoardDto['facts'] }) {
  if (facts.length === 0) return null;
  const missing = facts.filter((fact) => !fact.have).length;
  return (
    <details className="rounded-md p-3 hairline" open={missing > 0}>
      <summary className="cursor-pointer text-xs text-fg-3">
        What the Agents know about this game
        {missing > 0
          ? ` · ${missing} missing, so they ask instead of guessing`
          : ' · all sources in'}
      </summary>
      <ul className="mt-2 space-y-1.5">
        {facts.map((fact) => (
          <li key={fact.id} className="flex gap-2 text-sm">
            {fact.have ? (
              <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />
            ) : (
              <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-status-warn" />
            )}
            <span>
              <span className="font-medium text-fg">{fact.label}</span>
              <span className="sr-only">{fact.have ? ' (have)' : ' (missing)'}</span>
              <span className="text-fg-2">: {fact.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function DaySummary({ board }: { board: AgentBoardDto }) {
  const plan = board.plan;
  if (!plan) {
    return (
      <p className="text-sm text-fg-2">
        No day summary yet. Brain writes one at 20:00 UTC for each game with Agents.
      </p>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {plan.summary ? <p className="text-sm text-fg sm:col-span-2">{plan.summary}</p> : null}
      <PlanList
        title={`Found today (${plan.day})`}
        list="today"
        projectId={board.projectId}
        steps={plan.today}
      />
      <PlanList
        title="What needs to change next"
        list="tomorrow"
        projectId={board.projectId}
        steps={plan.tomorrow}
      />
    </div>
  );
}

function PlanList({
  title,
  list,
  projectId,
  steps,
}: {
  title: string;
  list: 'today' | 'tomorrow';
  projectId: string;
  steps: DailyPlanStepDto[];
}) {
  const { org, csrfToken, can } = useOrg();
  const { tickStep } = useAgentTeamMutations(org.id, csrfToken);
  const toast = useToast();
  const mayTick = can('agent.board.write');
  return (
    <div>
      <p className="text-xs text-fg-3">{title}</p>
      {steps.length === 0 ? (
        <p className="text-sm text-fg-2">Nothing.</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {steps.map((step, index) => (
            <li key={index} className="flex items-start gap-2 text-sm text-fg-2">
              {mayTick && step.agentId === null ? (
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={step.done}
                  aria-label={`Mark “${step.step}” done`}
                  disabled={tickStep.isPending}
                  onChange={(event) =>
                    tickStep.mutate(
                      { projectId, body: { list, index, done: event.target.checked } },
                      { onError: (error) => toast.fromError(error, 'Could not save that.') },
                    )
                  }
                />
              ) : null}
              <span className={step.done ? 'text-fg-3 line-through' : undefined}>
                <span className="font-medium text-fg">{step.agentName}:</span> {step.step}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PauseButton({ projectId, paused }: { projectId: string; paused: boolean }) {
  const { org, csrfToken } = useOrg();
  const { pauseGame } = useAgentTeamMutations(org.id, csrfToken);
  const toast = useToast();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pauseGame.isPending}
      onClick={() =>
        pauseGame.mutate(
          { projectId, paused: !paused },
          {
            onSuccess: (result) =>
              toast.success(
                paused
                  ? result.changed > 0
                    ? `Resumed ${result.changed} Agents`
                    : 'No free Agent slot to resume into'
                  : 'Agents on this game are paused',
              ),
            onError: (error) => toast.fromError(error, 'Could not change that.'),
          },
        )
      }
    >
      {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
      {paused ? 'Resume this game' : 'Pause this game'}
    </Button>
  );
}

function AgentRow({ agent, canManage }: { agent: TeamAgentDto; canManage: boolean }) {
  const { org, csrfToken, can } = useOrg();
  const { runNow, remove } = useAgentTeamMutations(org.id, csrfToken);
  const toast = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const cap = agent.dailyCreditCap;
  const spent = agent.creditsToday ?? 0;
  const share = cap ? Math.min(1, spent / cap) : 0;
  const when = !agent.enabled
    ? 'Paused'
    : agent.working
      ? 'Working now'
      : agent.lastRunAt
        ? `Ran ${timeAgo(agent.lastRunAt)}${agent.nextRunAt ? `, next ${nextIn(agent.nextRunAt)}` : ''}`
        : 'First run within 5 minutes';
  return (
    <li className="rounded-md p-3 hairline">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <p className="truncate text-sm font-medium text-fg">
            {agent.name}
            {agent.madeByAgent ? (
              <span className="ml-2 text-xs font-normal text-fg-3">added by Brain</span>
            ) : null}
          </p>
          <p className="text-xs text-fg-3">{when}</p>
        </div>
        {cap ? (
          <div className="w-28" title={`${spent} of ${cap} credits today`}>
            <p className="text-right text-xs text-fg-3">
              {spent}/{cap} credits today
            </p>
            <div className="mt-1 h-1 rounded-full bg-surface-2">
              <div
                className={`h-1 rounded-full ${share >= 0.9 ? 'bg-status-warn' : 'bg-brand'}`}
                style={{ width: `${Math.round(share * 100)}%` }}
              />
            </div>
          </div>
        ) : null}
        {can('agent.run.create') && agent.enabled ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={runNow.isPending || agent.working}
            onClick={() =>
              runNow.mutate(agent.id, {
                onSuccess: () => toast.success(`${agent.name} is running now`),
                onError: (error) => toast.fromError(error, 'Could not start it.'),
              })
            }
          >
            <Play aria-hidden /> Run now
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide activity' : 'Activity'}
        </Button>
        {canManage ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${agent.name}`}
            disabled={remove.isPending}
            onClick={() =>
              void confirm({
                title: `Remove ${agent.name}?`,
                description: 'It stops running and frees its slot. Its board posts stay.',
                confirmLabel: 'Remove',
                tone: 'danger',
              }).then((ok) => {
                if (!ok) return;
                remove.mutate(agent.id, {
                  onSuccess: () => toast.success(`${agent.name} removed`),
                  onError: (error) => toast.fromError(error, 'Could not remove it.'),
                });
              })
            }
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
      {open ? <Activity agentId={agent.id} /> : null}
    </li>
  );
}

function nextIn(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'any minute';
  const hours = Math.round(ms / 3_600_000);
  return hours < 1 ? 'within the hour' : `in ${hours} h`;
}

/** Agents ask players through the team with a board line that starts like this. */
const SURVEY_PREFIX = 'Survey question:';

const KIND_WORD = {
  run: 'Run',
  tool: 'Read',
  post: 'Posted',
  message_out: 'To',
  message_in: 'From',
} as const;

/** The Agent's own activity: runs, tools it read and researched with, posts and messages. */
function Activity({ agentId }: { agentId: string }) {
  const { org } = useOrg();
  const activity = useAgentActivity(org.id, agentId);
  if (activity.isLoading) return <p className="mt-2 text-sm text-fg-3">Loading…</p>;
  if (!activity.data) return <p className="mt-2 text-sm text-fg-3">Could not load activity.</p>;
  const { items, addedBecause } = activity.data;
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-2">
      {addedBecause ? (
        <p className="text-sm text-fg-2">
          <span className="text-fg-3">Why Brain added it: </span>
          {addedBecause}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="text-sm text-fg-3">Nothing yet. Its first run starts within 5 minutes.</p>
      ) : (
        <ol className="max-h-80 space-y-1.5 overflow-y-auto">
          {items.map((item, index) => (
            <li key={index} className="text-sm">
              <span className="text-xs text-fg-3">
                {timeAgo(item.at)} · {KIND_WORD[item.kind]}
                {item.kind === 'tool' && item.tool ? ` ${item.tool}` : ''}
                {(item.kind === 'message_out' || item.kind === 'message_in') && item.other
                  ? ` ${item.other}`
                  : ''}
                {item.kind === 'run' && item.other ? ` · ${item.other}` : ''}
              </span>
              {item.text ? <p className="text-fg-2">{item.text}</p> : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function BoardLines({ board, agents }: { board: AgentBoardDto; agents: TeamAgentDto[] }) {
  const { org, csrfToken, can } = useOrg();
  const { postBoard } = useAgentTeamMutations(org.id, csrfToken);
  const toast = useToast();
  const ask = useAskBrain();
  const [text, setText] = useState('');
  const [to, setTo] = useState('');
  const mayPost = can('agent.board.write');

  const post = () => {
    const body = to
      ? { kind: 'ASK' as const, text: text.trim(), forAgentId: to }
      : { kind: 'FINDING' as const, text: text.trim() };
    postBoard.mutate(
      { projectId: board.projectId, body },
      {
        onSuccess: () => {
          setText('');
          toast.success('Posted. Agents read it on their next run.');
        },
        onError: (error) => toast.fromError(error, 'Could not post.'),
      },
    );
  };

  const close = (item: AgentBoardItemDto) =>
    postBoard.mutate(
      { projectId: board.projectId, body: { kind: 'DONE', itemId: item.id } },
      { onError: (error) => toast.fromError(error, 'Could not close it.') },
    );

  return (
    <div className="space-y-2">
      <p className="text-xs text-fg-3">Board</p>
      {mayPost ? (
        <div className="space-y-2">
          <Textarea
            aria-label="Post to the board"
            placeholder="Tell the Agents something about the game, or ask one of them…"
            rows={2}
            maxLength={600}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Who it is for"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            >
              <option value="">Everyone (a note)</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  Ask {agent.name}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              disabled={text.trim().length < 2 || postBoard.isPending}
              onClick={post}
            >
              Post
            </Button>
          </div>
        </div>
      ) : null}
      {board.items.length > 0 ? (
        <ul className="space-y-2">
          {board.items.slice(0, 20).map((item) => (
            <li key={item.id} className="text-sm">
              <span className="text-xs text-fg-3">
                {item.kind === 'ASK'
                  ? `Ask${item.forAgent ? ` for ${item.forAgent}` : ''}`
                  : 'Finding'}{' '}
                · {item.author} · {timeAgo(item.createdAt)}
                {item.status === 'DONE' ? ' · done' : ''}
              </span>
              <p className={item.status === 'DONE' ? 'text-fg-3 line-through' : 'text-fg-2'}>
                {item.text}
              </p>
              {item.status === 'OPEN' ? (
                <div className="mt-1 flex flex-wrap gap-1">
                  {ask && item.kind === 'FINDING' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        ask(
                          `Turn this board finding into an A/B test draft or a task for this game, if it fits its systems: "${item.text}"`,
                        )
                      }
                    >
                      <FlaskConical aria-hidden /> Turn into a test or task
                    </Button>
                  ) : null}
                  {item.text.startsWith(SURVEY_PREFIX) ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Ask it in game, for example with the shipLua feedback prompt"
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(item.text.slice(SURVEY_PREFIX.length).trim())
                          .then(
                            () => toast.success('Question copied. Ask it in game.'),
                            () => toast.error('Could not copy.'),
                          )
                      }
                    >
                      <Copy aria-hidden /> Copy survey question
                    </Button>
                  ) : null}
                  {mayPost ? (
                    <Button size="sm" variant="ghost" onClick={() => close(item)}>
                      <Check aria-hidden /> Done
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-fg-3">Nothing on the board yet.</p>
      )}
    </div>
  );
}
