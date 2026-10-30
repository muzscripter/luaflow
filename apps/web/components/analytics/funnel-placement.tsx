'use client';

import { Bot, Plug, Terminal } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Skeleton } from '@/components/ui/misc';
import { useAiConnection } from '@/lib/ai-connection';

/**
 * How the TrackFunnelStep calls get into the game. With a connected tool (Studio plugin, or an
 * MCP / CLI token that has been used) it points at the existing funnel setup flow in that tool;
 * the tool shows the edits and applies them only after the person approves. Without one it
 * offers to connect, and the template code stays behind "Show manual code".
 */
export function FunnelPlacement({
  projectId,
  luau,
  prompt,
}: {
  projectId: string;
  /** null when the funnel uses events the game already sends (no template). */
  luau: string | null;
  prompt: string | null;
}) {
  const { org, href } = useOrg();
  const { pending, connection } = useAiConnection(org.id, projectId);
  const connected = connection.plugin !== null || connection.tool !== null;

  return (
    <div className="space-y-3">
      {pending ? (
        <Skeleton className="h-20 w-full" />
      ) : connected ? (
        <div className="rounded-lg bg-bg-subtle p-3.5 hairline">
          <p className="text-sm font-medium text-fg">Let your AI tool place the tracking code</p>
          <p className="mt-0.5 text-xs text-fg-3">
            It shows you each edit first and changes the place only after you approve.
          </p>
          <ul className="mt-3 space-y-2.5 text-xs text-fg-2">
            {connection.plugin ? (
              <li className="flex gap-2">
                <Plug aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
                <span>
                  <span className="font-medium text-fg">Studio plugin</span> (
                  {connection.plugin.label}): open shipLua, then Grow › Funnels.
                </span>
              </li>
            ) : null}
            {connection.tool ? (
              <>
                <li className="flex gap-2">
                  <Terminal aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p>
                      <span className="font-medium text-fg">CLI</span>: in your Rojo or Argon
                      project folder, run
                    </p>
                    <CopyBlock value="shiplua setup funnel" label="CLI command" />
                  </div>
                </li>
                {prompt ? (
                  <li className="flex gap-2">
                    <Bot aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p>
                        <span className="font-medium text-fg">{connection.tool.label}</span>: paste
                        this task. It uses the shipLua MCP tools.
                      </p>
                      <CopyBlock value={prompt} label="task prompt" />
                    </div>
                  </li>
                ) : null}
              </>
            ) : null}
          </ul>
        </div>
      ) : (
        <div className="rounded-lg bg-bg-subtle p-3.5 hairline">
          <p className="text-sm font-medium text-fg">Connect your AI tool</p>
          <p className="mt-0.5 text-xs text-fg-3">
            Claude Code, Codex, Cursor, the shipLua CLI or the Studio plugin can add the
            TrackFunnelStep calls to your game for you, after you approve each edit.{' '}
            <LearnMore href="/docs/ai-setup" />
          </p>
          <Button asChild size="sm" variant="secondary" className="mt-3">
            <Link href={href('/settings?tab=studio#ai-tools')}>Open Settings › AI tools</Link>
          </Button>
        </div>
      )}
      {luau ? (
        <details className="group text-xs">
          <summary className="cursor-pointer text-fg-2 select-none hover:text-fg">
            Show manual code
          </summary>
          <div className="mt-2">
            <CopyBlock value={luau} label="Luau" />
          </div>
        </details>
      ) : (
        <p className="text-xs text-fg-3">
          These steps use events your game already sends, so there is no template to add.
        </p>
      )}
    </div>
  );
}
