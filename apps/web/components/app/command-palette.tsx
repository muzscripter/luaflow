'use client';

import { Command, defaultFilter } from 'cmdk';
import {
  Boxes,
  ChartLine,
  Clock,
  CornerDownLeft,
  Library,
  LifeBuoy,
  LogOut,
  Maximize2,
  PanelLeft,
  Sparkles,
  SquarePen,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { DialogOverlay } from '@/components/ui/dialog';
import { chartQuestion, useChartAsk, useRegisteredCharts } from '@/components/dash/chart-ask';
import { useState, type ReactNode } from 'react';
import { GameIcon } from '@/components/experience/game-icon';
import { EXPERIENCE_NAV, EXPERIENCE_SEARCH_KEYWORDS } from '@/components/experience/nav';
import { openReportDialog } from '@/components/trust/report-problem';
import { Kbd } from '@/components/ui/misc';
import { openNewTask } from '@/components/work/new-task-dialog';
import { useActiveProject } from '@/lib/active-project';
import { useOrgs, useProjects } from '@/lib/queries';
import { useRecentlyViewed } from '@/lib/use-recently-viewed';
import { useReturnFocus } from '@/lib/use-return-focus';
import { NAV_GROUPS, NAV_TOP } from './nav';
import { useOrg } from './org-context';
import { useShellLayout } from './shell-layout';
import { useGameInView, useLogout } from './sidebar';
import { StudioIcon } from './studio-icon';

/*
 * ⌘K: jump to any page, game or studio, run an action, or type a question for Brain. Every
 * entry is something the menus already offer, so nothing here is a hidden feature.
 */

const group =
  'px-1.5 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-3';
const row =
  'flex h-8 cursor-default items-center gap-2.5 rounded-md px-2 text-[13px] text-fg-2 data-[selected=true]:bg-surface-3 data-[selected=true]:text-fg';

function Item({
  value,
  keywords,
  icon,
  children,
  hint,
  onSelect,
}: {
  value: string;
  keywords?: string[];
  icon: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  onSelect: () => void;
}) {
  return (
    <Command.Item value={value} keywords={keywords} onSelect={onSelect} className={row}>
      <span className="flex size-4 shrink-0 items-center justify-center text-fg-3">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint}
    </Command.Item>
  );
}

/**
 * cmdk's ranking, except "Ask Brain" always matches but ranks last, so typing a page name and
 * pressing Enter opens the page; Enter asks only when nothing else matches. "Ask about a chart
 * on this page" also always matches, just above "Ask Brain".
 */
const rank = (value: string, search: string, keywords?: string[]) =>
  value.startsWith('ask:')
    ? 0.0001
    : value.startsWith('chart:')
      ? Math.max(defaultFilter(value, search, keywords), 0.0002)
      : defaultFilter(value, search, keywords);

/** The palette offers at most this many charts from the page. */
const MAX_CHARTS = 3;

const icon = (Icon: LucideIcon) => <Icon aria-hidden className="size-4" />;

