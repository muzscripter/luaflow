import {
  type LucideIcon,
  Bell,
  CalendarRange,
  Check,
  Eye,
  ChevronRight,
  CircleUser,
  Coins,
  Filter,
  FlaskConical,
  House,
  Inbox,
  LayoutGrid,
  Maximize2,
  Pin,
  Settings,
  Star,
  ThumbsUp,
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
import { CountUp, type CountFormat } from '@/components/site/fx/count-up';
import { cn } from '@/lib/cn';
import { Delta, Kpi } from './delta';
import { GameIcon, type PreviewGame } from './game';

/*
 * The hero: the shipLua app as it is laid out now (studio menu, the game's own menu, a compact
 * top bar and the agent beside the page). The game's public counts come from Roblox; the studio,
 * tasks and analytics are illustrative, sized like a top game, and the page says so under the
 * frame. On load the numbers count up, the chart draws and the agent's steps arrive one by one.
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
  { label: 'Updates', icon: Rocket },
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

/** Daily active players over two weeks, in millions; the update ships on day 9. */
const DAU = [4.62, 4.55, 4.71, 4.9, 4.84, 4.7, 4.66, 4.74, 4.98, 5.42, 5.71, 5.6, 5.58, 5.83];
const UPDATE_DAY = 9;

/**
 * Four of the Game home KPI tiles, in the app's order; the first tile is the one charted.
 * `good` colours the change: a crash rate going down is good.
 */
const METRICS: {
  label: string;
  value: number;
  format: CountFormat;
  delta: string;
  down?: boolean;
  goodDirection: 'up' | 'down';
  icon: LucideIcon;
  trend: number[];
}[] = [
  {
    label: 'Daily active users',
    value: 5_830_000,
    format: 'compact',
    delta: '18%',
    goodDirection: 'up',
    icon: CircleUser,
    trend: DAU,
  },
  {
    label: 'Day 1 retention',
    value: 38.2,
    format: 'percent',
    delta: '1.4',
    goodDirection: 'up',
    icon: Repeat,
    trend: [36.4, 36.9, 36.5, 37.1, 36.8, 37.6, 38, 38.2],
  },
  {
    label: 'Average session length',
    value: 31,
    format: 'minutes',
    delta: '4%',
    goodDirection: 'up',
    icon: Activity,
    trend: [29, 30, 29.5, 30.4, 30, 31, 31],
  },
  {
    label: 'Crash rate',
    value: 0.3,
    format: 'percent',
    delta: '0.2',
    down: true,
    goodDirection: 'down',
    icon: Activity,
    trend: [0.52, 0.5, 0.49, 0.5, 0.38, 0.32, 0.3],
  },
];

const RELEASES = [
  { name: 'Update 42 · Halloween', when: 'Fri 30 Oct' },
  { name: 'Update 41 · Trading board', when: 'Shipped 20 Oct' },
  { name: 'Update 40 · Pet hotel', when: 'Shipped 6 Oct' },
];

const HEALTH = [
  { title: 'Client crashes down since version 41.2', dot: 'bg-ok' },
  { title: 'Server memory climbs on servers over 6 hours', dot: 'bg-status-warn' },
  { title: 'Server frame rate 59.6 average', dot: 'bg-ok' },
];

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values
    .map(
      (v, i) =>
        `${((i / (values.length - 1)) * 100).toFixed(1)},${(18 - ((v - min) / span) * 16).toFixed(1)}`,
    )
    .join(' ');
  return (
    <svg viewBox="0 0 100 20" className="mt-1 h-4 w-full" preserveAspectRatio="none" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke="#6f8dff"
        strokeOpacity="0.7"
        strokeWidth="1.25"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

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
      {count ? <span className="font-mono text-2xs text-fg-2">{count}</span> : null}
    </li>
  );
}

function DauChart() {
  const w = 560;
  const h = 132;
  const min = 4.3;
  const max = 6;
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
      <polygon points={area} fill="url(#wp-dau)" className="site-chart-fill" />
      <polyline
        points={line}
        fill="none"
        stroke="#6f8dff"
        strokeWidth="1.75"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="site-chart-line"
      />
    </svg>
  );
}

/** Entrance timing for one piece of the hero, in milliseconds after the page loads. */
function at(ms: number) {
  return { className: 'site-hero-step', style: { animationDelay: `${ms}ms` } };
}

