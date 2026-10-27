'use client';

import { ArrowUpRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { Wordmark } from '@/components/brand';
import { QueryState } from '@/components/app/query-state';
import { StudioIcon } from '@/components/app/studio-icon';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useOrgs } from '@/lib/queries';
import { roleLabel } from '@/lib/roles';

/**
 * Every studio you belong to, with its icon and Roblox group, so someone in several studios picks
 * one from a page instead of a menu. The icon and group are set in each studio's Settings.
 */
export default function StudiosPage() {
  const orgs = useOrgs();
  return (
    <div className="flex min-h-dvh flex-col bg-frame">
      <header className="flex items-center justify-between px-4 py-5 sm:px-8">
        <Link href="/" aria-label="ShipLua home" className="rounded-sm">
          <Wordmark />
        </Link>
        <Button asChild size="sm" variant="secondary">
          <Link href="/app/new">
            <Plus aria-hidden />
            New studio
          </Link>
        </Button>
      </header>
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pb-12 sm:pt-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Your studios</h1>
        <p className="mt-1 text-sm text-fg-2">
          Each studio has its own games, team and billing. Change a studio’s icon and Roblox group
          in its Settings.
        </p>
        <div className="mt-6">
          <QueryState query={orgs} loading={<LoadingState />}>
            {(items) => (
              <ul className="grid gap-3 sm:grid-cols-2">
                {items.map(({ org, role }) => (
                  <li key={org.id} className="relative">
                    <Link
                      href={`/app/${org.slug}`}
                      className="flex h-full items-start gap-3 rounded-lg bg-surface p-4 hairline transition-colors hover:bg-surface-2"
                    >
                      <StudioIcon org={org} className="size-10 rounded-lg text-sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-fg">
                          {org.name}
                        </span>
                        <span className="block truncate text-xs text-fg-3">
                          {roleLabel(role)}
                          {org.description ? ` · ${org.description}` : ''}
                        </span>
                        {/* Room for the group link, which sits above the card link. */}
                        {org.robloxGroupId ? <span className="mt-2 block h-4" /> : null}
                      </span>
                    </Link>
                    {org.robloxGroupId ? (
                      <a
                        href={`https://www.roblox.com/communities/${org.robloxGroupId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute bottom-4 left-17 inline-flex items-center gap-1 text-xs text-fg-3 hover:text-fg"
                      >
                        Roblox group {org.robloxGroupId}
                        <ArrowUpRight aria-hidden className="size-3" />
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </QueryState>
        </div>
      </main>
    </div>
  );
}
