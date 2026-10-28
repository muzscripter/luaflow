'use client';

import type {
  AgentTokenListDto,
  ConnectionDto,
  ProjectDto,
  StudioTokenDto,
} from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { Cloud, Code2, Loader2, MonitorPlay, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { RobloxMark } from '@/components/auth/social-sign-in';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { errorMessage, useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useConversationMutations } from '@/lib/conversations';
import { timeAgo } from '@/lib/format';

/*
 * The ways to connect a game, side by side, each with its real state from the server:
 *  - Roblox Studio: the ShipLua plugin, signed in with a code. "Connected" only when the server
 *    holds a Studio sign-in for this studio, "active" only when it was used in the last minutes.
 *    While someone is setting it up, the card checks every few seconds; when a Studio appears it
 *    says so and opens an Agent conversation with the status and next steps.
 *  - Roblox Cloud: OAuth or an Open Cloud key, for Roblox's own analytics.
 *  - ShipLua SDK: for when Cloud permissions aren't available (group games, no owner access).
 * Coding agents over MCP are shown too, from whether a token was ever used, never assumed.
 */

/** The server records last use at most every five minutes. */
const ACTIVE_MS = 12 * 60_000;
const OPENED_KEY = 'shiplua:studio-connected-chat';

export function ConnectPaths({
  connections,
  projects,
  onPickCloud,
}: {
  connections: ConnectionDto[];
  projects: ProjectDto[];
  onPickCloud: () => void;
}) {
  const { org, can, href } = useOrg();
  const [waiting, setWaiting] = useState(false);
  const studios = useQuery({
    queryKey: ['orgs', org.id, 'studio'],
    queryFn: async () =>
      (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${org.id}/studio/tokens`)).items,
    refetchInterval: waiting ? 4000 : 60_000,
  });
  const tokens = useQuery({
    queryKey: ['orgs', org.id, 'agent-tokens'],
    queryFn: () => apiFetch<AgentTokenListDto>(`/orgs/${org.id}/agent-tokens`),
    enabled: can('connection.read'),
  });

  const studioList = studios.data ?? [];
  const latest = [...studioList].sort((a, b) =>
    (b.lastUsedAt ?? b.createdAt).localeCompare(a.lastUsedAt ?? a.createdAt),
  )[0];
  const activeStudio =
    latest && Date.now() - new Date(latest.lastUsedAt ?? latest.createdAt).getTime() < ACTIVE_MS
      ? latest
      : undefined;
  const cloud = connections.filter((c) => c.status === 'ACTIVE' || c.status === 'DEGRADED');
  const cloudFailing = connections.filter((c) => c.status === 'EXPIRED' || c.status === 'ERROR');
  const mcpUsed = (tokens.data?.items ?? []).filter((t) => t.status === 'ACTIVE' && t.lastUsedAt);
  const firstProject = projects.find((p) => p.status !== 'ARCHIVED');

  useStudioArrival({ studios: studioList, waiting, onArrived: () => setWaiting(false) });

  return (
    <section aria-labelledby="connect-heading" className="space-y-3">
      <h2 id="connect-heading" className="text-sm font-medium text-fg">
        Ways to connect a game
      </h2>
      <div className="grid gap-3 lg:grid-cols-3">
        <PathCard
          icon={<MonitorPlay className="size-4" aria-hidden />}
          title="Roblox Studio"
          subtitle="The ShipLua plugin reads your place and scripts while you work."
          state={
            studios.isPending
              ? { tone: 'idle', label: 'Checking…' }
              : activeStudio
                ? { tone: 'ok', label: `Connected · ${activeStudio.project.name}` }
                : latest
                  ? {
                      tone: 'warn',
                      label: `Signed in, last seen ${timeAgo(latest.lastUsedAt ?? latest.createdAt)}`,
                    }
                  : waiting
                    ? { tone: 'idle', label: 'Waiting for Studio…', spinning: true }
                    : { tone: 'idle', label: 'Not connected' }
          }
        >
          {latest ? (
            <p className="text-xs text-fg-3">
              {activeStudio
                ? 'Studio is signed in and talking to ShipLua now.'
                : 'Open the place in Studio and the plugin reconnects by itself.'}
            </p>
          ) : (
            <ol className="list-decimal space-y-1 pl-4 text-xs text-fg-2">
              <li>
                Install the plugin with the one-line command in{' '}
                <Link href={href('/settings?tab=studio')} className="underline underline-offset-4">
                  Settings › Studio
                </Link>
                .
              </li>
              <li>Open your place and press Connect in the ShipLua panel.</li>
              <li>Approve the code it shows. This card turns green on its own.</li>
            </ol>
          )}
          <div className="mt-auto flex flex-wrap gap-2 pt-2">
            {!latest && can('studio.connect') ? (
              <Button
                size="sm"
                variant={waiting ? 'secondary' : 'primary'}
                onClick={() => setWaiting((on) => !on)}
              >
                {waiting ? 'Stop waiting' : 'I’m setting it up'}
              </Button>
            ) : null}
            {latest ? <StudioChatButton studio={latest} active={Boolean(activeStudio)} /> : null}
          </div>
        </PathCard>

        <PathCard
          icon={<RobloxMark className="size-4" />}
          title="Roblox Cloud"
          subtitle="Roblox’s own analytics, products and game passes, read-only."
          state={
            cloudFailing.length > 0
              ? { tone: 'danger', label: `${cloudFailing.length} needs reconnecting` }
              : cloud.length > 0
                ? { tone: 'ok', label: `${cloud.length} connected` }
                : { tone: 'idle', label: 'Not connected' }
          }
        >
          <p className="text-xs text-fg-2">
            Sign in with Roblox and pick experiences, or paste an Open Cloud API key. You need to
            own the game, or be allowed by the group owner.
          </p>
          <div className="mt-auto pt-2">
            <Button size="sm" variant="secondary" onClick={onPickCloud}>
              <Cloud aria-hidden />
              Connect with Roblox
            </Button>
          </div>
        </PathCard>

        <PathCard
          icon={<Code2 className="size-4" aria-hidden />}
          title="ShipLua SDK"
          subtitle="No Roblox permissions needed. Your game sends its own events."
          state={{ tone: 'idle', label: 'Per experience' }}
        >
          <p className="text-xs text-fg-2">
            Best for group games you can’t get analytics access to. Drop one module in your game
            with a key from the experience’s Integration page.
          </p>
          <p className="text-xs text-fg-3">
            Coding agents (MCP):{' '}
            {mcpUsed.length > 0
              ? `connected, last used ${timeAgo(mcpUsed[0]!.lastUsedAt!)}`
              : 'no agent has connected yet'}
          </p>
          <div className="mt-auto pt-2">
            {firstProject ? (
              <Button asChild size="sm" variant="secondary">
                <Link href={href(`/experiences/${firstProject.id}/integration`)}>
                  Set up the SDK
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm" variant="secondary">
                <Link href={href('/new')}>Add an experience first</Link>
              </Button>
            )}
          </div>
        </PathCard>
      </div>
    </section>
  );
}

function PathCard({
  icon,
  title,
  subtitle,
  state,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  state: { tone: 'ok' | 'warn' | 'danger' | 'idle'; label: string; spinning?: boolean };
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'group/path flex flex-col gap-2 rounded-xl bg-surface p-4 hairline shadow-panel transition-[box-shadow,transform] duration-200',
        'hover:shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent)_35%,transparent),0_8px_24px_-12px_color-mix(in_srgb,var(--color-accent)_40%,transparent)]',
        'focus-within:shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent)_45%,transparent),0_8px_24px_-12px_color-mix(in_srgb,var(--color-accent)_45%,transparent)]',
        'motion-reduce:transition-none motion-reduce:hover:transform-none',
      )}
    >
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-md bg-surface-3 text-fg hairline transition-colors group-hover/path:bg-accent/10 group-hover/path:text-accent motion-reduce:transition-none">
          {icon}
        </span>
        <p className="text-sm font-medium text-fg">{title}</p>
      </div>
      <p className="text-xs leading-5 text-fg-3">{subtitle}</p>
      <p
        className={cn(
          'inline-flex items-center gap-1.5 text-xs',
          state.tone === 'danger' ? 'text-danger' : 'text-fg-2',
        )}
        role="status"
      >
        {state.spinning ? (
          <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <StatusDot tone={state.tone} />
        )}
        {state.label}
      </p>
      <div className="flex min-h-0 flex-1 flex-col gap-2">{children}</div>
    </div>
  );
}

/** Opens an Agent conversation that knows a Studio is connected and lists next steps. */
function StudioChatButton({ studio, active }: { studio: StudioTokenDto; active: boolean }) {
  const { open, pending } = useStudioChat();
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => open(studio, active)}>
      <Sparkles aria-hidden />
      Next steps with the Agent
    </Button>
  );
}

function studioPrompt(studio: StudioTokenDto, active: boolean): string {
  return [
    `Roblox Studio is ${active ? 'connected to ShipLua right now' : 'signed in to ShipLua but not active at the moment'} for ${studio.project.name} (signed in by ${studio.user.displayName}).`,
    'Using only what ShipLua can see, tell me the connection status for this experience: Studio plugin, Roblox Cloud access, and SDK events.',
    'Then give me the next 3 setup steps in order, and offer to create tasks for them.',
  ].join(' ');
}

function useStudioChat() {
  const { org, csrfToken, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const { start } = useConversationMutations(org.id, csrfToken);
  return {
    pending: start.isPending,
    open: (studio: StudioTokenDto, active: boolean) => {
      if (!can('agent.run.create')) {
        router.push(href('/ai'));
        return;
      }
      start.mutate(
        { text: studioPrompt(studio, active), projectId: studio.project.id },
        {
          onSuccess: ({ conversation }) => router.push(href(`/ai?c=${conversation.id}`)),
          onError: (error) => toast.error('Couldn’t open the conversation', errorMessage(error)),
        },
      );
    },
  };
}

/**
 * While someone waits for Studio, notices the moment a new Studio sign-in appears, says so,
 * and opens the Agent conversation once (remembered per sign-in, so a reload doesn't repeat it).
 */
function useStudioArrival({
  studios,
  waiting,
  onArrived,
}: {
  studios: StudioTokenDto[];
  waiting: boolean;
  onArrived: () => void;
}) {
  const toast = useToast();
  const chat = useStudioChat();
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(studios.map((s) => s.id));
    if (known.current === null || !waiting) {
      known.current = ids;
      return;
    }
    const fresh = studios.find((s) => !known.current!.has(s.id));
    known.current = ids;
    if (!fresh) return;
    onArrived();
    toast.success(`Studio connected: ${fresh.project.name}`, 'Opening the Agent with next steps…');
    if (readOpened() === fresh.id) return;
    try {
      sessionStorage.setItem(OPENED_KEY, fresh.id);
    } catch {
      // Private mode: the conversation may open again after a reload; harmless.
    }
    chat.open(fresh, true);
  }, [studios, waiting]);
}

function readOpened(): string | null {
  try {
    return sessionStorage.getItem(OPENED_KEY);
  } catch {
    return null;
  }
}
