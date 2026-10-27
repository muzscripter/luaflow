'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Boxes,
  Check,
  ChevronDown,
  LogOut,
  Menu,
  Plus,
  Search,
  SquarePen,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DropdownMenu, Dialog } from 'radix-ui';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { AgentDock } from '@/components/ai/agent-dock';
import { AnnouncementBanner } from '@/components/trust/announcement-banner';
import { InboxBadge } from '@/components/trust/inbox-badge';
import { ReportProblemDialog, openReportDialog } from '@/components/trust/report-problem';
import { QuickAsk } from '@/components/ai/quick-ask';
import { LogoMark } from '@/components/brand';
import { SidebarLibrary } from '@/components/library/sidebar-library';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { roleLabel } from '@/lib/roles';
import { useMe, useOrgs, useProjects } from '@/lib/queries';
import { NewTaskDialog } from '@/components/work/new-task-dialog';
import { GameIcon } from '@/components/experience/game-icon';
import { EXPERIENCE_NAV, type ExperienceNavItem } from '@/components/experience/nav';
import { NAV_GROUPS, NAV_TOP, type NavItem } from './nav';
import { useOrg } from './org-context';
import { StudioIcon } from './studio-icon';
import { VerifyEmailBanner } from './verify-banner';

const menuItem =
  'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-fg-2 outline-none data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg';
const menuContent =
  'z-50 min-w-56 rounded-md bg-surface-2 p-1 shadow-[0_12px_32px_rgb(0_0_0/0.5)] hairline data-[state=open]:animate-fade-up';

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  // The AI workspace fills the panel exactly, so its composer stays in view under any banner.
  const fill = /^\/app\/[^/]+\/(ai|inbox)$/.test(usePathname());
  return (
    <div className="flex min-h-dvh bg-frame lg:h-dvh lg:overflow-hidden">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-fg px-3 py-2 text-bg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <aside className="hidden h-dvh w-60 shrink-0 flex-col lg:flex">
        <SidebarContents />
      </aside>
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-frame lg:hidden">
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <Dialog.Close className="absolute top-3 right-3 rounded-md p-1.5 text-fg-3 hover:text-fg">
              <X className="size-4" aria-hidden />
              <span className="sr-only">Close navigation</span>
            </Dialog.Close>
            <SidebarContents onNavigate={() => setMobileOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {/* The page sits in an inset panel on the darker frame, like Linear; it scrolls on its own. */}
      <div
        id="app-panel"
        className={cn(
          'flex min-w-0 flex-1 flex-col bg-bg lg:my-2 lg:mr-2 lg:overflow-y-auto lg:rounded-xl lg:shadow-[0_0_0_1px_var(--color-line)] scrollbar-thin',
          fill && 'h-dvh lg:h-auto',
        )}
      >
        <div className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-fg-2 hover:bg-surface-2 hover:text-fg"
          >
            <Menu className="size-4" aria-hidden />
            <span className="sr-only">Open navigation</span>
          </button>
          <LogoMark />
          <QuickAsk compact hotkey={false} className="ml-auto" />
        </div>
        <VerifyEmailBanner />
        <AnnouncementBanner />
        <main id="main" className={cn('min-w-0 flex-1', fill && 'flex min-h-0 flex-col')}>
          {children}
        </main>
      </div>
      <AgentDock />
      <ReportProblemDialog />
    </div>
  );
}

const navLink =
  'group flex h-7 items-center gap-2.5 rounded-md px-2 text-[13px] text-fg-2 transition-colors hover:bg-surface-2/70 hover:text-fg';

/** Whether a nav item is the page on screen. "My tasks" and "Tasks" share a path. */
function useIsActive() {
  const { href } = useOrg();
  const pathname = usePathname();
  const params = useSearchParams();
  return (item: NavItem) => {
    const target = href(item.path);
    if (item.path === '') return pathname === target;
    if (!pathname.startsWith(target)) return false;
    if (item.query) {
      const [key, value] = item.query.split('=');
      return params.get(key ?? '') === value;
    }
    // A plain item steps aside when a sibling with a query is the one on screen.
    return !(item.path === '/tasks' && params.get('assignee') === 'me');
  };
}