export function CommandPalette() {
  const { org, href, can } = useOrg();
  const router = useRouter();
  const layout = useShellLayout();
  const { paletteOpen, setPaletteOpen } = layout;
  const returnFocus = useReturnFocus(paletteOpen);
  const [search, setSearch] = useState('');
  const projects = (useProjects(org.id).data ?? []).filter((p) => p.status === 'ACTIVE');
  const orgs = useOrgs().data ?? [];
  const game = useGameInView();
  // Inside a game, that game's pages even before the project list loads; elsewhere, the last game.
  const active = useActiveProject(org.id).project;
  const named = game ? projects.find((p) => p.id === game.projectId) : active;
  const gamePages = game
    ? { name: named?.name ?? 'This game', base: game.base }
    : named
      ? { name: named.name, base: href(`/experiences/${named.id}`) }
      : null;
  const logout = useLogout();
  const canAsk = can('agent.run.create');
  const chartAsk = useChartAsk();
  const charts = useRegisteredCharts().slice(0, MAX_CHARTS);
  const recent = useRecentlyViewed(paletteOpen);

  const run = (action: () => void) => {
    setPaletteOpen(false);
    setSearch('');
    action();
  };
  const go = (path: string) => run(() => router.push(path));
  const question = search.trim();

  return (
    <Dialog.Root
      open={paletteOpen}
      onOpenChange={(open) => {
        setPaletteOpen(open);
        if (!open) setSearch('');
      }}
    >
      <Dialog.Portal>
        <DialogOverlay className="z-50" />
        <Dialog.Content
          onCloseAutoFocus={returnFocus}
          aria-describedby={undefined}
          className="fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl bg-surface shadow-pop data-[state=open]:animate-fade-up"
        >
          <Dialog.Title className="sr-only">Search and commands</Dialog.Title>
          <Command loop label="Search and commands" filter={rank}>
            <Command.Input
              value={search}
              onValueChange={setSearch}
              autoFocus
              placeholder={
                canAsk
                  ? 'Jump to a page, run a command, or ask Brain…'
                  : 'Jump to a page or run a command…'
              }
              className="h-12 w-full border-b border-line bg-transparent px-4 text-sm text-fg outline-none placeholder:text-fg-3"
            />
            <Command.List className="scrollbar-thin max-h-[min(420px,60vh)] overflow-y-auto pb-1.5">
              <Command.Empty className="px-4 py-6 text-center text-[13px] text-fg-3">
                Nothing matches.{canAsk ? ' Press Enter on “Ask Brain” to ask instead.' : ''}
              </Command.Empty>
              {recent.length > 0 ? (
                <Command.Group heading="Recently viewed" className={group}>
                  {recent.map((entry) => (
                    <Item
                      key={entry.path}
                      value={`recent:${entry.path} ${entry.label}`}
                      keywords={[entry.label, 'recent', 'history']}
                      icon={icon(Clock)}
                      onSelect={() => go(href(entry.path))}
                    >
                      {entry.label}
                    </Item>
                  ))}
                </Command.Group>
              ) : null}
              {gamePages ? (
                <Command.Group heading={gamePages.name} className={group}>
                  {EXPERIENCE_NAV.flatMap((g) => g.items).map((item) => (
                    <Item
                      key={item.slug || 'home'}
                      value={`game ${item.slug} ${item.label} ${(EXPERIENCE_SEARCH_KEYWORDS[item.slug] ?? []).join(' ')}`}
                      keywords={[
                        gamePages.name,
                        item.label,
                        ...(EXPERIENCE_SEARCH_KEYWORDS[item.slug] ?? []),
                      ]}
                      icon={icon(item.icon)}
                      onSelect={() =>
                        go(item.slug ? `${gamePages.base}/${item.slug}` : gamePages.base)
                      }
                    >
                      {item.label}
                    </Item>
                  ))}
                </Command.Group>
              ) : projects.length > 0 ? (
                <Command.Group heading="Funnels" className={group}>
                  {projects.map((project) => {
                    const funnel = EXPERIENCE_NAV.flatMap((g) => g.items).find(
                      (item) => item.slug === 'funnels',
                    );
                    if (!funnel) return null;
                    return (
                      <Item
                        key={`funnel-${project.id}`}
                        value={`funnel funnels ${project.name} conversion drop-off`}
                        keywords={['funnel', 'funnels', 'conversion', 'drop-off', project.name]}
                        icon={icon(funnel.icon)}
                        onSelect={() => go(href(`/experiences/${project.id}/funnels`))}
                      >
                        Funnels · {project.name}
                      </Item>
                    );
                  })}
                </Command.Group>
              ) : null}
              <Command.Group heading="Go to" className={group}>
                {[...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].map((item) => (
                  <Item
                    key={`${item.path}?${item.query ?? ''}`}
                    value={`nav:${item.label}`}
                    keywords={[item.label]}
                    icon={icon(item.icon)}
                    onSelect={() => go(`${href(item.path)}${item.query ? `?${item.query}` : ''}`)}
                  >
                    {item.label}
                  </Item>
                ))}
              </Command.Group>
              {projects.length > 0 ? (
                <Command.Group heading="Experiences" className={group}>
                  {projects.map((project) => (
                    <Item
                      key={project.id}
                      value={`exp:${project.id}`}
                      keywords={[project.name, 'game', 'experience']}
                      icon={
                        <GameIcon project={project} className="size-4 rounded-[4px] text-[9px]" />
                      }
                      onSelect={() => go(href(`/experiences/${project.id}`))}
                    >
                      {project.name}
                    </Item>
                  ))}
                  <Item
                    value="exp:all"
                    keywords={['all experiences', 'games']}
                    icon={icon(Boxes)}
                    onSelect={() => go(href('/experiences'))}
                  >
                    All experiences
                  </Item>
                </Command.Group>
              ) : null}
              <Command.Group heading="Actions" className={group}>
                {can('task.write') ? (
                  <Item
                    value="act:new-task"
                    keywords={['new task', 'create']}
                    icon={icon(SquarePen)}
                    hint={<Kbd>C</Kbd>}
                    onSelect={() => run(openNewTask)}
                  >
                    New task
                  </Item>
                ) : null}
                <Item
                  value="act:library"
                  keywords={['search', 'library', 'docs', 'pinned']}
                  icon={icon(Library)}
                  onSelect={() => go(href('/ai?tab=library'))}
                >
                  Search the library
                </Item>
                <Item
                  value="act:sidebar"
                  keywords={['sidebar', 'collapse', 'expand']}
                  icon={icon(PanelLeft)}
                  hint={<Kbd>[</Kbd>}
                  onSelect={() => run(layout.toggleSidebar)}
                >
                  {layout.collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
                </Item>
                {canAsk ? (
                  <Item
                    value="act:agent"
                    keywords={['agent', 'ai', 'chat', 'panel', 'brain']}
                    icon={icon(Sparkles)}
                    hint={<Kbd>⌘J</Kbd>}
                    onSelect={() => run(layout.toggleAi)}
                  >
                    {layout.aiOpen ? 'Close Brain' : 'Open Brain'}
                  </Item>
                ) : null}
                <Item
                  value="act:focus"
                  keywords={['focus', 'full screen', 'zen']}
                  icon={icon(Maximize2)}
                  onSelect={() => run(layout.toggleFocus)}
                >
                  {layout.focus ? 'Leave focus mode' : 'Focus mode'}
                </Item>
                <Item
                  value="act:report"
                  keywords={['bug', 'feedback', 'report', 'help']}
                  icon={icon(LifeBuoy)}
                  onSelect={() => run(() => openReportDialog())}
                >
                  Report a problem
                </Item>
                <Item
                  value="act:logout"
                  keywords={['log out', 'sign out']}
                  icon={icon(LogOut)}
                  onSelect={() => run(() => void logout())}
                >
                  Log out
                </Item>
              </Command.Group>
              {orgs.length > 1 ? (
                <Command.Group heading="Studios" className={group}>
                  {orgs
                    .filter((item) => item.org.id !== org.id)
                    .map((item) => (
                      <Item
                        key={item.org.id}
                        value={`org:${item.org.id}`}
                        keywords={[item.org.name, 'studio', 'switch']}
                        icon={<StudioIcon org={item.org} className="size-4 rounded text-[9px]" />}
                        onSelect={() => go(`/app/${item.org.slug}`)}
                      >
                        Switch to {item.org.name}
                      </Item>
                    ))}
                </Command.Group>
              ) : null}
              {chartAsk && charts.length > 0 ? (
                <Command.Group heading="Charts on this page" className={group}>
                  {charts.map(({ id, digest }) => (
                    <Item
                      key={id}
                      value={`chart:${id} ${digest.title}`}
                      keywords={[digest.title, 'chart', 'ask', 'explain', 'why']}
                      icon={icon(ChartLine)}
                      onSelect={() =>
                        run(() =>
                          chartAsk.ask(
                            chartQuestion(digest, question ? { question } : {}),
                          ),
                        )
                      }
                    >
                      {question ? (
                        <>
                          Ask about “{digest.title}”: <span className="text-fg">{question}</span>
                        </>
                      ) : (
                        <>Explain “{digest.title}”</>
                      )}
                    </Item>
                  ))}
                </Command.Group>
              ) : null}
              {/* Last, so Enter on a page name opens the page; it is first only when nothing else matches. */}
              {canAsk && question ? (
                <Command.Group heading="Brain" className={group} forceMount>
                  <Item
                    value={`ask:${question}`}
                    icon={<Sparkles aria-hidden className="size-4 text-brand" />}
                    hint={<CornerDownLeft aria-hidden className="size-3.5 text-fg-4" />}
                    onSelect={() => run(() => layout.askAgent(question))}
                  >
                    Ask Brain: <span className="text-fg">{question}</span>
                  </Item>
                </Command.Group>
              ) : null}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
