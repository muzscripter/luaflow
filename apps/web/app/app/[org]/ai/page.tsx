'use client';

import { BookOpen, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AiUnavailable } from '@/components/ai/ai-unavailable';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { DocsList } from '@/components/library/docs-list';
import { SearchResults } from '@/components/library/search-results';
import { Conversations } from '@/components/ops/conversations';
import { Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useAgents } from '@/lib/agents';
import { useDebounced } from '@/lib/library';

const TABS = [
  { value: 'chat', label: 'Conversations' },
  { value: 'docs', label: 'Docs' },
] as const;

/** The AI workspace: conversations, plus the studio docs that used to live in the library. */
function Workspace() {
  const { org, href } = useOrg();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const agents = useAgents(org.id);
  const view = params.get('c') ?? undefined;
  const tab = params.get('tab') === 'docs' || params.get('q') ? 'docs' : 'chat';
  const provider = agents.data?.provider;

  function setTab(next: 'chat' | 'docs') {
    const search = new URLSearchParams(params.toString());
    if (next === 'docs') {
      search.set('tab', 'docs');
      search.delete('c');
    } else {
      search.delete('tab');
      search.delete('q');
    }
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 sm:px-6">
        <h1 className="sr-only">Agent</h1>
        <SegmentedTabs tabs={TABS} value={tab} label="Agent" onChange={setTab} />
        <Link
          href="/docs"
          className="ml-auto inline-flex items-center gap-1.5 text-xs text-fg-2 underline-offset-4 hover:text-fg hover:underline"
        >
          <BookOpen aria-hidden className="size-3.5" />
          Product docs
        </Link>
      </div>
      {tab === 'docs' ? (
        <AgentDocs initialQuery={params.get('q') ?? ''} />
      ) : agents.isPending ? (
        <Skeleton className="m-6 h-96" />
      ) : provider === 'off' ? (
        <div className="mx-auto w-full max-w-[1200px] p-6">
          <AiUnavailable reason="server" />
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <Conversations
            layout="page"
            view={view}
            demo={provider === 'mock'}
            onSelect={(next) => {
              const search = new URLSearchParams(params.toString());
              search.delete('tab');
              search.delete('q');
              if (next) search.set('c', next);
              else search.delete('c');
              const query = search.toString();
              router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
            }}
            onOpenRun={(runId) => router.push(href(`/operations?tab=runs&run=${runId}`))}
          />
        </div>
      )}
    </div>
  );
}

function AgentDocs({ initialQuery }: { initialQuery: string }) {
  const [q, setQ] = useState(initialQuery);
  const debounced = useDebounced(q);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <PageBody className="space-y-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <Input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search docs, conversations, tasks and updates"
            aria-label="Search the studio"
            maxLength={100}
            className="h-10 pl-9"
          />
        </div>
        {debounced.trim() ? <SearchResults q={debounced} /> : <DocsList />}
      </PageBody>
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
