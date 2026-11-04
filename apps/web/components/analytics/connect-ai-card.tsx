'use client';

import { Bot, Plug, Terminal } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { Button } from '@/components/ui/button';

/**
 * "Connect your AI tool": the three ways an AI tool can add tracking code to a game for the
 * person. Shown instead of template Luau when none of their tools is connected or running.
 */
export function ConnectAiCard({
  title = 'Connect your AI tool',
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  const { href } = useOrg();
  const ways = [
    {
      icon: Terminal,
      name: 'shipLua CLI',
      text: (
        <>
          Install it, then run <code className="font-mono text-fg">shiplua chat</code> in your Rojo
          or Argon project folder.
        </>
      ),
      link: { label: 'Install', href: '/install' },
    },
    {
      icon: Bot,
      name: 'Claude Code, Codex or Cursor',
      text: 'Add the shipLua MCP server with a drafting token.',
      link: null,
    },
    {
      icon: Plug,
      name: 'Studio plugin',
      text: 'Install it, sign in from Studio and keep the shipLua panel open.',
      link: { label: 'Install', href: '/install' },
    },
  ];
  return (
    <div className="rounded-lg bg-bg-subtle p-3.5 hairline">
      <p className="text-sm font-medium text-fg">{title}</p>
      <p className="mt-0.5 text-xs text-fg-3">
        {children ?? (
          <>
            Your AI tool reads your game and adds the TrackFunnelStep calls in the right places. You
            approve each edit first. <LearnMore href="/docs/ai-setup" />
          </>
        )}
      </p>
      <ul className="mt-3 space-y-2.5 text-xs text-fg-2">
        {ways.map((way) => (
          <li key={way.name} className="flex gap-2">
            <way.icon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
            <span className="min-w-0">
              <span className="font-medium text-fg">{way.name}</span>: {way.text}
              {way.link ? (
                <>
                  {' '}
                  <Link href={way.link.href} className="underline underline-offset-2 hover:text-fg">
                    {way.link.label}
                  </Link>
                </>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <Button asChild size="sm" variant="secondary" className="mt-3">
        <Link href={href('/settings?tab=ai#ai-tools')}>Open Settings › AI tools</Link>
      </Button>
    </div>
  );
}
