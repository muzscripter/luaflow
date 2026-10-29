'use client';

import { AddGameButton } from '@/components/app/add-game-wizard';
import { FoundGames } from '@/components/app/found-games';
import { GameCards } from '@/components/app/game-cards';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { PendingExperiences } from '@/components/app/pending-experiences';
import { QueryState } from '@/components/app/query-state';
import { SamplePreview } from '@/components/app/sample-preview';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useProjects } from '@/lib/queries';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

const TABS = [
  { value: 'yours', label: 'Your games' },
  { value: 'found', label: 'Found on Roblox' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function ExperiencesView() {
  const { org } = useOrg();
  const projects = useProjects(org.id);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab: Tab = params.get('tab') === 'found' ? 'found' : 'yours';

  function setTab(next: Tab) {
    const search = new URLSearchParams(params.toString());
    if (next === 'yours') search.delete('tab');
    else search.set('tab', next);
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <>
      <PageHeader
        title="Experiences"
        description="Each Roblox game you run, with its health, insights, updates and code reviews."
        help={{
          title: 'Experiences',
          body: 'A game appears here after you grant access. Signing in with Roblox only proves who you are.',
          href: '/docs/connect-roblox',
        }}
        actions={<AddGameButton />}
        tabs={<SegmentedTabs tabs={TABS} value={tab} label="Experiences" onChange={setTab} />}
      />
      <PageBody>
        {tab === 'found' ? (
          <FoundGames />
        ) : (
          <>
            <PendingExperiences />
            <QueryState query={projects}>
              {(items) => {
                const active = items.filter((p) => p.status !== 'ARCHIVED');
                const archived = items.filter((p) => p.status === 'ARCHIVED');
                return (
                  <>
                    {active.length === 0 ? <SamplePreview /> : <GameCards projects={active} />}
                    {archived.length > 0 ? (
                      <details className="group mt-8">
                        <summary className="cursor-pointer text-sm font-medium text-fg-2 select-none hover:text-fg">
                          Archived ({archived.length})
                          <span className="ml-2 text-xs font-normal text-fg-3">
                            Right-click a game to restore it.
                          </span>
                        </summary>
                        <div className="mt-3 opacity-80">
                          <GameCards projects={archived} />
                        </div>
                      </details>
                    ) : null}
                  </>
                );
              }}
            </QueryState>
          </>
        )}
      </PageBody>
    </>
  );
}

export default function ExperiencesPage() {
  return (
    <Suspense>
      <ExperiencesView />
    </Suspense>
  );
}
