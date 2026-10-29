'use client';

import {
  AllowanceCount,
  LockedSlotCard,
  UpgradeButton,
  useStudioAllowance,
} from '@/components/app/account-allowance';
import type { OrgWithRole } from '@luaflow/contracts';
import { ArrowRight, ArrowUpRight, Gamepad2, Plus, Users } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { LogoMark } from '@/components/brand';
import { AppWaves } from '@/components/app/app-waves';
import { useLiveStats } from '@/components/app/game-cards';
import { QueryState } from '@/components/app/query-state';
import { StudioIcon } from '@/components/app/studio-icon';
import { ThemeToggleButton } from '@/components/app/theme-switch';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CardSpotlight } from '@/components/ui/card-spotlight';
import { StatusDot } from '@/components/ui/misc';
import { useOrgs, useProjects } from '@/lib/queries';
import { roleLabel } from '@/lib/roles';

const whole = new Intl.NumberFormat('en');

/**
 * Every studio you belong to as a card: its icon, your role, its games and who is playing them
 * right now. Picking a studio is a page, not a menu, for people who work in several.
 */
export default function StudiosPage() {
  const orgs = useOrgs();
  const allowance = useStudioAllowance();
  return (
    <div className="app-noise relative isolate flex min-h-dvh flex-col overflow-hidden bg-bg">
      <AppWaves className="h-[560px]" />
      <header className="flex items-center justify-between px-4 py-5 sm:px-8">
        <Link
          href="/"
          aria-label="shipLua home"
          className="flex size-8 items-center justify-center rounded-md hover:bg-surface-2"
        >
          <LogoMark className="size-6" />
        </Link>
        <div className="flex items-center gap-1">
          <ThemeToggleButton className="flex size-8 items-center justify-center rounded-md text-fg-3 hover:bg-surface-2 hover:text-fg" />
          {allowance.data?.canAdd === false ? (
            <UpgradeButton />
          ) : (
            <Button asChild size="sm" variant="secondary">
              <Link href="/app/new">
                <Plus aria-hidden />
                New studio
              </Link>
            </Button>
          )}
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 sm:px-8 sm:pt-8">
        <p className="text-xs font-medium text-accent">shipLua</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.03em]">
          Your studios
        </h1>
        <p className="mt-2 max-w-xl text-sm text-fg-2">
          Open a studio to reach Home — tasks, Market, Agent and live game numbers. Each studio has
          its own games, team and billing.
        </p>
        <AllowanceCount data={allowance.data} kind="studios" />
        <div className="mt-8">
          <QueryState query={orgs} loading={<LoadingState />}>
            {(items) => (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map(({ org, role }, index) => (
                  <Rise key={org.id} index={index}>
                    <StudioCard org={org} role={role} />
                  </Rise>
                ))}
                <Rise index={items.length}>
                  {allowance.data?.canAdd === false ? (
                    <LockedSlotCard />
                  ) : (
                    <Link
                      href="/app/new"
                      className="group flex h-full min-h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong text-sm text-fg-3 transition-colors hover:border-accent/60 hover:bg-surface/60 hover:text-fg"
                    >
                      <span className="flex size-10 items-center justify-center rounded-full bg-surface-2 shadow-panel transition-transform group-hover:scale-105">
                        <Plus aria-hidden className="size-4" />
                      </span>
                      Create a studio
                    </Link>
                  )}
                </Rise>
              </ul>
            )}
          </QueryState>
        </div>
      </main>
    </div>
  );
}

/** Cards rise in one after another; with reduced motion they are simply there. */
function Rise({ index, children }: { index: number; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 16, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.5, delay: Math.min(index, 8) * 0.06, ease: [0.16, 1, 0.3, 1] }}
      className="relative h-full"
    >
      {children}
    </motion.li>
  );
}

function StudioCard({ org, role }: OrgWithRole) {
  const projects = useProjects(org.id);
  const live = useLiveStats(org.id);
  const games = (projects.data ?? []).filter((project) => project.status === 'ACTIVE');
  const stats = new Map((live.data?.items ?? []).map((item) => [item.projectId, item]));
  const playing = games.reduce((sum, game) => sum + (stats.get(game.id)?.playing ?? 0), 0);
  const known = games.some((game) => typeof stats.get(game.id)?.playing === 'number');
  return (
    <CardSpotlight
      radius={300}
      className="h-full overflow-hidden rounded-xl border-0 p-0 shadow-panel transition-transform duration-300 ease-out hover:-translate-y-0.5"
    >
      <Link
        href={`/app/${org.slug}`}
        className="relative z-20 flex h-full min-h-48 flex-col p-5 focus-visible:outline-none"
      >
        <div className="flex items-start gap-3">
          <StudioIcon org={org} className="size-11 rounded-xl text-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold tracking-[-0.01em] text-fg">
              {org.name}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-3">
              <Users aria-hidden className="size-3" />
              {roleLabel(role)}
            </p>
          </div>
          <ArrowRight
            aria-hidden
            className="size-4 shrink-0 text-fg-4 transition-transform duration-300 group-hover/spotlight:translate-x-0.5 group-hover/spotlight:text-fg"
          />
        </div>
        {org.description ? (
          <p className="mt-3 line-clamp-2 text-[13px] leading-5 text-fg-2">{org.description}</p>
        ) : null}
        <div className="mt-auto flex items-end justify-between gap-3 pt-6">
          <div className="flex -space-x-2">
            {games.slice(0, 4).map((game) => {
              const icon = stats.get(game.id)?.iconUrl;
              return icon ? (
                <img
                  key={game.id}
                  src={icon}
                  alt=""
                  title={game.name}
                  className="size-7 rounded-md object-cover ring-2 ring-surface"
                />
              ) : (
                <span
                  key={game.id}
                  title={game.name}
                  className="flex size-7 items-center justify-center rounded-md bg-surface-3 text-fg-4 ring-2 ring-surface"
                >
                  <Gamepad2 aria-hidden className="size-3.5" />
                </span>
              );
            })}
          </div>
          <dl className="text-right text-xs">
            <dt className="sr-only">Games</dt>
            <dd className="text-fg-2">
              {projects.isPending
                ? 'Loading games…'
                : `${games.length} ${games.length === 1 ? 'game' : 'games'}`}
            </dd>
            {known ? (
              <>
                <dt className="sr-only">Playing now</dt>
                <dd className="mt-0.5 flex items-center justify-end gap-1.5 text-fg-3">
                  <StatusDot tone={playing > 0 ? 'ok' : 'idle'} pulse={playing > 0} />
                  {whole.format(playing)} playing
                </dd>
              </>
            ) : null}
          </dl>
        </div>
      </Link>
      {org.robloxGroupId ? (
        <a
          href={`https://www.roblox.com/communities/${org.robloxGroupId}`}
          target="_blank"
          rel="noreferrer"
          className="absolute top-[4.25rem] left-[4.75rem] z-30 inline-flex items-center gap-1 text-2xs text-fg-3 hover:text-fg"
        >
          Roblox group
          <ArrowUpRight aria-hidden className="size-3" />
        </a>
      ) : null}
    </CardSpotlight>
  );
}