function ToolCall({ name, detail, delay }: { name: string; detail: string; delay: number }) {
  const step = at(delay);
  return (
    <li
      style={step.style}
      className={cn(
        step.className,
        'flex items-center gap-2 rounded-md bg-white/[0.03] px-2 py-1.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]',
      )}
    >
      <Check className="size-3 shrink-0 text-ok" aria-hidden />
      <span className="shrink-0 font-mono text-[11px] text-fg-2">{name}</span>
      <span className="min-w-0 truncate text-2xs text-fg-2">{detail}</span>
    </li>
  );
}

/** The agent's run: its words and the shipLua tools it called, the way the chat panel shows them. */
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
        <p
          style={at(900).style}
          className={cn(
            at(900).className,
            'ml-auto w-fit max-w-[92%] rounded-lg bg-white/[0.06] px-2.5 py-1.5 leading-5 text-fg',
          )}
        >
          Get {game.name} ready for Halloween.
        </p>
        <ul className="space-y-1">
          <ToolCall name="get_game_metrics" detail="14 days, DAU +18%" delay={1300} />
          <ToolCall name="get_release_impact" detail="Update 41" delay={1600} />
        </ul>
        <p style={at(2000).style} className={cn(at(2000).className, 'leading-5 text-fg-2')}>
          Players are up since Update 41. I drafted the event to start with Update 42, and the work
          it needs.
        </p>
        <ul className="space-y-1">
          <ToolCall name="draft_event_plan" detail="Halloween Hunt" delay={2400} />
          <ToolCall name="draft_task ×3" detail="Update 42" delay={2700} />
        </ul>
        <div
          style={at(3100).style}
          className={cn(
            at(3100).className,
            'rounded-lg bg-white/[0.03] p-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]',
          )}
        >
          <p className="flex items-center gap-1.5 text-2xs text-accent">
            <span aria-hidden className="size-1.5 rounded-full bg-brand" />
            Waiting for approval
          </p>
          <p className="mt-1.5 text-fg">Schedule &ldquo;Halloween Hunt&rdquo; with the update</p>
          <p className="mt-1 text-2xs leading-4 text-fg-2">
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
      <div className="m-3 mt-0 flex h-8 items-center rounded-md bg-bg px-2.5 text-2xs text-fg-2 hairline">
        Ask about your game
      </div>
    </aside>
  );
}

