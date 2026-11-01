'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { FeatureHelp } from '@/components/app/feature-help';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { AccessState } from '@/components/app/access-state';
import { useSetupGate } from '@/components/app/setup-gate';
import { LibraryView } from '@/components/library/library-view';
import { Conversations } from '@/components/ops/conversations';
import { Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useAgents } from '@/lib/agents';
import { useHostedAiBlocked } from '@/lib/ai-access';

/** The AI workspace: conversations at full height, scoped to the studio and what the member picks. */
function Workspace() {
  const { org, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const agents = useAgents(org.id);
  const hostedAiBlocked = useHostedAiBlocked(org.id);
  const view = params.get('c') ?? undefined;
  const library = params.get('tab') === 'library';
  const provider = agents.data?.provider;
  const gate = useSetupGate();

  function openChat(next: string | undefined) {
    router.replace(next ? `${pathname}?c=${next}` : pathname, { scroll: false });
  }

  if (gate.blocked) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <AccessState reason="mfa_required" />
      </div>
    );
  }
  if (agents.isPending) return <Skeleton className="m-6 h-96" />;
  if (provider === 'off') {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <AiUnavailable reason="server" />
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 sm:px-6">
        <h1 className="sr-only">Chat</h1>
        <SegmentedTabs
          label="Chat"
          tabs={[
            { value: 'chat', label: 'Chat' },
            { value: 'library', label: 'Library' },
          ]}
          value={library ? 'library' : 'chat'}
          onChange={(next) =>
            router.replace(next === 'library' ? `${pathname}?tab=library` : pathname, {
              scroll: false,
            })
          }
        />
        <FeatureHelp
          help={{
            title: 'Chat',
            body: 'Asks about this studio and drafts plans for you to accept. It does not change a game on its own. The Library tab holds the docs and chats it can read.',
            href: '/docs/ai-tools',
          }}
        />
        <Link
          href="/docs/ai-tools"
          className="text-xs text-fg-2 underline underline-offset-4 hover:text-fg"
        >
          Learn more
        </Link>
      </div>
      {!library && hostedAiBlocked ? (
        <div className="border-b border-line p-4 sm:px-6">
          <AiUnavailable reason="plan" message={hostedAiBlocked} />
        </div>
      ) : null}
      {library ? (
        <LibraryView embedded />
      ) : (
        <Conversations
          layout="page"
          view={view}
          demo={provider === 'mock'}
          onSelect={openChat}
          onOpenRun={(runId) => router.push(href(`/operations?tab=runs&run=${runId}`))}
        />
      )}
    </div>
  );
}

export default function AiWorkspacePage() {
  return (
    <Suspense>
      <Workspace />
    </Suspense>
  );
}