function NavLink({
  item,
  active,
  onNavigate,
  badge,
}: {
  item: NavItem;
  active: boolean;
  onNavigate?: (() => void) | undefined;
  badge?: ReactNode;
}) {
  const { href } = useOrg();
  return (
    <Link
      href={`${href(item.path)}${item.query ? `?${item.query}` : ''}`}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(navLink, active && 'bg-surface-2 text-fg')}
    >
      <item.icon
        className={cn('size-4 shrink-0 text-fg-3 group-hover:text-fg-2', active && 'text-fg')}
        aria-hidden
      />
      <span className="flex-1 truncate">{item.label}</span>
      {badge}
      {item.soon ? <span className="text-2xs text-fg-4">Soon</span> : null}
    </Link>
  );
}

/** A group heading that folds its items away, remembered on this browser. */
function useFolded(key: string) {
  const storageKey = `lf:nav-folded:${key}`;
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    try {
      setFolded(window.localStorage.getItem(storageKey) === '1');
    } catch {
      // non-essential
    }
  }, [storageKey]);
  const toggle = () =>
    setFolded((value) => {
      try {
        window.localStorage.setItem(storageKey, value ? '0' : '1');
      } catch {
        // non-essential
      }
      return !value;
    });
  return [folded, toggle] as const;
}

