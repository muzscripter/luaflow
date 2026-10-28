'use client';

import {
  Bell,
  Check,
  ChevronsUpDown,
  Maximize2,
  Menu,
  Minimize2,
  Search,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { GameIcon } from '@/components/experience/game-icon';
import { experienceSectionLabel } from '@/components/experience/nav';
import { Kbd } from '@/components/ui/misc';
import { ThemeToggleButton } from './theme-switch';
import { cn } from '@/lib/cn';
import { useInboxUnread } from '@/lib/inbox';
import { useProjects } from '@/lib/queries';
import { NAV_GROUPS, NAV_TOP } from './nav';
import { useOrg } from './org-context';
import { useShellLayout } from './shell-layout';
import { Hint, menuContent, menuItem, useGameInView } from './sidebar';
import { StudioIcon } from './studio-icon';

/*
 * The compact bar above every page: where you are (studio, game, page) and the tools you reach
 * for from anywhere (search, inbox, the agent, focus mode). Pages say where they are through
 * PageHeader, which hands its title and crumbs up here.
 */

export interface Crumb {
  label: string;
  href: string;
}

interface Trail {
  crumbs: Crumb[];
  title: string | null;
}

const TrailContext = createContext<{
  trail: Trail;
  setTrail: (trail: Trail | null) => void;
} | null>(null);

const EMPTY: Trail = { crumbs: [], title: null };

export function TrailProvider({ children }: { children: ReactNode }) {
  const [trail, setTrailState] = useState<Trail>(EMPTY);
  const setTrail = useCallback((next: Trail | null) => setTrailState(next ?? EMPTY), []);
  const value = useMemo(() => ({ trail, setTrail }), [trail, setTrail]);
  return <TrailContext.Provider value={value}>{children}</TrailContext.Provider>;
}

/** Puts a page's title and crumbs in the top bar while it is on screen. */
export function usePageTrail(title: ReactNode, crumbs: Crumb[] | undefined) {
  const context = useContext(TrailContext);
  const setTrail = context?.setTrail;
  const label = typeof title === 'string' ? title : null;
  const key = JSON.stringify([label, crumbs ?? []]);
  useEffect(() => {
    if (!setTrail) return;
    const [t, c] = JSON.parse(key) as [string | null, Crumb[]];
    setTrail({ title: t, crumbs: c });
    return () => setTrail(null);
  }, [key, setTrail]);
}

/** Current page title from PageHeader, for ⌘K recently viewed labels. */
export function useTrailTitle(): string | null {
  return useContext(TrailContext)?.trail.title ?? null;
}

const barButton =
  'relative flex size-7 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent';

const noop = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

export function TopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { href, can } = useOrg();
  const { focus, toggleFocus, setPaletteOpen, aiOpen, toggleAi } = useShellLayout();
  const unread = useInboxUnread().data ?? 0;
  const mod = useSyncExternalStore(
    noop,
    () => (isMac() ? '⌘' : 'Ctrl '),
    () => 'Ctrl ',
  );
  return (
    <div className="sticky top-0 z-30 flex h-11 shrink-0 items-center gap-1 border-b border-line bg-bg/70 px-2 backdrop-blur-md sm:px-3">
      <button type="button" onClick={onOpenMenu} className={cn(barButton, 'lg:hidden')}>
        <Menu className="size-4" aria-hidden />
        <span className="sr-only">Open navigation</span>
      </button>
      <Breadcrumbs />
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="mr-1 hidden h-7 w-52 items-center gap-2 rounded-md bg-surface px-2 text-[13px] text-fg-3 hairline transition-colors hover:bg-surface-2 hover:text-fg-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent md:flex"
        >
          <Search aria-hidden className="size-3.5" />
          <span className="flex-1 text-left">Search or jump to…</span>
          <Kbd>{mod}K</Kbd>
        </button>
        <Hint label="Search and commands" shortcut={`${mod}K`} side="bottom">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className={cn(barButton, 'md:hidden')}
          >
            <Search aria-hidden className="size-4" />
            <span className="sr-only">Search and commands</span>
          </button>
        </Hint>
        <Hint label="Inbox" side="bottom">
          <Link href={href('/inbox')} className={barButton}>
            <Bell aria-hidden className="size-4" />
            {unread > 0 ? (
              <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent" />
            ) : null}
            <span className="sr-only">Inbox{unread > 0 ? `, ${unread} unread` : ''}</span>
          </Link>
        </Hint>
        {can('agent.run.create') ? (
          <>
            {/* On phones the agent opens as its own page; on desktops it is a side panel. */}
            <Link href={href('/ai')} className={cn(barButton, 'lg:hidden')}>
              <Sparkles aria-hidden className="size-4 text-brand" />
              <span className="sr-only">Ask shipLua</span>
            </Link>
            <Hint
              label={aiOpen ? 'Close the agent' : 'Ask shipLua'}
              shortcut={`${mod}J`}
              side="bottom"
            >
              <button
                type="button"
                onClick={toggleAi}
                aria-pressed={aiOpen}
                className={cn(barButton, 'max-lg:hidden', aiOpen && 'bg-surface-2 text-fg')}
              >
                <Sparkles aria-hidden className="size-4 text-brand" />
                <span className="sr-only">Ask shipLua</span>
              </button>
            </Hint>
          </>
        ) : null}
        <Hint label="Light or dark" side="bottom">
          <ThemeToggleButton className={cn(barButton, 'max-sm:hidden')} />
        </Hint>
        <Hint label={focus ? 'Leave focus mode' : 'Focus mode'} shortcut={`${mod}\\`} side="bottom">
          <button
            type="button"
            onClick={toggleFocus}
            aria-pressed={focus}
            className={cn(barButton, 'max-lg:hidden')}
          >
            {focus ? (
              <Minimize2 aria-hidden className="size-4" />
            ) : (
              <Maximize2 aria-hidden className="size-4" />
            )}
            <span className="sr-only">{focus ? 'Leave focus mode' : 'Focus mode'}</span>
          </button>
        </Hint>
      </div>
    </div>
  );
}

