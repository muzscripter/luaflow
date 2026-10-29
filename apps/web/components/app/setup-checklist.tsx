'use client';

import { ArrowRight, Check, Sparkles, UserPlus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { NewReleaseDialog } from '@/components/work/release-parts';
import { cn } from '@/lib/cn';
import { useConversations } from '@/lib/conversations';
import { useConnections, useMembers, useProjects } from '@/lib/queries';
import { AddGameButton } from './add-game-wizard';
import { useOrg } from './org-context';

interface Step {
  key: string;
  title: string;
  body: string;
  done: boolean;
  action: ReactNode;
}

const dismissKey = (orgId: string) => `shiplua:setup-hidden:${orgId}`;

/**
 * Getting started, from what is really set up: Roblox connected, a game added, a first question
 * asked, a release planned, the team invited. Each step has the button that does it. Hidden once
 * everything is done, or when the member hides it.
 */
export function SetupChecklist({ hasReleases }: { hasReleases: boolean }) {
  const { org, href, can } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const projects = useProjects(org.id);
  const connections = useConnections(org.id, can('connection.read'));
  const conversations = useConversations(org.id, '');
  const members = useMembers(org.id);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(dismissKey(org.id)) === '1');
    } catch {
      setHidden(false);
    }
  }, [org.id]);

  const loaded = projects.data && conversations.data && members.data;
  if (hidden || !loaded) return null;

  const roblox = (connections.data?.items ?? []).some(
    (c) => c.status === 'ACTIVE' || c.status === 'DEGRADED',
  );
  const games = projects.data.filter((p) => p.status === 'ACTIVE').length > 0;
  const steps: Step[] = [
    {
      key: 'roblox',
      title: 'Connect Roblox',
      body: 'Signing in with Roblox only proves who you are. Connect Roblox to this studio so shipLua can read players, retention and crashes. No passwords or cookies, ever.',
      done: roblox,
      action: can('connection.create') ? (
        <Button asChild size="sm" variant={roblox ? 'ghost' : 'primary'}>
          <Link href={href('/integrations')}>
            {roblox ? 'Manage' : 'Connect Roblox'} <ArrowRight aria-hidden />
          </Link>
        </Button>
      ) : (
        <span className="text-xs text-fg-3">An owner or admin connects it.</span>
      ),
    },
    {
      key: 'game',
      title: 'Add your game',
      body: 'One wizard: pick the game on Roblox, open it in Studio, or enter a universe ID. Signing in is not this step.',
      done: games,
      action: games ? (
        <Button asChild size="sm" variant="ghost">
          <Link href={href('/experiences')}>View games</Link>
        </Button>
      ) : (
        <>
          <AddGameButton size="sm" />
          <Button asChild size="sm" variant="ghost">
            <Link href={href('/download#download')}>Get the plugin</Link>
          </Button>
        </>
      ),
    },
    {
      key: 'ask',
      title: 'Ask shipLua something',
      body: 'Try “What should I fix before the next update?” It answers from your own data and shows where each number came from.',
      done: conversations.data.length > 0,
      action: (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            const box = document.getElementById('home-composer');
            if (box) box.focus();
            else router.push(href('/ai'));
          }}
        >
          <Sparkles aria-hidden />
          Ask
        </Button>
      ),
    },
    {
      key: 'release',
      title: 'Plan your next update',
      body: 'Give it a name and a date. shipLua tracks how ready it is and what changed after it shipped.',
      done: hasReleases,
      action: can('release.manage') ? (
        <NewReleaseDialog
          onCreated={(id) => router.push(href(`/updates/${id}`))}
          trigger={
            <Button size="sm" variant="ghost">
              New update
            </Button>
          }
        />
      ) : null,
    },
    {
      key: 'team',
      title: 'Invite your team',
      body: 'Developers, a producer or an analyst. Each role sees and changes only what it should.',
      done: members.data.length > 1,
      action: can('member.invite') ? (
        <Button asChild size="sm" variant="ghost">
          <Link href={href('/team')}>
            <UserPlus aria-hidden /> Invite
          </Link>
        </Button>
      ) : null,
    },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  const hide = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(dismissKey(org.id), '1');
    } catch {
      // Hidden for this visit only.
    }
    toast({
      title: 'Setup steps hidden',
      description: 'Refresh the page or clear site data for this studio to show them again.',
      tone: 'info',
    });
  };

  return (
    <section aria-labelledby="setup-title">
      <header className="mb-2 flex items-center gap-3 px-0.5">
        <h2 id="setup-title" className="text-[13px] font-medium">
          Get set up
        </h2>
        <span className="font-mono text-xs text-fg-3">
          {done} of {steps.length}
        </span>
        <span className="h-1 max-w-48 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <span
            className="block h-full rounded-full bg-brand"
            style={{ width: `${(done / steps.length) * 100}%` }}
          />
        </span>
        <button
          type="button"
          onClick={hide}
          className="ml-auto rounded-md p-1 text-fg-3 hover:text-fg"
          aria-label="Hide setup steps"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      {/* Finished steps fold into one line, so the open ones carry the panel. */}
      <ol className="overflow-hidden rounded-lg bg-surface text-[13px] hairline shadow-panel">
        {done > 0 ? (
          <li className="flex items-center gap-2.5 border-b border-line px-3 py-2 text-fg-3 last:border-b-0">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-fg text-bg">
              <Check className="size-3" aria-hidden />
            </span>
            <span className="min-w-0 truncate">
              Done:{' '}
              {steps
                .filter((step) => step.done)
                .map((step) => step.title)
                .join(', ')}
            </span>
          </li>
        ) : null}
        {steps.map((step, index) =>
          step.done ? null : (
            <li
              key={step.key}
              className="flex flex-col gap-2 border-b border-line px-3 py-2.5 last:border-b-0 sm:flex-row sm:items-center sm:gap-3"
            >
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-2xs',
                  step.done ? 'bg-fg text-bg' : 'text-fg-3 hairline',
                )}
              >
                {step.done ? <Check className="size-3.5" aria-label="Done" /> : index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-fg">{step.title}</p>
                <p className="mt-0.5 text-xs text-fg-3">{step.body}</p>
              </div>
              {step.action}
            </li>
          ),
        )}
      </ol>
      <p className="mt-2 flex items-center gap-2 px-1 text-2xs text-fg-3">
        <UserPlus aria-hidden className="size-3.5" />
        Joining someone else’s studio? Open the invite link they sent you.
      </p>
    </section>
  );
}