function NavGroup({
  label,
  items,
  onNavigate,
}: {
  label: string;
  items: NavItem[];
  onNavigate?: (() => void) | undefined;
}) {
  const [folded, toggle] = useFolded(label);
  const isActive = useIsActive();
  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={!folded}
        onClick={toggle}
        className="mb-0.5 flex h-6 items-center gap-1 rounded-sm px-2 text-2xs font-medium text-fg-3 hover:text-fg-2"
      >
        {label}
        <ChevronDown
          aria-hidden
          className={cn('size-3 transition-transform', folded && '-rotate-90')}
        />
      </button>
      {folded ? null : (
        <ul className="space-y-px">
          {items.map((item) => (
            <li key={`${item.path}?${item.query ?? ''}`}>
              <NavLink item={item} active={isActive(item)} onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The game whose pages are on screen, if any: inside a game the sidebar is that game's menu. */
function useGameInView(): { projectId: string; base: string; section: string } | null {
  const { href } = useOrg();
  const pathname = usePathname();
  const prefix = href('/experiences/');
  if (!pathname.startsWith(prefix)) return null;
  const [projectId, section = ''] = pathname.slice(prefix.length).split('/');
  if (!projectId) return null;
  return { projectId, base: `${prefix}${projectId}`, section };
}

function SidebarContents({ onNavigate }: { onNavigate?: () => void }) {
  const inDrawer = Boolean(onNavigate);
  const { href } = useOrg();
  const game = useGameInView();
  return (
    <>
      <div className={cn('flex items-center gap-0.5 px-2.5 pt-2.5', inDrawer && 'pr-12')}>
        <WorkspaceSwitcher />
        <Link
          href={href('/library')}
          onClick={onNavigate}
          className="rounded-md p-1.5 text-fg-3 hover:bg-surface-2 hover:text-fg"
        >
          <Search aria-hidden className="size-4" />
          <span className="sr-only">Search the studio</span>
        </Link>
        <QuickAsk compact hotkey={!inDrawer} onStarted={onNavigate} className="text-fg-3" />
        <NewTaskDialog
          hotkey={false}
          trigger={
            <button
              type="button"
              className="rounded-md p-1.5 text-fg-3 hover:bg-surface-2 hover:text-fg"
            >
              <SquarePen aria-hidden className="size-4" />
              <span className="sr-only">New task</span>
            </button>
          }
        />
      </div>
      {game ? (
        <GameNav game={game} onNavigate={onNavigate} />
      ) : (
        <nav aria-label="Studio" className="scrollbar-thin flex-1 overflow-y-auto px-2.5 pt-2 pb-4">
          <Suspense>
            <TopNav onNavigate={onNavigate} />
            <ExperiencesNav onNavigate={onNavigate} />
            {NAV_GROUPS.map((group) => (
              <NavGroup
                key={group.label}
                label={group.label}
                items={group.items}
                onNavigate={onNavigate}
              />
            ))}
            <SidebarLibrary onNavigate={onNavigate} />
          </Suspense>
        </nav>
      )}
      <div className="px-2.5 pb-2.5">
        <UserMenu />
      </div>
    </>
  );
}

/**
 * One game's own menu, which replaces the studio menu while you are inside that game, like
 * GameAnalytics. The way back to the studio is the first row.
 */
function GameNav({
  game,
  onNavigate,
}: {
  game: { projectId: string; base: string; section: string };
  onNavigate?: (() => void) | undefined;
}) {
  const { org, href } = useOrg();
  const project = useProjects(org.id).data?.find((p) => p.id === game.projectId);
  const current = game.section === 'audits' ? 'reviews' : game.section;
  return (
    <nav aria-label="Experience" className="scrollbar-thin flex-1 overflow-y-auto px-2.5 pt-2 pb-4">
      <Link href={href()} onClick={onNavigate} className={cn(navLink, 'text-fg-3')}>
        <ArrowLeft aria-hidden className="size-4 shrink-0" />
        <span className="truncate">Studio home</span>
      </Link>
      <Link
        href={game.base}
        onClick={onNavigate}
        className="mt-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-surface-2/70"
      >
        {project ? (
          <GameIcon project={project} className="size-6 rounded-md text-2xs" />
        ) : (
          <span aria-hidden className="size-6 shrink-0 rounded-md bg-surface-3" />
        )}
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">
          {project?.name ?? 'Experience'}
        </span>
      </Link>
      {EXPERIENCE_NAV.map((group) => (
        <GameNavGroup
          key={group.label}
          label={group.label}
          items={group.items}
          base={game.base}
          current={current}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );
}

function GameNavGroup({
  label,
  items,
  base,
  current,
  onNavigate,
}: {
  label: string;
  items: ExperienceNavItem[];
  base: string;
  current: string;
  onNavigate?: (() => void) | undefined;
}) {
  const [folded, toggle] = useFolded(`game:${label}`);
  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={!folded}
        onClick={toggle}
        className="mb-0.5 flex h-6 items-center gap-1 rounded-sm px-2 text-2xs font-medium text-fg-3 hover:text-fg-2"
      >
        {label}
        <ChevronDown
          aria-hidden
          className={cn('size-3 transition-transform', folded && '-rotate-90')}
        />
      </button>
      {folded ? null : (
        <ul className="space-y-px">
          {items.map((item) => {
            const active = item.slug === current;
            return (
              <li key={item.slug || 'home'}>
                <Link
                  href={item.slug ? `${base}/${item.slug}` : base}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(navLink, active && 'bg-surface-2 text-fg')}
                >
                  <item.icon
                    className={cn(
                      'size-4 shrink-0 text-fg-3 group-hover:text-fg-2',
                      active && 'text-fg',
                    )}
                    aria-hidden
                  />
                  <span className="flex-1 truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function TopNav({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const isActive = useIsActive();
  return (
    <ul className="space-y-px">
      {NAV_TOP.map((item) => (
        <li key={item.label}>
          <NavLink
            item={item}
            active={isActive(item)}
            onNavigate={onNavigate}
            badge={item.path === '/inbox' ? <InboxBadge /> : undefined}
          />
        </li>
      ))}
    </ul>
  );
}

/** Each experience by name. Opening one swaps this menu for that game's own menu. */
function ExperiencesNav({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const { org, href } = useOrg();
  const pathname = usePathname();
  const [folded, toggle] = useFolded('Experiences');
  const projects = (useProjects(org.id).data ?? []).filter((p) => p.status === 'ACTIVE');
  return (
    <div className="mt-4">
      <button
        type="button"
        aria-expanded={!folded}
        onClick={toggle}
        className="mb-0.5 flex h-6 items-center gap-1 rounded-sm px-2 text-2xs font-medium text-fg-3 hover:text-fg-2"
      >
        Experiences
        <ChevronDown
          aria-hidden
          className={cn('size-3 transition-transform', folded && '-rotate-90')}
        />
      </button>
      {folded ? null : (
        <ul className="space-y-px">
          {projects.map((project) => {
            const target = href(`/experiences/${project.id}`);
            const active = pathname.startsWith(target);
            return (
              <li key={project.id}>
                <Link
                  href={target}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(navLink, active && 'bg-surface-2 text-fg')}
                >
                  <GameIcon project={project} className="size-4 rounded-[4px] text-[9px]" />
                  <span className="flex-1 truncate">{project.name}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <Link
              href={href('/experiences')}
              onClick={onNavigate}
              aria-current={pathname === href('/experiences') ? 'page' : undefined}
              className={cn(
                navLink,
                'text-fg-3',
                pathname === href('/experiences') && 'bg-surface-2 text-fg',
              )}
            >
              {projects.length === 0 ? (
                <Plus aria-hidden className="size-4 shrink-0" />
              ) : (
                <Boxes aria-hidden className="size-4 shrink-0" />
              )}
              <span className="flex-1 truncate">
                {projects.length === 0 ? 'Add your game' : 'All experiences'}
              </span>
            </Link>
          </li>
        </ul>
      )}
    </div>
  );
}

function WorkspaceSwitcher() {
  const { org, role } = useOrg();
  const orgs = useOrgs();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        title={`${org.name}, ${roleLabel(role)}`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 text-left hover:bg-surface-2 focus-visible:bg-surface-2"
      >
        <StudioIcon org={org} className="size-5 rounded text-2xs" />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">{org.name}</span>
        <ChevronDown className="size-3 shrink-0 text-fg-3" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className={cn(menuContent, 'w-64')}>
          <DropdownMenu.Label className="px-2 py-1.5 text-2xs font-medium text-fg-3">
            My studios
          </DropdownMenu.Label>
          {(orgs.data ?? []).map((item) => (
            <DropdownMenu.Item key={item.org.id} asChild className={menuItem}>
              <Link href={`/app/${item.org.slug}`}>
                <StudioIcon org={item.org} className="size-5 rounded text-2xs" />
                <span className="min-w-0 flex-1 truncate">{item.org.name}</span>
                <span className="text-2xs text-fg-3">{roleLabel(item.role)}</span>
                {item.org.id === org.id ? (
                  <Check className="size-3.5 text-fg-2" aria-label="Current studio" />
                ) : (
                  <span className="size-3.5" aria-hidden />
                )}
              </Link>
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/app/new">
              <Plus className="size-3.5" aria-hidden />
              New studio
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function UserMenu() {
  const me = useMe();
  const { csrfToken, href } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = me.data?.user;
  async function logout() {
    try {
      await apiFetch('/auth/logout', { method: 'POST', csrfToken });
    } finally {
      queryClient.clear();
      router.replace('/login');
    }
  }
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-surface-2 focus-visible:bg-surface-2">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-2xs font-medium text-fg-2 hairline">
          {(user?.displayName ?? '?').slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-fg-2" title={user?.email}>
          {user?.displayName}
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={6} className={menuContent}>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/settings#sessions')}>Sessions and security</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/docs">Documentation</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItem} onSelect={() => openReportDialog()}>
            Report a problem
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={menuItem} onSelect={() => void logout()}>
            <LogOut className="size-3.5" aria-hidden />
            Log out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
