'use client';

import type { AgentTeamDto, TeamAgentDto } from '@luaflow/contracts';
import { Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { AgentAvatar } from './agent-avatar';
import { previewLine } from './agent-status';

/**
 * The Agents list, laid out like a chat app: search and + on top, coordinators pinned as large
 * avatars (the primary one starred), then every other Agent with its latest line.
 */
export function AgentsSidebar({
  team,
  openIds,
  onOpen,
  onNew,
}: {
  team: AgentTeamDto;
  openIds: string[];
  /** `split` opens the chat beside the ones already open. */
  onOpen: (agent: TeamAgentDto, split: boolean) => void;
  onNew: (() => void) | null;
}) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = (agent: TeamAgentDto) =>
    !needle ||
    agent.name.toLowerCase().includes(needle) ||
    (agent.role ?? '').toLowerCase().includes(needle);
  const coordinators = team.agents.filter(
    (agent) => agent.kind === 'COORDINATOR' && matches(agent),
  );
  const others = team.agents.filter((agent) => agent.kind !== 'COORDINATOR' && matches(agent));
  const open = new Set(openIds);
  const click = (agent: TeamAgentDto) => (event: React.MouseEvent) =>
    onOpen(agent, event.metaKey || event.ctrlKey || event.shiftKey);

  return (
    <nav aria-label="Agents" className="flex min-h-0 w-full min-w-0 flex-col gap-3 p-3">
      <div className="flex items-center gap-1.5">
        {searching ? (
          <label className="flex h-8 flex-1 items-center gap-1.5 rounded-md bg-surface-2 px-2 hairline">
            <Search aria-hidden className="size-3.5 text-fg-3" />
            <span className="sr-only">Search Agents</span>
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setQuery('');
                  setSearching(false);
                }
              }}
              placeholder="Search Agents"
              className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-3"
            />
            <button
              type="button"
              aria-label="Close search"
              className="text-fg-3 hover:text-fg"
              onClick={() => {
                setQuery('');
                setSearching(false);
              }}
            >
              <X aria-hidden className="size-3.5" />
            </button>
          </label>
        ) : (
          <>
            <span className="flex-1 text-sm font-medium text-fg">Agents</span>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Search Agents"
              onClick={() => setSearching(true)}
            >
              <Search aria-hidden />
            </Button>
          </>
        )}
        {onNew ? (
          <Button size="icon" variant="secondary" aria-label="New Agent" onClick={onNew}>
            <Plus aria-hidden />
          </Button>
        ) : null}
      </div>

      {coordinators.length > 0 ? (
        <ul aria-label="Coordinators" className="flex flex-wrap gap-3 px-0.5">
          {coordinators.map((agent) => (
            <li key={agent.id}>
              <button
                type="button"
                onClick={click(agent)}
                aria-current={open.has(agent.id) ? 'true' : undefined}
                title={
                  agent.isPrimary
                    ? 'Primary coordinator. New requests go here first, and it can hand work to the other Agents.'
                    : (agent.role ?? undefined)
                }
                className="group flex w-16 flex-col items-center gap-1 rounded-lg p-1 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <AgentAvatar
                  id={agent.id}
                  name={agent.name}
                  size="lg"
                  primary={agent.isPrimary}
                  paused={!agent.enabled || team.stopped !== null}
                  className={cn(
                    'rounded-xl',
                    open.has(agent.id) && 'ring-2 ring-selected-ring ring-offset-2 ring-offset-bg',
                  )}
                />
                <span className="w-full truncate text-center text-xs text-fg-2 group-hover:text-fg">
                  {agent.name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="px-1 pb-1 text-xs text-fg-3">Agents</p>
        {others.length === 0 ? (
          <p className="px-1 py-2 text-xs text-fg-3">
            {needle ? 'No Agent matches that.' : 'No Agents yet besides your coordinators.'}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {others.map((agent) => (
              <li key={agent.id}>
                <button
                  type="button"
                  onClick={click(agent)}
                  aria-current={open.has(agent.id) ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent',
                  )}
                >
                  <AgentAvatar
                    id={agent.id}
                    name={agent.name}
                    className={cn(
                      'rounded-lg',
                      open.has(agent.id) &&
                        'ring-2 ring-selected-ring ring-offset-2 ring-offset-bg',
                    )}
                    paused={!agent.enabled || team.stopped !== null}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-fg">{agent.name}</span>
                    <span className="block truncate text-xs text-fg-3">
                      {previewLine(agent, team.stopped)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="hidden px-1 text-[11px] leading-4 text-fg-4 md:block">
        Tip: Ctrl or ⌘ click an Agent to open its chat beside the others (up to 4).
      </p>
    </nav>
  );
}
