import {
  Bell,
  CalendarRange,
  Check,
  ChevronRight,
  CircleUser,
  Coins,
  Filter,
  FlaskConical,
  House,
  Inbox,
  LayoutGrid,
  Maximize2,
  X,
  ListTodo,
  PanelLeft,
  Repeat,
  Rocket,
  Search,
  Send,
  Sparkles,
  Activity,
} from 'lucide-react';
import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';
import { formatCompact } from '@/lib/format';
import { GameIcon, type PreviewGame } from './game';

/*
 * The hero: the ShipLua app as it is laid out now (studio menu, the game's own menu, a compact
 * top bar and the agent beside the page). The studio, tasks and every number except the live
 * player count are illustrative, and the page says so under the frame.
 */

type Icon = typeof House;

const STUDIO_NAV: { label: string; icon: Icon; count?: number }[] = [
  { label: 'Home', icon: LayoutGrid },
  { label: 'Inbox', icon: Inbox, count: 2 },
  { label: 'My tasks', icon: CircleUser },
  { label: 'Agent', icon: Send },
];

const WORKSPACE_NAV: { label: string; icon: Icon }[] = [
  { label: 'Tasks', icon: ListTodo },
  { label: 'Releases', icon: Rocket },
  { label: 'LiveOps', icon: CalendarRange },
];

const GAME_NAV: { label: string; icon: Icon; active?: boolean }[] = [
  { label: 'Game home', icon: House, active: true },
  { label: 'Realtime', icon: Activity },
  { label: 'Funnels', icon: Filter },
  { label: 'Engagement', icon: Repeat },
  { label: 'Monetization', icon: Coins },
  { label: 'A/B testing', icon: FlaskConical },
];

/** Daily active players over two weeks, in thousands; the update ships on day 9. */
const DAU = [612, 598, 640, 701, 688, 652, 630, 644, 702, 811, 868, 842, 835, 879];
const UPDATE_DAY = 9;

const TASKS: { title: string; who: string; state: 'done' | 'progress' | 'review' | 'todo' }[] = [
  { title: 'Import Halloween assets as models', who: 'JR', state: 'done' },
  { title: 'Bump Wally packages, rebuild with Rojo', who: 'MK', state: 'done' },
  { title: 'Finish pet idle animations', who: 'AS', state: 'progress' },
  { title: 'Wire the event shop UI', who: 'JR', state: 'review' },
  { title: 'Test the update on mobile', who: 'QA', state: 'todo' },
];

const STATE: Record<(typeof TASKS)[number]['state'], { label: string; dot: string }> = {
  done: { label: 'Done', dot: 'bg-ok' },
  progress: { label: 'In progress', dot: 'bg-warn' },
  review: { label: 'In review', dot: 'bg-accent' },
  todo: { label: 'To do', dot: 'bg-fg-4' },
};

function NavRow({
  label,
  icon: ItemIcon,
  active,
  count,
  indent,
}: {
  label: string;
  icon: Icon;
  active?: boolean;
  count?: number;
  indent?: boolean;
}) {
  return (
    <li
      className={cn(
        'flex h-7 items-center gap-2 rounded-md px-2 text-[12.5px] text-fg-3',
        indent && 'pl-6',
        active && 'bg-white/[0.06] text-fg',
      )}
    >
      <ItemIcon className="size-3.5 shrink-0" />
      <span className="flex-1 truncate">{label}</span>
      {count ? <span className="font-mono text-2xs text-fg-3">{count}</span> : null}
    </li>
  );
}