const crumbLink =
  'flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-fg-2 hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent';

function Slash() {
  return (
    <span aria-hidden className="shrink-0 text-fg-4">
      /
    </span>
  );
}

/** The studio label of a studio-level path, from the menu, for pages without a header. */
function useStudioPageLabel(): string | null {
  const { href } = useOrg();
  const pathname = usePathname();
  const items = [...NAV_TOP, ...NAV_GROUPS.flatMap((group) => group.items)];
  const match = items
    .filter((item) => item.path && pathname.startsWith(href(item.path)))
    .sort((a, b) => b.path.length - a.path.length)[0];
  if (match) return match.label;
  return pathname === href() ? 'Home' : null;
}

function Breadcrumbs() {
  const { org, href } = useOrg();
  const context = useContext(TrailContext);
  const trail = context?.trail ?? EMPTY;
  const game = useGameInView();
  const fallback = useStudioPageLabel();

  let rest: { label: string; href?: string }[];
  if (game) {
    const section = experienceSectionLabel(game.section);
    rest = [
      ...(trail.crumbs.some((c) => c.label === section) ? [] : [{ label: section }]),
      ...trail.crumbs,
    ];
    if (trail.title && trail.title !== section) rest.push({ label: trail.title });
  } else {
    rest = [...trail.crumbs];
    rest.push({ label: trail.title ?? fallback ?? '' });
  }
  // Crumbs before the page link back; the page itself is plain text.
  const shown = rest.filter((item) => item.label);
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-0.5 text-[13px]">
        <li className="flex min-w-0 shrink items-center gap-0.5 max-sm:hidden">
          <Link href={href()} className={crumbLink}>
            <StudioIcon org={org} className="size-4 rounded text-[9px]" />
            <span className="truncate">{org.name}</span>
          </Link>
        </li>
        {game ? (
          <li className="flex min-w-0 shrink items-center gap-0.5">
            <span className="max-sm:hidden">
              <Slash />
            </span>
            <GameSwitcher projectId={game.projectId} section={game.section} />
          </li>
        ) : null}
        {shown.map((item, index) => {
          const last = index === shown.length - 1;
          return (
            <li
              key={`${item.label}:${index}`}
              className={cn('flex min-w-0 items-center gap-0.5', !last && 'max-md:hidden')}
              aria-current={last ? 'page' : undefined}
            >
              <span className={cn(!game && index === 0 && 'max-sm:hidden')}>
                <Slash />
              </span>
              {item.href && !last ? (
                <Link href={item.href} className={crumbLink}>
                  <span className="truncate">{item.label}</span>
                </Link>
              ) : (
                <span className={cn('truncate px-1.5', last ? 'text-fg' : 'text-fg-2')}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Game ▾: switching games keeps you on the same section. */
function GameSwitcher({ projectId, section }: { projectId: string; section: string }) {
  const { org, href } = useOrg();
  const projects = (useProjects(org.id).data ?? []).filter((p) => p.status === 'ACTIVE');
  const project = projects.find((p) => p.id === projectId);
  const keep = section && section !== 'audits' ? `/${section}` : '';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className={cn(crumbLink, 'text-fg')}>
        {project ? <GameIcon project={project} className="size-4 rounded text-[9px]" /> : null}
        <span className="truncate font-medium">{project?.name ?? 'Experience'}</span>
        <ChevronsUpDown aria-hidden className="size-3 shrink-0 text-fg-3" />
        <span className="sr-only">Switch experience</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className={cn(menuContent, 'w-64')}>
          <DropdownMenu.Label className="px-2 py-1.5 text-2xs font-medium text-fg-3">
            Experiences in {org.name}
          </DropdownMenu.Label>
          {projects.map((item) => (
            <DropdownMenu.Item key={item.id} asChild className={menuItem}>
              <Link href={`${href(`/experiences/${item.id}`)}${keep}`}>
                <GameIcon project={item} className="size-5 rounded text-2xs" />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {item.id === projectId ? (
                  <Check className="size-3.5 text-fg-2" aria-label="Current experience" />
                ) : null}
              </Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/experiences')}>All experiences</Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
