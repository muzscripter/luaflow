'use client';

import type { GameAllowanceDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { Check, Download, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useStudioTokens } from '@/components/app/add-from-studio';
import { useOrg } from '@/components/app/org-context';
import { PLUGIN_DOWNLOAD } from '@/lib/system-status';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { apiFetch } from '@/lib/api';
import { MCP_INSTALL_COMMAND, newlyConnectedGame } from '@/lib/live-connect';
import { useProjects } from '@/lib/queries';

/**
 * Connect a game, live: get the plugin (or the AI-tool command), then wait for Studio. Flips to
 * "Connected: <game>" when the plugin links. The sign-in code still shows in the plugin and is
 * approved in the browser tab it opens; the server checks the plan's game limit on that approve.
 */
export function LiveConnectStep({ onConnected }: { onConnected?: (projectId: string) => void }) {
  const { org, href } = useOrg();
  const tokens = useStudioTokens(org.id, true);
  const projects = useProjects(org.id);
  const allowance = useQuery({
    queryKey: ['orgs', org.id, 'projects', 'allowance'],
    queryFn: () => apiFetch<GameAllowanceDto>(`/orgs/${org.id}/projects/allowance`),
  });
  const { refetch } = projects;
  useEffect(() => {
    const timer = window.setInterval(() => void refetch(), 3000);
    return () => window.clearInterval(timer);
  }, [refetch]);

  // What existed when the step opened; anything new afterwards is the game Studio connected.
  const [before, setBefore] = useState<{
    tokenIds: Set<string>;
    projectIds: Set<string>;
  } | null>(null);
  useEffect(() => {
    if (tokens.data && projects.data) {
      setBefore(
        (current) =>
          current ?? {
            tokenIds: new Set(tokens.data.map((t) => t.id)),
            projectIds: new Set(projects.data.map((p) => p.id)),
          },
      );
    }
  }, [tokens.data, projects.data]);
  const connected = newlyConnectedGame(before, tokens.data ?? [], projects.data ?? []);
  const connectedId = connected?.projectId;
  useEffect(() => {
    if (connectedId) onConnected?.(connectedId);
  }, [connectedId, onConnected]);

  if (connected) {
    return (
      <div role="status" className="rounded-lg bg-ok/[0.06] p-4 hairline">
        <p className="flex items-center gap-2 font-medium text-fg">
          <Check className="size-4 text-ok" aria-hidden />
          Connected: {connected.name}
        </p>
        <Button asChild size="sm" variant="primary" className="mt-3">
          <Link href={href(`/experiences/${connected.projectId}`)}>Open {connected.name}</Link>
        </Button>
      </div>
    );
  }

  // The plan's one game is already added: say so, rather than "Your plan is full".
  const existing = projects.data?.find((p) => p.status === 'ACTIVE');
  if (allowance.data && !allowance.data.canAdd && existing) {
    return (
      <div role="status" className="rounded-lg bg-ok/[0.06] p-4 text-sm hairline">
        <p className="flex items-center gap-2 font-medium text-fg">
          <Check className="size-4 text-ok" aria-hidden />
          {existing.name} is added
        </p>
        <p className="mt-1 text-fg-2">Open it to connect its Roblox numbers.</p>
        <Button asChild size="sm" variant="primary" className="mt-3">
          <Link href={href(`/experiences/${existing.id}`)}>Open {existing.name}</Link>
        </Button>
      </div>
    );
  }

  if (allowance.data && !allowance.data.canAdd) {
    return (
      <div className="rounded-lg bg-bg-subtle p-4 text-sm hairline">
        <p className="font-medium text-fg">Your plan is full</p>
        <p className="mt-1 text-fg-2">
          The {allowance.data.planName} plan includes {allowance.data.limit ?? 0}{' '}
          {allowance.data.limit === 1 ? 'game' : 'games'}. Upgrade to connect another.
        </p>
        <Button asChild size="sm" variant="primary" className="mt-3">
          <Link href={href('/billing')}>Upgrade</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="font-medium text-fg">1. Get the Roblox Studio plugin</p>
        <Button asChild size="sm" variant="primary" className="mt-2">
          <a href={PLUGIN_DOWNLOAD} download>
            <Download aria-hidden />
            Download the plugin
          </a>
        </Button>
        <p className="mt-1.5 text-xs text-fg-3">
          Put it in your Studio Plugins folder, then restart Studio.{' '}
          <Link
            href={href('/download#download')}
            className="text-fg-2 underline underline-offset-4"
          >
            Install steps
          </Link>
        </p>
      </div>
      <div>
        <p className="font-medium text-fg">Or connect your AI tool</p>
        <CopyBlock value={MCP_INSTALL_COMMAND} label="Copy the MCP command" className="mt-2" />
        <p className="mt-1.5 text-xs text-fg-3">
          Needs the shipLua CLI.{' '}
          <Link href="/docs/ai-setup" className="text-fg-2 underline underline-offset-4">
            How to install it
          </Link>
        </p>
      </div>
      <div>
        <p className="font-medium text-fg">2. Open your game and press Connect</p>
        <p className="mt-1 text-fg-2">
          The plugin shows a code. Approve it in the browser tab it opens.
        </p>
      </div>
      <p
        role="status"
        className="flex items-center gap-2 rounded-md bg-bg-subtle px-3 py-2 text-fg-2 hairline"
      >
        <Loader2 className="size-4 animate-spin text-brand" aria-hidden />
        Waiting for Studio…
      </p>
    </div>
  );
}
