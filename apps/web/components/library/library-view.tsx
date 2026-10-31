'use client';

import type { ConversationSummaryDto, LibraryItemDto, ProjectDto } from '@luaflow/contracts';
import { Boxes, MessageSquare, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { DocsList } from '@/components/library/docs-list';
import { LibraryRow } from '@/components/library/library-row';
import { SearchResults } from '@/components/library/search-results';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Kbd, Panel, Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { displayTitle, useConversations } from '@/lib/conversations';
import { useDebounced, useLibrary } from '@/lib/library';
import { useProjects } from '@/lib/queries';

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'conversations', label: 'Conversations' },
  { value: 'experiences', label: 'Experiences' },
  { value: 'docs', label: 'Docs' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export function LibraryView({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const fromSection = TABS.find((t) => t.value === params.get('section'))?.value;
  const fromTab = TABS.find((t) => t.value === params.get('tab'))?.value;
  const tab: Tab = fromSection ?? fromTab ?? 'all';
  const [q, setQ] = useState(params.get('q') ?? '');
  const debounced = useDebounced(q);

  // "/" jumps to search, like most tools with a library.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      document.getElementById('library-search')?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function go(next: { tab?: Tab }) {
    const search = new URLSearchParams(params.toString());
    if (embedded) search.set('tab', 'library');
    if (next.tab && next.tab !== 'all') search.set('section', next.tab);
    else search.delete('section');
    if (!embedded && next.tab) search.set('tab', next.tab);
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <div
      className={
        embedded ? 'min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6' : undefined
      }
    >
      {embedded ? null : (
        <PageHeader
          title="Library"
          description="Specs, plans, reports and other docs, your conversations and the experiences you work on. Drag a doc into a chat to hand it to the AI."
          help={{
            title: 'Library',
            body: 'Docs, conversations and experiences the agent can read. Drag a doc into a chat to attach it.',
            href: '/docs/ai-tools',
          }}
        />
      )}
      <div className={embedded ? 'space-y-4' : undefined}>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3"
            aria-hidden
          />
          <Input
            id="library-search"
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setQ('');
            }}
            placeholder="Search conversations, experiences, docs, tasks, updates and more"
            aria-label="Search the studio"
            maxLength={100}
            className="h-10 pr-10 pl-9"
          />
          {q ? null : (
            <span className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 sm:block">
              <Kbd>/</Kbd>
            </span>
          )}
        </div>

        {debounced.trim() ? (
          <SearchResults q={debounced} />
        ) : (
          <>
            <SegmentedTabs tabs={TABS} value={tab} onChange={(next) => go({ tab: next })} />
            {tab === 'all' ? <AllWork /> : null}
            {tab === 'conversations' ? <AllConversations /> : null}
            {tab === 'experiences' ? <AllExperiences /> : null}
            {tab === 'docs' ? <DocsList /> : null}
          </>
        )}
      </div>
    </div>
  );
}

function AllWork() {
  const { org, href } = useOrg();
  const library = useLibrary(org.id);
  return (
    <QueryState query={library} loading={<Skeleton className="h-64 w-full" />}>
      {({ pinned, recent }) =>
        pinned.length === 0 && recent.length === 0 ? (
          <EmptyState
            title="Nothing here yet"
            icon={MessageSquare}
            action={
              <Button asChild variant="secondary" size="sm">
                <Link href={href('/ai')}>
                  <Plus aria-hidden />
                  Ask shipLua something
                </Link>
              </Button>
            }
          >
            Conversations you start and experiences you open show up here. Pin the ones you use most
            and they stay at the top and in the sidebar.
          </EmptyState>
        ) : (
          <div className="space-y-4">
            {pinned.length > 0 ? <ItemPanel title="Pinned" items={pinned} /> : null}
            <ItemPanel
              title="Recent"
              items={recent}
              empty="Everything you've touched lately is pinned."
            />
          </div>
        )
      }
    </QueryState>
  );
}

function ItemPanel({
  title,
  items,
  empty,
}: {
  title: string;
  items: LibraryItemDto[];
  empty?: string;
}) {
  return (
    <Panel title={title} bodyClassName="p-0">
      {items.length === 0 ? (
        <p className="px-4 py-3 text-sm text-fg-3">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <LibraryRow key={`${item.kind}:${item.id}`} item={item} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

const conversationItem = (conversation: ConversationSummaryDto): LibraryItemDto => ({
  kind: 'conversation',
  id: conversation.id,
  title: displayTitle(conversation),
  project: conversation.context.project,
  pinned: conversation.pinned,
  at: conversation.lastMessageAt,
  answering: conversation.answering,
});

function AllConversations() {
  const { org, href } = useOrg();
  const conversations = useConversations(org.id, '');
  return (
    <QueryState query={conversations} loading={<Skeleton className="h-64 w-full" />}>
      {(items) =>
        items.length === 0 ? (
          <EmptyState
            title="No conversations yet"
            icon={MessageSquare}
            action={
              <Button asChild variant="secondary" size="sm">
                <Link href={href('/ai')}>Start one</Link>
              </Button>
            }
          >
            Ask about your updates, tasks, findings or game numbers. Only you see your
            conversations.
          </EmptyState>
        ) : (
          <ItemPanel
            title={`${items.length} conversation${items.length === 1 ? '' : 's'}`}
            items={items.map(conversationItem)}
          />
        )
      }
    </QueryState>
  );
}

function AllExperiences() {
  const { org, href } = useOrg();
  const projects = useProjects(org.id);
  const library = useLibrary(org.id);
  const marks = new Map(
    [...(library.data?.pinned ?? []), ...(library.data?.recent ?? [])]
      .filter((item) => item.kind === 'experience')
      .map((item) => [item.id, item]),
  );
  const toItem = (project: ProjectDto): LibraryItemDto => ({
    kind: 'experience',
    id: project.id,
    title: project.name,
    project: null,
    pinned: marks.get(project.id)?.pinned ?? false,
    at: marks.get(project.id)?.at ?? null,
    answering: false,
  });
  return (
    <QueryState query={projects} loading={<Skeleton className="h-64 w-full" />}>
      {(items) => {
        const active = items.filter((project) => project.status === 'ACTIVE');
        if (active.length === 0) {
          return (
            <EmptyState
              title="No experiences yet"
              icon={Boxes}
              action={
                <Button asChild variant="secondary" size="sm">
                  <Link href={href('/experiences')}>Add your game</Link>
                </Button>
              }
            >
              Add a Roblox experience to keep its code reviews, findings and numbers together.
            </EmptyState>
          );
        }
        // Pinned first, then the ones opened most recently, then by name.
        const sorted = active
          .map(toItem)
          .sort(
            (a, b) =>
              Number(b.pinned) - Number(a.pinned) ||
              (b.at ?? '').localeCompare(a.at ?? '') ||
              a.title.localeCompare(b.title),
          );
        return (
          <ItemPanel
            title={`${sorted.length} experience${sorted.length === 1 ? '' : 's'}`}
            items={sorted}
          />
        );
      }}
    </QueryState>
  );
}
