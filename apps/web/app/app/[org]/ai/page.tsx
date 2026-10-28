'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { FeatureHelp } from '@/components/app/feature-help';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { LibraryView } from '@/components/library/library-view';
import { Conversations } from '@/components/ops/conversations';
import { Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useAgents } from '@/lib/agents';

/** The AI workspace: conversations at full height, scoped to the studio and what the member picks. */
function Workspace() {
  const { org, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const agents = useAgents(org.id);
  const view = params.get('c') ?? undefined;
  const library = params.get('tab') === 'library';
  const provider = agents.data?.provider;

  function openChat(next: string | undefined) {
    router.replace(next ? `${pathname}?c=${next}` : pathname, { scroll: false });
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
        <h1 className="sr-only">Brain</h1>
        <SegmentedTabs
          label="Brain"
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
            title: 'Brain',
            body: 'Asks about this studio and drafts plans for you to accept. It does not change a game on its own. The Library tab holds the docs and chats it can read. Coordinator plans live on each game’s Overview menu.',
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