function DauChart() {
  const w = 560;
  const h = 132;
  const min = 560;
  const max = 900;
  const x = (i: number) => (i / (DAU.length - 1)) * w;
  const y = (v: number) => h - ((v - min) / (max - min)) * h;
  const line = DAU.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `0,${h} ${line} ${w},${h}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-32 w-full" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="wp-dau" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#2f5bff" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#2f5bff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} className="stroke-white/[0.05]" />
      ))}
      <line
        x1={x(UPDATE_DAY)}
        x2={x(UPDATE_DAY)}
        y1="0"
        y2={h}
        className="stroke-fg-3"
        strokeDasharray="2 3"
        vectorEffect="non-scaling-stroke"
      />
      <polygon points={area} fill="url(#wp-dau)" />
      <polyline
        points={line}
        fill="none"
        stroke="#6f8dff"
        strokeWidth="1.75"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Kpi({
  label,
  value,
  delta,
  live,
}: {
  label: string;
  value: string;
  delta?: string;
  live?: boolean;
}) {
  return (
    <div className="min-w-0 px-3 py-2.5 first:pl-0 max-sm:nth-3:border-l-0 max-sm:nth-3:pl-0">
      <p className="flex items-center gap-1.5 truncate text-2xs text-fg-3">
        {live ? <span aria-hidden className="size-1.5 rounded-full bg-ok" /> : null}
        {label}
      </p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-lg font-medium tracking-[-0.02em] text-fg tabular-nums">{value}</span>
        {delta ? <span className="text-2xs text-ok">{delta}</span> : null}
      </p>
    </div>
  );
}

function ToolCall({ name, detail }: { name: string; detail: string }) {
  return (
    <li className="flex items-center gap-2 rounded-md bg-white/[0.03] px-2 py-1.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
      <Check className="size-3 shrink-0 text-ok" aria-hidden />
      <span className="shrink-0 font-mono text-[10.5px] text-fg-2">{name}</span>
      <span className="min-w-0 truncate text-2xs text-fg-4">{detail}</span>
    </li>
  );
}

/** The agent's run: its words and the ShipLua tools it called, the way the chat panel shows them. */
function AgentPanel({ game }: { game: PreviewGame }) {
  return (
    <aside className="hidden min-w-0 flex-col border-l border-line bg-bg-subtle/50 xl:flex">
      <div className="flex h-10 items-center gap-2 border-b border-line px-3 text-[12.5px] text-fg-2">
        <Sparkles className="size-3.5 text-accent" aria-hidden />
        New chat
        <span className="ml-auto flex items-center gap-2 text-fg-3">
          <Maximize2 className="size-3" aria-hidden />
          <X className="size-3.5" aria-hidden />
        </span>
      </div>
      <div className="flex-1 space-y-2.5 p-3 text-[12.5px]">
        <p className="ml-auto w-fit max-w-[92%] rounded-lg bg-white/[0.06] px-2.5 py-1.5 leading-5 text-fg">
          Get <GameIcon game={game} className="mx-0.5 inline-flex size-3.5 align-[-2px]" />{' '}
          {game.name} ready for Halloween.
        </p>
        <ul className="space-y-1">
          <ToolCall name="get_game_metrics" detail="14 days, DAU +36%" />
          <ToolCall name="get_release_impact" detail="Update 41" />
        </ul>
        <p className="leading-5 text-fg-2">
          Players are up since Update 41. I drafted the event to start with Update 42, and the work
          it needs.
        </p>
        <ul className="space-y-1">
          <ToolCall name="draft_event_plan" detail="Halloween Hunt" />
          <ToolCall name="draft_task ×3" detail="Update 42" />
        </ul>
        <div className="rounded-lg bg-white/[0.03] p-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]">
          <p className="flex items-center gap-1.5 text-2xs text-accent">
            <span aria-hidden className="size-1.5 rounded-full bg-brand" />
            Waiting for approval
          </p>
          <p className="mt-1.5 text-fg">Schedule &ldquo;Halloween Hunt&rdquo; with the update</p>
          <p className="mt-1 text-2xs leading-4 text-fg-3">
            1 event and 3 tasks. Nothing is created until you approve.
          </p>
          <div aria-hidden className="mt-2.5 flex gap-1.5">
            <span className="inline-flex h-6 items-center rounded-md bg-fg px-2 text-2xs font-medium text-bg">
              Approve
            </span>
            <span className="inline-flex h-6 items-center rounded-md px-2 text-2xs text-fg-2 hairline">
              Edit
            </span>
          </div>
        </div>
      </div>
      <div className="m-3 mt-0 flex h-8 items-center rounded-md bg-bg px-2.5 text-2xs text-fg-4 hairline">
        Ask about your game
      </div>
    </aside>
  );
}

export function WorkspacePreview({ game }: { game: PreviewGame }) {
  return (
    <figure
      aria-label={`Example ShipLua workspace showing ${game.name}`}
      className="overflow-hidden rounded-xl bg-surface text-left shadow-pop"
    >
      {/* Top bar */}
      <div className="flex h-10 items-center gap-2 border-b border-line px-3 text-[12.5px]">
        <PanelLeft className="size-3.5 shrink-0 text-fg-3" aria-hidden />
        <span className="hidden text-fg-3 sm:inline">Pier Studio</span>
        <ChevronRight className="hidden size-3 text-fg-4 sm:inline" aria-hidden />
        <span className="flex min-w-0 items-center gap-1.5 text-fg-2">
          <GameIcon game={game} />
          <span className="truncate">{game.name}</span>
        </span>
        <ChevronRight className="size-3 text-fg-4" aria-hidden />
        <span className="truncate text-fg">Game home</span>
        <span className="ml-auto hidden h-6 w-52 items-center gap-2 rounded-md bg-bg px-2 text-2xs text-fg-4 hairline lg:flex">
          <Search className="size-3" aria-hidden />
          Search or jump to…
          <kbd className="ml-auto font-mono">⌘K</kbd>
        </span>
        <Bell className="hidden size-3.5 text-fg-3 sm:block" aria-hidden />
        <Sparkles className="hidden size-3.5 text-[#6f8dff] sm:block" aria-hidden />
        <Maximize2 className="hidden size-3.5 text-fg-3 sm:block" aria-hidden />
        <DemoDataBadge label="Example" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[188px_minmax(0,1fr)] xl:grid-cols-[188px_minmax(0,1fr)_256px]">
        {/* Sidebar: studio items, then the game's own menu */}
        <nav aria-hidden className="hidden border-r border-line bg-bg-subtle/60 p-2 md:block">
          <ul className="space-y-px">
            {STUDIO_NAV.map((item) => (
              <NavRow key={item.label} {...item} />
            ))}
          </ul>
          <p className="mt-4 px-2 pb-1 text-2xs text-fg-4">Workspace</p>
          <ul className="space-y-px">
            {WORKSPACE_NAV.map((item) => (
              <NavRow key={item.label} {...item} />
            ))}
          </ul>
          <p className="mt-4 px-2 pb-1 text-2xs text-fg-4">Games</p>
          <div className="flex h-7 items-center gap-2 px-2 text-[12.5px] text-fg-2">
            <GameIcon game={game} />
            <span className="truncate">{game.name}</span>
          </div>
          <ul className="space-y-px">
            {GAME_NAV.map((item) => (
              <NavRow key={item.label} {...item} indent />
            ))}
          </ul>
        </nav>

        {/* Game home */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
            <p className="text-[13px] font-medium text-fg">Game home</p>
            <div aria-hidden className="flex gap-1 text-2xs">
              <span className="rounded-md bg-white/[0.06] px-2 py-1 text-fg">Overview</span>
              <span className="px-2 py-1 text-fg-3">Players</span>
              <span className="px-2 py-1 text-fg-3">Revenue</span>
            </div>
            <span className="ml-auto rounded-md px-2 py-1 text-2xs text-fg-3 hairline">
              Last 14 days
            </span>
          </div>

          <div className="px-4 pt-1">
            <div className="grid grid-cols-2 divide-x divide-line border-b border-line sm:grid-cols-4">
              <Kpi
                label="Playing now"
                value={game.playing !== null ? formatCompact(game.playing) : '4.2K'}
                live
              />
              <Kpi label="Daily players" value="879K" delta="+36%" />
              <Kpi label="D1 retention" value="31.4%" delta="+2.1" />
              <Kpi label="Avg. session" value="24m" />
            </div>

            <div className="pt-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-3">
                <span className="text-fg-2">Daily active players</span>
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="h-px w-3 border-t border-dashed border-fg-3" />
                  Update 41
                </span>
              </div>
              <DauChart />
            </div>
          </div>

          <div className="border-t border-line">
            <div className="flex items-center gap-2 px-4 py-2 text-2xs text-fg-3">
              <Rocket className="size-3" aria-hidden />
              <span className="text-fg-2">Update 42</span>
              <span>Fri 30 Oct</span>
              <span className="ml-auto font-mono">2 / 5</span>
            </div>
            <ul className="divide-y divide-line border-t border-line">
              {TASKS.map((task) => (
                <li
                  key={task.title}
                  className="flex h-8 items-center gap-2.5 px-4 text-[12.5px] text-fg-2"
                >
                  <span
                    aria-hidden
                    className={cn('size-1.5 shrink-0 rounded-full', STATE[task.state].dot)}
                  />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate',
                      task.state === 'done' && 'text-fg-3 line-through',
                    )}
                  >
                    {task.title}
                  </span>
                  <span className="hidden text-2xs text-fg-3 sm:inline">
                    {STATE[task.state].label}
                  </span>
                  <span className="flex size-5 items-center justify-center rounded-full bg-surface-3 text-[9px] font-medium text-fg-2">
                    {task.who}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <AgentPanel game={game} />
      </div>
    </figure>
  );
}
