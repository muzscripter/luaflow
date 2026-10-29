'use client';

import type { AgentTokenDto, AgentTokenListDto, StudioTokenDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2, Terminal } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { apiFetch } from '@/lib/api';
import {
  SETUP_TOOLS,
  latestSeen,
  pollInterval,
  setupStatus,
  type SetupStatus,
  type SetupToolId,
} from '@/lib/ai-setup';
import { cn } from '@/lib/cn';
import { cliCommands } from '@/lib/cli-install';
import { formatDateTime, timeAgo } from '@/lib/format';
import { CLIENTS, tokensFor, type Client, type Shell } from '@/lib/mcp-setup';

const tokensKey = (orgId: string) => ['orgs', orgId, 'agent-tokens'] as const;

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="space-y-2">
      <p className="text-sm font-medium text-fg">
        <span className="mr-1.5 text-fg-3 tabular-nums">{n}.</span>
        {title}
      </p>
      {children}
    </li>
  );
}

function ToolCards({
  value,
  onPick,
}: {
  value: SetupToolId | null;
  onPick: (id: SetupToolId) => void;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {SETUP_TOOLS.map((tool) => {
        const selected = value === tool.id;
        return (
          <li key={tool.id}>
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => onPick(tool.id)}
              className={cn(
                'relative flex h-full w-full flex-col items-start gap-2 rounded-lg bg-bg-subtle p-3.5 text-left hairline transition-[box-shadow,background-color] duration-200 hover:bg-surface-2 motion-reduce:transition-none',
                selected && 'bg-surface-2 ring-2 ring-accent',
              )}
            >
              {tool.logo ? (
                <img
                  src={tool.logo}
                  alt=""
                  className={cn('size-6', tool.paleLogo && '[html[data-theme=light]_&]:invert')}
                />
              ) : (
                <Terminal aria-hidden className="size-6 text-fg-2" />
              )}
              <span className="text-sm font-medium text-fg">{tool.name}</span>
              <span className="text-xs text-fg-3">{tool.blurb}</span>
              {selected ? (
                <Check aria-hidden className="absolute top-3 right-3 size-4 text-accent" />
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function StatusLine({
  status,
  name,
  lastSeen,
  onRetry,
}: {
  status: SetupStatus;
  name: string;
  lastSeen: string | null;
  onRetry: () => void;
}) {
  if (status.kind === 'connected') {
    return (
      <p
        role="status"
        className="flex items-center gap-2 rounded-md bg-ok/[0.06] px-3 py-2 text-sm text-fg hairline"
      >
        <Check aria-hidden className="size-4 text-ok" />
        Connected. Last seen {timeAgo(status.at)} ({formatDateTime(status.at)}).
      </p>
    );
  }
  if (status.kind === 'timeout') {
    return (
      <p role="status" className="space-y-1.5 rounded-md bg-bg-subtle px-3 py-2 text-sm hairline">
        <span className="block text-fg-2">
          Nothing from {name} yet. Check the command ran in a new terminal, then{' '}
          <button type="button" className="underline" onClick={onRetry}>
            check again
          </button>
          .
        </span>
        {lastSeen ? (
          <span className="block text-xs text-fg-3">Earlier activity: {timeAgo(lastSeen)}.</span>
        ) : null}
      </p>
    );
  }
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-md bg-bg-subtle px-3 py-2 text-sm text-fg-2 hairline"
    >
      <Loader2 aria-hidden className="size-4 animate-spin text-brand" />
      Waiting for {name}…
    </p>
  );
}

/**
 * Settings › AI tools, step by step: pick a tool, copy its command, watch it connect. The status
 * polls the existing token lists every few seconds for up to five minutes.
 */
export function AiSetupSteps({
  shell,
  tokens,
  renderToken,
}: {
  shell: Shell;
  tokens: AgentTokenDto[];
  /** The existing token form, which shows the command with its secret once created. */
  renderToken: (client: Client) => ReactNode;
}) {
  const { org } = useOrg();
  const [tool, setTool] = useState<SetupToolId | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [, tick] = useState(0);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);

  const client = CLIENTS.find((c) => c.id === tool);
  const mcpSeen = (list: AgentTokenDto[]) =>
    client
      ? latestSeen(
          tokensFor(client, list)
            .filter((t) => t.status === 'ACTIVE')
            .map((t) => t.lastUsedAt),
        )
      : null;
  const studioSeen = (list: StudioTokenDto[]) => latestSeen(list.map((t) => t.lastUsedAt));

  const watched = useQuery({
    queryKey: tokensKey(org.id),
    queryFn: () => apiFetch<AgentTokenListDto>(`/orgs/${org.id}/agent-tokens`),
    enabled: tool !== null && tool !== 'cli',
    refetchInterval: (query) =>
      pollInterval(
        setupStatus(mcpSeen(query.state.data?.items ?? []), startedAt, Date.now()),
        query.state.error,
      ),
  });
  const studioWatch = useQuery({
    queryKey: ['orgs', org.id, 'studio'] as const,
    queryFn: async () =>
      (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${org.id}/studio/tokens`)).items,
    enabled: tool === 'cli',
    refetchInterval: (query) =>
      pollInterval(
        setupStatus(studioSeen(query.state.data ?? []), startedAt, Date.now()),
        query.state.error,
      ),
  });

  const lastSeen =
    tool === 'cli' ? studioSeen(studioWatch.data ?? []) : mcpSeen(watched.data?.items ?? tokens);
  const status = tool ? setupStatus(lastSeen, startedAt, Date.now()) : null;
  // Re-render once a second-ish so "Waiting" can flip to the timeout state without a refetch.
  useEffect(() => {
    if (status?.kind !== 'waiting') return;
    const timer = window.setInterval(() => tick((n) => n + 1), 5000);
    return () => window.clearInterval(timer);
  }, [status?.kind]);

  function pick(id: SetupToolId) {
    setTool(id);
    setStartedAt(Date.now());
  }
  const retry = () => {
    setStartedAt(Date.now());
    void (tool === 'cli' ? studioWatch.refetch() : watched.refetch());
  };
  const toolName = SETUP_TOOLS.find((t) => t.id === tool)?.name ?? '';
  const commands = origin ? cliCommands(origin) : null;

  return (
    <ol className="space-y-5">
      <Step n={1} title="Pick your tool">
        <ToolCards value={tool} onPick={pick} />
      </Step>
      {tool ? (
        <>
          <Step n={2} title={tool === 'cli' ? 'Install the CLI' : `Connect ${toolName}`}>
            {tool === 'cli' ? (
              <>
                {commands ? (
                  <CopyBlock
                    label="install command"
                    value={shell === 'windows' ? commands.windows : commands.mac}
                  />
                ) : null}
                <p className="text-xs text-fg-3">
                  Needs Node 20 or newer. Then run <code>shiplua bridge</code> and enter its code in
                  Studio (shipLua panel, Agent).
                </p>
              </>
            ) : client ? (
              <>
                <p className="text-xs text-fg-3">
                  Create a token below. It shows the command to copy for {client.name} once.
                </p>
                {renderToken(client)}
              </>
            ) : null}
          </Step>
          <Step n={3} title="Check the connection">
            {status ? (
              <StatusLine status={status} name={toolName} lastSeen={lastSeen} onRetry={retry} />
            ) : null}
            {tool === 'cli' ? (
              <Button type="button" variant="secondary" size="sm" onClick={retry}>
                Check now
              </Button>
            ) : null}
          </Step>
        </>
      ) : null}
    </ol>
  );
}
