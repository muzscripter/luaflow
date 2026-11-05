'use client';

import { gameDisplayName } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Boxes,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Compass,
  ListChecks,
  CreditCard,
  Download,
  FileText,
  Gift,
  Activity,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  MonitorSmartphone,
  PanelLeft,
  Plus,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  SquarePen,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DropdownMenu, HoverCard, Tooltip } from 'radix-ui';
import { Suspense, useState, type ReactNode } from 'react';
import { LogoMark } from '@/components/brand';
import { ProfilePlanCard, ProfilePlanLine } from '@/components/billing/profile-plan-card';
import { SidebarLibrary } from '@/components/library/sidebar-library';
import { InboxBadge, useInboxCount } from '@/components/trust/inbox-badge';
import { useWhatsNew } from '@/lib/whats-new';
import { openReportDialog } from '@/components/trust/report-problem';
import { openTour } from './onboarding-tour';
import { showSetupSteps } from './setup-checklist';
import { openNewTask } from '@/components/work/new-task-dialog';
import { GameContextMenu } from './game-context-menu';
import { GameIcon } from '@/components/experience/game-icon';
import { EXPERIENCE_NAV, splitGameNav, type ExperienceNavItem } from '@/components/experience/nav';
import { Kbd } from '@/components/ui/misc';
import { clearPendingBetaCode } from '@/components/auth/beta-code-field';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { roleLabel } from '@/lib/roles';
import { useMe, useOrgs, useProjects } from '@/lib/queries';
import { NAV_GROUPS, NAV_TOP, type NavItem } from './nav';
import { useHiddenByModules } from '@/lib/modules';
import { useOrg } from './org-context';
import { useShellLayout } from './shell-layout';
import { useFolded } from '@/lib/use-folded';
import { StudioIcon } from './studio-icon';
import { ThemeMenuItems } from './theme-switch';
import { setSessionHint } from '@/lib/session-hint';

export const menuItem =
  'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-[13px] text-fg-2 outline-none data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg';
export const menuContent =
  'z-50 min-w-56 rounded-md bg-surface-2 p-1 shadow-pop hairline data-[state=open]:animate-fade-up';
const tooltipContent =
  'z-50 flex items-center gap-2 rounded-md bg-tip px-2 py-1 text-xs text-tip-fg shadow-pop data-[state=delayed-open]:animate-fade-up';

const navLink =
  'group flex h-7 items-center gap-2.5 rounded-md px-2 text-[13px] text-fg-2 transition-colors hover:bg-surface-2/70 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const railLink =
  'group flex size-8 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-surface-2/70 hover:text-fg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent';
const iconButton =
  'flex size-7 shrink-0 items-center justify-center rounded-md text-fg-3 hover:bg-surface-2 hover:text-fg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent';

/** A label beside an icon-only control. Says the shortcut too when there is one. */
export function Hint({
  label,
  shortcut,
  side = 'right',
  children,
}: {
  label: string;
  shortcut?: string;
  side?: 'right' | 'bottom' | 'top' | 'left';
  children: ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={side} sideOffset={6} className={tooltipContent}>
          {label}
          {shortcut ? <Kbd>{shortcut}</Kbd> : null}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Whether a nav item is the page on screen. */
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
    return true;
  };
}

/** One row of the menu: icon and label, or only the icon with a tooltip on the rail. */
function SideLink({
  href,
  label,
  icon,
  active,
  rail,
  onNavigate,
  badge,
  muted,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  rail: boolean;
  onNavigate?: (() => void) | undefined;
  badge?: ReactNode;
  muted?: boolean;
}) {
  if (rail) {
    return (
      <Hint label={label}>
        <Link
          href={href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          aria-label={label}
          className={cn(railLink, 'relative', active && 'bg-surface-2 text-fg')}
        >
          {icon}
          {badge}
        </Link>
      </Hint>
    );
  }
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(navLink, muted && 'text-fg-3', active && 'bg-surface-2 text-fg')}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {badge}
    </Link>
  );
}

