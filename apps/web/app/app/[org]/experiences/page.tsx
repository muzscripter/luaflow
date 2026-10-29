'use client';

import {
  AllowanceCount,
  LockedSlotCard,
  useGameAllowance,
} from '@/components/app/account-allowance';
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
import { RestoreGameButton } from '@/components/app/restore-game-button';
import { gameDisplayName } from '@luaflow/contracts';
import { Skeleton } from '@/components/dash/skeleton';
import { EmptyState } from '@/components/states';

const TABS = [
  { value: 'yours', label: 'Your games' },
  { value: 'found', label: 'Found on Roblox' },
] as const;
type Tab = (typeof TABS)[number]['value'];

function ExperiencesView() {
  const { org } = useOrg();
  const projects = useProjects(org.id);
  const allowance = useGameAllowance(org.id);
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
        <AllowanceCount data={allowance.data} kind="games" />
        {tab === 'found' ? (
          <FoundGames />
        ) : (
          <>
            <PendingExperiences />
            <QueryState query={projects} loading={<GameCardsSkeleton />}>
              {(items) => {
                const active = items.filter((p) => p.status !== 'ARCHIVED');
                const archived = items.filter((p) => p.status === 'ARCHIVED');
                return (
                  <>
                    {active.length === 0 ? (
                      <div className="space-y-4">
                        <EmptyState
                          brand
                          title="Add your first game"
                          action={<AddGameButton label="Add your first game" />}
                        >
                          Connect a Roblox game to see its players, health and code reviews here.
                        </EmptyState>
                        <SamplePreview />
                        {allowance.data?.canAdd === false ? <LockedSlotCard /> : null}
                      </div>
                    ) : (
                      <GameCards
                        projects={active}
                        nextSlot={allowance.data?.canAdd === false ? <LockedSlotCard /> : undefined}
                      />
                    )}
                    {archived.length > 0 ? (
                      <details className="group mt-8">
                        <summary className="cursor-pointer text-sm font-medium text-fg-2 select-none hover:text-fg">
                          Archived ({archived.length})
                        </summary>
                        <ul className="mt-3 divide-y divide-line rounded-lg bg-surface hairline">
                          {archived.map((project) => (
                            <li key={project.id} className="flex items-center gap-3 px-3 py-2.5">
                              <span className="min-w-0 flex-1 truncate text-sm text-fg-2">
                                {gameDisplayName(project)}
                              </span>
                              <RestoreGameButton
                                projectId={project.id}
                                name={gameDisplayName(project)}
                              />
                            </li>
                          ))}
                        </ul>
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

/** Loading: the shape of the game cards, so the page doesn't jump when they arrive. */
function GameCardsSkeleton() {
  return (
    <ul aria-label="Loading games" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <li key={i} className="overflow-hidden rounded-lg bg-surface hairline">
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div className="grid grid-cols-2 gap-3 p-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}
