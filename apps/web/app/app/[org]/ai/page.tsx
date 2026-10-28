'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { FeatureHelp } from '@/components/app/feature-help';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { LibraryView } from '@/components/library/library-view';
import { BrainAlwaysOn, BrainMonitoringHistory } from '@/components/ops/brain-always-on';
import { Conversations } from '@/components/ops/conversations';
import { Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { PageBody } from '@/components/app/page-header';
import { useAgents } from '@/lib/agents';

type BrainTab = 'chat' | 'monitoring' | 'library';

/** Brain workspace: chat history, always-on monitoring, and the Library. */
function Workspace() {
  const { org, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const agents = useAgents(org.id);
  const view = params.get('c') ?? undefined;
  const tabParam = params.get('tab');
  const tab: BrainTab =
    tabParam === 'library' ? 'library' : tabParam === 'monitoring' ? 'monitoring' : 'chat';
  const provider = agents.data?.provider;

  function openChat(next: string | undefined) {
    router.replace(next ? `${pathname}?c=${next}` : pathname, { scroll: false });
  }

  function setTab(next: BrainTab) {
    if (next === 'chat') router.replace(pathname, { scroll: false });
    else router.replace(`${pathname}?tab=${next}`, { scroll: false });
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
            { value: 'monitoring', label: 'Monitoring' },
            { value: 'library', label: 'Library' },
          ]}
          value={tab}
          onChange={setTab}
        />
        <FeatureHelp
          help={{
            title: 'Brain',
            body: 'Chat with your studio’s orchestrator, keep Always on monitoring within plan limits, and open Library docs. It drafts plans for approval — it never changes a game alone.',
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
      {tab === 'library' ? (
        <LibraryView embedded />
      ) : tab === 'monitoring' ? (
        <PageBody width="narrow" className="space-y-4 py-4">
          <BrainMonitoringHistory />
        </PageBody>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {!view ? (
            <div className="border-b border-line px-4 py-3 sm:px-6">
              <div className="mx-auto max-w-2xl">
                <BrainAlwaysOn />
              </div>
            </div>
          ) : null}
          <Conversations
            layout="page"
            view={view}
            demo={provider === 'mock'}
            onSelect={openChat}
            onOpenRun={(runId) => router.push(href(`/operations?tab=runs&run=${runId}`))}
          />
        </div>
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