function navIcon(Icon: NavItem['icon'], active: boolean) {
  return (
    <Icon
      aria-hidden
      className={cn('size-4 shrink-0 text-fg-3 group-hover:text-fg-2', active && 'text-fg')}
    />
  );
}

/** A folding group in the full sidebar; on the rail, a thin rule and the icons. */
function Group({
  id,
  label,
  rail,
  children,
  defaultFolded = false,
  forceOpen = false,
}: {
  id: string;
  label: string;
  rail: boolean;
  children: ReactNode;
  defaultFolded?: boolean;
  /** Keeps the group open while the current page is inside it. */
  forceOpen?: boolean;
}) {
  const [storedFolded, toggle] = useFolded(`lf:nav-folded:${id}`, defaultFolded);
  const folded = storedFolded && !forceOpen;
  if (rail) {
    return (
      <div role="group" aria-label={label} className="mt-2 border-t border-line pt-2">
        <ul className="flex flex-col items-center gap-px">{children}</ul>
      </div>
    );
  }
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
          className={cn('size-3 transition-transform duration-200', folded && '-rotate-90')}
        />
      </button>
      {/* Folds smoothly: the row height animates to 0 and the hidden links leave the tab order. */}
      <div
        inert={folded}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
          folded ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
        )}
      >
        <ul className="min-h-0 space-y-px overflow-hidden">{children}</ul>
      </div>
    </div>
  );
}

/** The game whose pages are on screen, if any: inside a game the sidebar is that game's menu. */
export function useGameInView(): { projectId: string; base: string; section: string } | null {
  const { href } = useOrg();
  const pathname = usePathname();
  const prefix = href('/experiences/');
  if (!pathname.startsWith(prefix)) return null;
  const [projectId, section = ''] = pathname.slice(prefix.length).split('/');
  // Game ids are UUIDs; other pages under /experiences (such as /found) keep the studio menu.
  if (!projectId || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(projectId)) return null;
  return { projectId, base: `${prefix}${projectId}`, section };
}

export function SidebarContents({
  onNavigate,
  rail = false,
}: {
  onNavigate?: () => void;
  /** The icon-only state. */
  rail?: boolean;
}) {
  const inDrawer = Boolean(onNavigate);
  const game = useGameInView();
  const { toggleSidebar, setPaletteOpen } = useShellLayout();
  return (
    <>
      <div
        className={cn(
          'flex shrink-0 items-center gap-0.5 pt-2.5',
          rail ? 'flex-col px-2' : 'px-2.5',
          inDrawer && 'pr-12',
        )}
      >
        <WorkspaceSwitcher rail={rail} />
        <Hint label="Search and commands" shortcut="⌘K" side={rail ? 'right' : 'bottom'}>
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              setPaletteOpen(true);
            }}
            className={iconButton}
          >
            <Search aria-hidden className="size-4" />
            <span className="sr-only">Search and commands</span>
          </button>
        </Hint>
        <Hint label="New task" side={rail ? 'right' : 'bottom'}>
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              openNewTask();
            }}
            className={iconButton}
          >
            <SquarePen aria-hidden className="size-4" />
            <span className="sr-only">New task</span>
          </button>
        </Hint>
        {inDrawer ? null : (
          <Hint label={rail ? 'Expand sidebar' : 'Collapse sidebar'} shortcut="[">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-pressed={rail}
              className={cn(iconButton, 'max-lg:hidden')}
            >
              <PanelLeft aria-hidden className="size-4" />
              <span className="sr-only">{rail ? 'Expand sidebar' : 'Collapse sidebar'}</span>
            </button>
          </Hint>
        )}
      </div>
      {game ? (
        <GameNav game={game} onNavigate={onNavigate} rail={rail} />
      ) : (
        <nav
          aria-label="Studio"
          className={cn(
            'scrollbar-thin min-h-0 flex-1 overflow-y-auto pt-2 pb-4',
            rail ? 'px-2' : 'px-2.5',
          )}
        >
          <Suspense>
            <TopNav onNavigate={onNavigate} rail={rail} />
            <ExperiencesNav onNavigate={onNavigate} rail={rail} />
            {NAV_GROUPS.map((group) => (
              <StudioGroup key={group.label} group={group} onNavigate={onNavigate} rail={rail} />
            ))}
            {rail ? null : <SidebarLibrary onNavigate={onNavigate} />}
          </Suspense>
        </nav>
      )}
      <div
        className={cn('flex shrink-0 items-center gap-1 pb-2.5', rail ? 'flex-col px-2' : 'px-2.5')}
      >
        <RailHint rail={rail} label="shipLua home">
          <Link
            href="/"
            aria-label="shipLua home"
            className={cn(iconButton, rail && 'size-8')}
            onClick={onNavigate}
          >
            <LogoMark className="size-4" />
          </Link>
        </RailHint>
        <UserMenu rail={rail} />
        <HelpMenu rail={rail} />
      </div>
    </>
  );
}