export function WorkspacePreview({ game }: { game: PreviewGame }) {
  return (
    <figure
      aria-label={`Example shipLua workspace showing ${game.name}`}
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
        <span className="ml-auto hidden h-6 w-52 items-center gap-2 rounded-md bg-bg px-2 text-2xs text-fg-2 hairline lg:flex">
          <Search className="size-3" aria-hidden />
          Search or jump to…
          <kbd className="ml-auto font-mono">⌘K</kbd>
        </span>
        <Bell className="hidden size-3.5 text-fg-3 sm:block" aria-hidden />
        <Sparkles className="hidden size-3.5 text-[#6f8dff] sm:block" aria-hidden />
        <Maximize2 className="hidden size-3.5 text-fg-3 sm:block" aria-hidden />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[188px_minmax(0,1fr)] xl:grid-cols-[188px_minmax(0,1fr)_256px]">
        {/* Sidebar: studio items, then the game's own menu */}
        <nav aria-hidden className="hidden border-r border-line bg-bg-subtle/60 p-2 md:block">
          <ul className="space-y-px">
            {STUDIO_NAV.map((item) => (
              <NavRow key={item.label} {...item} />
            ))}
          </ul>
          <p className="mt-4 px-2 pb-1 text-2xs text-fg-2">Workspace</p>
          <ul className="space-y-px">
            {WORKSPACE_NAV.map((item) => (
              <NavRow key={item.label} {...item} />
            ))}
          </ul>
          <p className="mt-4 px-2 pb-1 text-2xs text-fg-2">Games</p>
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

        {/* Game home, laid out like components/experience/sections/game-home.tsx */}
        <div className="min-w-0">
          <div className="flex items-center gap-3 px-4 pt-4">
            <GameIcon game={game} className="size-9 rounded-lg text-sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold tracking-[-0.02em] text-fg">
                {game.name}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-2xs text-fg-2">
                {game.playing !== null ? (
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="size-1.5 rounded-full bg-ok" />
                    <CountUp value={game.playing} format="compact" delay={300} /> playing now
                  </span>
                ) : null}
                {game.likeRatio !== null ? (
                  <span className="flex items-center gap-1" title="Likes">
                    <ThumbsUp className="size-3" aria-hidden />
                    {Math.round(game.likeRatio * 100)}%
                  </span>
                ) : null}
                {game.favorites !== null ? (
                  <span className="flex items-center gap-1" title="Favorites">
                    <Star className="size-3" aria-hidden />
                    <CountUp value={game.favorites} format="compact" delay={300} />
                  </span>
                ) : null}
                {game.visits !== null ? (
                  <span className="flex items-center gap-1" title="Visits">
                    <Eye className="size-3" aria-hidden />
                    <CountUp value={game.visits} format="compact" delay={300} />
                  </span>
                ) : null}
              </p>
            </div>
            <Pin className="size-3.5 text-fg-3" aria-hidden />
            <Settings className="size-3.5 text-fg-3" aria-hidden />
          </div>

          <div className="flex flex-wrap items-center gap-2 px-4 pt-3 text-2xs">
            <span aria-hidden className="flex rounded-md p-0.5 hairline">
              {['7d', '14d', '28d', '90d'].map((range) => (
                <span
                  key={range}
                  className={cn(
                    'rounded px-1.5 py-0.5',
                    range === '14d' ? 'bg-white/[0.08] text-fg' : 'text-fg-3',
                  )}
                >
                  {range}
                </span>
              ))}
            </span>
            <span className="rounded-md px-2 py-1 text-fg-2 hairline">Compare</span>
            <span className="ml-auto hidden text-fg-4 sm:inline">
              Read from Roblox 4 minutes ago
            </span>
          </div>

          <div className="px-4 pt-3">
            <div className="grid grid-cols-2 gap-3 overflow-hidden rounded-lg hairline sm:grid-cols-4 sm:gap-0">
              {METRICS.map((metric, index) => (
                <div
                  key={metric.label}
                  style={at(450 + index * 90).style}
                  className={cn(
                    at(0).className,
                    'min-w-0 border-line px-2.5 pt-2 pb-1.5 [&:not(:first-child)]:border-l',
                    index === 0 && 'shadow-[inset_0_-2px_0_#2f5bff]',
                  )}
                >
                  <Kpi
                    icon={metric.icon}
                    label={metric.label}
                    delta={
                      <Delta
                        value={metric.delta}
                        direction={metric.down ? 'down' : 'up'}
                        goodDirection={metric.goodDirection}
                      />
                    }
                  >
                    <CountUp
                      value={metric.value}
                      format={metric.format}
                      delay={450 + index * 90}
                      className="text-[15px] font-medium text-fg tabular-nums"
                    />
                  </Kpi>
                  <Sparkline values={metric.trend} />
                </div>
              ))}
            </div>
          </div>

          <div className="px-4 pt-3">
            <div className="flex items-baseline gap-2 text-2xs">
              <span className="text-[12.5px] text-fg-2">Daily active users</span>
              <span className="hidden truncate text-fg-4 sm:inline">Unique players each day</span>
              <span className="ml-auto flex items-center gap-1.5 text-fg-3">
                <span aria-hidden className="h-px w-3 border-t border-dashed border-fg-3" />
                Update 41
              </span>
            </div>
            <DauChart />
          </div>

          <div className="grid grid-cols-1 gap-3 px-4 pt-1 pb-4 sm:grid-cols-2">
            <section className="rounded-lg p-3 hairline">
              <h3 className="flex items-center justify-between text-xs text-fg-2">
                Updates <span className="text-2xs text-fg-2">All updates</span>
              </h3>
              <ul className="mt-2 space-y-1.5 text-[12px]">
                {RELEASES.map((release) => (
                  <li key={release.name} className="flex items-center gap-2">
                    <Rocket className="size-3 shrink-0 text-fg-3" aria-hidden />
                    <span className="truncate text-fg-2">{release.name}</span>
                    <span className="ml-auto shrink-0 text-2xs text-fg-2">{release.when}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-lg p-3 hairline">
              <h3 className="flex items-center justify-between text-xs text-fg-2">
                Health <span className="text-2xs text-fg-2">Open Health</span>
              </h3>
              <ul className="mt-2 space-y-1.5 text-[12px]">
                {HEALTH.map((alert) => (
                  <li key={alert.title} className="flex items-center gap-2">
                    <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', alert.dot)} />
                    <span className="truncate text-fg-2">{alert.title}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>

        <AgentPanel game={game} />
      </div>
    </figure>
  );
}