function StudioGroup({
  group,
  onNavigate,
  rail,
}: {
  group: { label: string; items: NavItem[] };
  onNavigate?: (() => void) | undefined;
  rail: boolean;
}) {
  const { org, href } = useOrg();
  const isActive = useIsActive();
  const hidden = useHiddenByModules(org.id).studioPaths;
  const items = group.items.filter((item) => !hidden.has(item.path));
  if (items.length === 0) return null;
  return (
    <Group id={group.label} label={group.label} rail={rail}>
      {items.map((item) => {
        const active = isActive(item);
        return (
          <li key={`${item.path}?${item.query ?? ''}`}>
            <SideLink
              href={`${href(item.path)}${item.query ? `?${item.query}` : ''}`}
              label={item.label}
              icon={navIcon(item.icon, active)}
              active={active}
              rail={rail}
              onNavigate={onNavigate}
            />
          </li>
        );
      })}
    </Group>
  );
}

/**
 * One game's own menu, which replaces the studio menu while you are inside that game, like
 * GameAnalytics. The way back to the studio is the first row.
 */
function GameNav({
  game,
  onNavigate,
  rail,
}: {
  game: { projectId: string; base: string; section: string };
  onNavigate?: (() => void) | undefined;
  rail: boolean;
}) {
  const { org, href } = useOrg();
  const project = useProjects(org.id).data?.find((p) => p.id === game.projectId);
  const current = game.section === 'audits' ? 'reviews' : game.section;
  const hidden = useHiddenByModules(org.id).gameSlugs;
  const { main, more } = splitGameNav(
    EXPERIENCE_NAV.flatMap((group) => group.items).filter((item) => !hidden.has(item.slug)),
  );
  const link = (item: ExperienceNavItem) => {
    const active = item.slug === current;
    return (
      <li key={item.slug || 'home'}>
        <SideLink
          href={item.slug ? `${game.base}/${item.slug}` : game.base}
          label={item.label}
          icon={navIcon(item.icon, active)}
          active={active}
          rail={rail}
          onNavigate={onNavigate}
        />
      </li>
    );
  };
  const icon = project ? (
    <GameIcon project={project} className={'size-6 rounded-md text-2xs'} />
  ) : (
    <span aria-hidden className="size-6 shrink-0 rounded-md bg-surface-3" />
  );
  return (
    <nav
      aria-label="Game"
      className={cn(
        'scrollbar-thin min-h-0 flex-1 overflow-y-auto pt-2 pb-4',
        rail ? 'px-2' : 'px-2.5',
      )}
    >
      <ul className={cn(rail && 'flex flex-col items-center gap-px')}>
        <li>
          <SideLink
            href={href()}
            label="Studio home"
            icon={<ArrowLeft aria-hidden className="size-4 shrink-0" />}
            active={false}
            rail={rail}
            muted
            onNavigate={onNavigate}
          />
        </li>
        <li className="mt-2">
          {rail ? (
            <Hint label={project?.name ?? 'Game home'}>
              <Link href={game.base} onClick={onNavigate} className={railLink}>
                {icon}
                <span className="sr-only">{project?.name ?? 'Game home'}</span>
              </Link>
            </Hint>
          ) : (
            <Link
              href={game.base}
              onClick={onNavigate}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-surface-2/70"
            >
              {icon}
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">
                {project?.name ?? 'Game'}
              </span>
            </Link>
          )}
        </li>
      </ul>
      <ul className={cn('mt-2 space-y-px', rail && 'flex flex-col items-center gap-px space-y-0')}>
        {main.map(link)}
      </ul>
      {more.length > 0 ? (
        <Group
          id="game:More"
          label="More"
          rail={rail}
          defaultFolded
          forceOpen={more.some((item) => item.slug === current)}
        >
          {more.map(link)}
        </Group>
      ) : null}
    </nav>
  );
}

function TopNav({ onNavigate, rail }: { onNavigate?: (() => void) | undefined; rail: boolean }) {
  const { org, href } = useOrg();
  const isActive = useIsActive();
  const hidden = useHiddenByModules(org.id).studioPaths;
  return (
    <ul className={cn('space-y-px', rail && 'flex flex-col items-center gap-px space-y-0')}>
      {NAV_TOP.filter((item) => !hidden.has(item.path)).map((item) => {
        const active = isActive(item);
        return (
          <li key={item.label}>
            <SideLink
              href={`${href(item.path)}${item.query ? `?${item.query}` : ''}`}
              label={item.label}
              icon={navIcon(item.icon, active)}
              active={active}
              rail={rail}
              onNavigate={onNavigate}
              badge={
                item.path === '/inbox' ? (
                  rail ? (
                    <InboxDot />
                  ) : (
                    <InboxBadge />
                  )
                ) : item.path === '/whats-new' ? (
                  rail ? (
                    <WhatsNewDot />
                  ) : (
                    <WhatsNewBadge />
                  )
                ) : undefined
              }
            />
          </li>
        );
      })}
    </ul>
  );
}

function InboxDot() {
  const count = useInboxCount();
  if (count === 0) return null;
  return (
    <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent">
      <span className="sr-only">, {count} need you</span>
    </span>
  );
}

function WhatsNewBadge() {
  const unread = useWhatsNew().data?.unread ?? 0;
  if (unread === 0) return null;
  return (
    <span className="ml-auto min-w-4 rounded-full bg-accent/15 px-1.5 text-center text-2xs font-medium text-fg tabular-nums">
      <span className="sr-only">Unread release notes: </span>
      {unread > 99 ? '99+' : unread}
    </span>
  );
}

function WhatsNewDot() {
  const unread = useWhatsNew().data?.unread ?? 0;
  if (unread === 0) return null;
  return (
    <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent">
      <span className="sr-only">, {unread} new</span>
    </span>
  );
}

/** Each game by name. Opening one swaps this menu for that game's own menu. */
function ExperiencesNav({
  onNavigate,
  rail,
}: {
  onNavigate?: (() => void) | undefined;
  rail: boolean;
}) {
  const { org, href } = useOrg();
  const pathname = usePathname();
  const projects = (useProjects(org.id).data ?? []).filter((p) => p.status === 'ACTIVE');
  const all = href('/experiences');
  return (
    <Group id="Experiences" label="Games" rail={rail}>
      {projects.map((project) => {
        const target = href(`/experiences/${project.id}`);
        return (
          <GameContextMenu key={project.id} project={project}>
            <li>
              <SideLink
                href={target}
                label={gameDisplayName(project)}
                icon={
                  <GameIcon
                    project={project}
                    className={cn('rounded-[4px] text-[9px]', rail ? 'size-5' : 'size-4')}
                  />
                }
                active={pathname.startsWith(target)}
                rail={rail}
                onNavigate={onNavigate}
              />
            </li>
          </GameContextMenu>
        );
      })}
      <li>
        <SideLink
          href={projects.length === 0 ? href('/experiences') : all}
          label={projects.length === 0 ? 'Add a game' : 'All games'}
          icon={
            projects.length === 0 ? (
              <Plus aria-hidden className="size-4 shrink-0" />
            ) : (
              <Boxes aria-hidden className="size-4 shrink-0" />
            )
          }
          active={pathname === all}
          rail={rail}
          muted
          onNavigate={onNavigate}
        />
      </li>
    </Group>
  );
}

/** A tooltip only on the icon rail, where the control has no visible label. */
function RailHint({
  rail,
  label,
  children,
}: {
  rail: boolean;
  label: string;
  children: ReactNode;
}) {
  return rail ? <Hint label={label}>{children}</Hint> : <>{children}</>;
}

/** Linear's workspace menu: studio settings and members up top, switching and log out below. */
function WorkspaceSwitcher({ rail }: { rail: boolean }) {
  const { org, role, href } = useOrg();
  const orgs = useOrgs();
  const logout = useLogout();
  return (
    <DropdownMenu.Root>
      <RailHint rail={rail} label={`${org.name}, ${roleLabel(role)}`}>
        <DropdownMenu.Trigger
          className={cn(
            'flex items-center gap-2 rounded-md p-1 text-left hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
            rail ? 'mb-1' : 'min-w-0 flex-1',
          )}
        >
          <StudioIcon org={org} className="size-5 rounded text-2xs" />
          {rail ? (
            <span className="sr-only">{org.name}: switch studio</span>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">
                {org.name}
              </span>
              <ChevronDown className="size-3 shrink-0 text-fg-3" aria-hidden />
            </>
          )}
        </DropdownMenu.Trigger>
      </RailHint>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className={cn(menuContent, 'w-60')}>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/settings?tab=studio')}>
              <Settings className="size-3.5" aria-hidden />
              Settings
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/team')}>
              <UserPlus className="size-3.5" aria-hidden />
              Invite and manage members
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/download')}>
              <MonitorSmartphone className="size-3.5" aria-hidden />
              Download Studio plugin
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger className={menuItem}>
              <ArrowLeftRight className="size-3.5" aria-hidden />
              <span className="flex-1">Switch studio</span>
              <ChevronRight className="size-3.5 text-fg-3" aria-hidden />
            </DropdownMenu.SubTrigger>
            <DropdownMenu.Portal>
              <DropdownMenu.SubContent sideOffset={4} className={cn(menuContent, 'w-64')}>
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
                  <Link href="/app/studios">
                    <LayoutGrid className="size-3.5" aria-hidden />
                    All studios
                  </Link>
                </DropdownMenu.Item>
                <DropdownMenu.Item asChild className={menuItem}>
                  <Link href="/app/new">
                    <Plus className="size-3.5" aria-hidden />
                    New studio
                  </Link>
                </DropdownMenu.Item>
              </DropdownMenu.SubContent>
            </DropdownMenu.Portal>
          </DropdownMenu.Sub>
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

/** Linear's "?" menu: help, what's new, status and reporting a problem, in one place. */
function HelpMenu({ rail }: { rail: boolean }) {
  const { org, href } = useOrg();
  return (
    <DropdownMenu.Root>
      <Hint label="Help" side={rail ? 'right' : 'top'}>
        <DropdownMenu.Trigger className={iconButton}>
          <CircleHelp aria-hidden className="size-4" />
          <span className="sr-only">Help</span>
        </DropdownMenu.Trigger>
      </Hint>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align={rail ? 'start' : 'end'}
          sideOffset={6}
          className={cn(menuContent, 'w-56')}
        >
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/help')}>
              <LifeBuoy className="size-3.5" aria-hidden />
              Help and feedback
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/download')}>
              <Download className="size-3.5" aria-hidden />
              Download Studio plugin
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/learn')}>
              <BookOpen className="size-3.5" aria-hidden />
              Learn
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/docs">
              <FileText className="size-3.5" aria-hidden />
              Docs
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItem} onSelect={() => openTour()}>
            <Compass className="size-3.5" aria-hidden />
            Take the tour
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItem} onSelect={() => showSetupSteps(org.id)}>
            <ListChecks className="size-3.5" aria-hidden />
            Show setup steps
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItem} onSelect={() => openReportDialog()}>
            <Bug className="size-3.5" aria-hidden />
            Report a problem
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/changelog">
              <Rocket className="size-3.5" aria-hidden />
              What’s new
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/status">
              <Activity className="size-3.5" aria-hidden />
              Status
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function useLogout() {
  const { csrfToken } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  return async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', csrfToken });
      setSessionHint(false);
    } finally {
      queryClient.clear();
      clearPendingBetaCode();
      router.replace('/login');
    }
  };
}

function UserMenu({ rail }: { rail: boolean }) {
  const me = useMe();
  const { href, can } = useOrg();
  const logout = useLogout();
  const user = me.data?.user;
  const [menuOpen, setMenuOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  return (
    <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
      {/* Hovering shows the plan, credits and next payment; clicking opens the menu. */}
      <HoverCard.Root
        open={cardOpen && !menuOpen}
        onOpenChange={setCardOpen}
        openDelay={250}
        closeDelay={120}
      >
        <HoverCard.Trigger asChild>
          <DropdownMenu.Trigger
            className={cn(
              'flex items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
              !rail && 'min-w-0 flex-1',
            )}
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-2xs font-medium text-fg-2 hairline">
              {(user?.displayName ?? '?').slice(0, 1).toUpperCase()}
            </span>
            {rail ? (
              <span className="sr-only">{user?.displayName}: account menu</span>
            ) : (
              <span className="min-w-0 flex-1 truncate text-[13px] text-fg-2" title={user?.email}>
                {user?.displayName}
              </span>
            )}
          </DropdownMenu.Trigger>
        </HoverCard.Trigger>
        <HoverCard.Portal>
          <HoverCard.Content
            side={rail ? 'right' : 'top'}
            align="start"
            sideOffset={8}
            className={cn(menuContent, 'p-3')}
          >
            <ProfilePlanCard name={user?.displayName} email={user?.email} />
          </HoverCard.Content>
        </HoverCard.Portal>
      </HoverCard.Root>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={6} className={menuContent}>
          <DropdownMenu.Label className="truncate px-2 py-1.5 text-2xs text-fg-3">
            {user?.email}
          </DropdownMenu.Label>
          {can('billing.read') ? (
            <DropdownMenu.Item asChild className={menuItem}>
              <Link href={href('/billing')}>
                <CreditCard className="size-3.5" aria-hidden />
                <ProfilePlanLine />
              </Link>
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/settings?tab=account')}>Account settings</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/billing')}>Plan and billing</Link>
          </DropdownMenu.Item>
          {can('billing.manage') ? (
            <DropdownMenu.Item asChild className={menuItem}>
              <Link href={href('/billing#gifts')}>
                <Gift className="size-3.5" aria-hidden />
                Gift a plan or credits
              </Link>
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href={href('/settings?tab=security#sessions')}>Sessions and security</Link>
          </DropdownMenu.Item>
          {me.data?.platformAdmin ? (
            <DropdownMenu.Item asChild className={menuItem}>
              <Link href="/app/admin">
                <ShieldCheck className="size-3.5" aria-hidden />
                shipLua admin
              </Link>
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <ThemeMenuItems itemClassName={menuItem} />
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
