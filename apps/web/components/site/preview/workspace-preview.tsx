import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Cable,
  Check,
  ChevronsUpDown,
  CircleUser,
  Coins,
  Compass,
  Filter,
  FlaskConical,
  HeartPulse,
  House,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  Maximize2,
  PanelLeft,
  Bell,
  SquarePen,
  X,
  ChevronDown,
  MessageSquareText,
  Repeat,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';
import { GameIcon, type PreviewGame } from './game';

/*
 * The hero: one game's page in the ShipLua app, laid out the way the app lays it out (the game's
 * own menu, the Studio / Game / Section bar, the game header, "This week in numbers" with
 * releases on the chart, "Worth asking", and the agent). Sections the app has not filled with
 * data yet are marked Soon. Keep this in step with components/experience/* and the app shell.
 * Every number is illustrative; the page says so under the frame.
 */

type Icon = typeof House;

const TOP_NAV: { label: string; icon: Icon; count?: number }[] = [
  { label: 'Home', icon: LayoutGrid },
  { label: 'Inbox', icon: Inbox, count: 2 },
  { label: 'My tasks', icon: CircleUser },
  { label: 'Agent', icon: Send },
];

/** The game's own menu, as components/experience/nav.ts groups it. */
const GAME_NAV: { group: string; items: { label: string; icon: Icon; soon?: boolean }[] }[] = [
  {
    group: 'Overview',
    items: [
      { label: 'Game home', icon: House },
      { label: 'Realtime', icon: Activity, soon: true },
      { label: 'Dashboards', icon: LayoutDashboard, soon: true },
    ],
  },
  {
    group: 'Analytics',
    items: [
      { label: 'Explore', icon: Compass, soon: true },
      { label: 'Funnels', icon: Filter, soon: true },
      { label: 'Engagement', icon: Repeat, soon: true },
      { label: 'Monetization', icon: Coins, soon: true },
      { label: 'Health', icon: HeartPulse, soon: true },
      { label: 'Anomalies', icon: AlertTriangle, soon: true },
    ],
  },
  {
    group: 'Experiments',
    items: [
      { label: 'A/B testing', icon: FlaskConical, soon: true },
      { label: 'Remote configs', icon: SlidersHorizontal, soon: true },
    ],
  },
  {
    group: 'Build',
    items: [
      { label: 'Code reviews', icon: ShieldCheck },
      { label: 'Player feedback', icon: MessageSquareText },
    ],
  },
  {
    group: 'Configure',
    items: [
      { label: 'Integration', icon: Cable, soon: true },
      { label: 'Game settings', icon: Settings },
    ],
  },
];

/** Daily active users over two weeks, in thousands; Update 41 shipped on day 9. */
const DAU = [612, 598, 640, 701, 688, 652, 630, 644, 702, 811, 868, 842, 835, 879];
const RELEASE_DAY = 9;

const METRICS: { label: string; value: string; delta: string; up: boolean }[] = [
  { label: 'Daily active users', value: '879K', delta: '+36%', up: true },
  { label: 'Day 1 retention', value: '31.4%', delta: '+2.1 pts', up: true },
  { label: 'Average session length', value: '24m', delta: '+3%', up: true },
  { label: 'Crash rate', value: '0.6%', delta: '+0.2 pts', up: false },
];

const WORTH_ASKING = [
  'Daily players rose 36% after Update 41. What drove it?',
  'Crash rate is up since the update. Which version?',
  'Is Update 42 ready to ship on Friday?',
];

function NavRow({
  label,
  icon: ItemIcon,
  active,
  soon,
  count,
}: {
  label: string;
  icon: Icon;
  active?: boolean;
  soon?: boolean;
  count?: number;
}) {
  return (
    <li
      className={cn(
        'flex h-[26px] items-center gap-2 rounded-md px-2 text-[12.5px]',
        active ? 'bg-white/[0.06] text-fg' : soon ? 'text-fg-4' : 'text-fg-3',
      )}
    >
      <ItemIcon className="size-3.5 shrink-0" />
      <span className="flex-1 truncate">{label}</span>
      {soon ? <span className="text-[10px] text-fg-4">Soon</span> : null}
      {count ? <span className="font-mono text-2xs text-fg-3">{count}</span> : null}
    </li>
  );
}

function DauChart() {
  const w = 560;
  const h = 120;
  const min = 560;
  const max = 900;
  const x = (i: number) => (i / (DAU.length - 1)) * w;
  const y = (v: number) => h - ((v - min) / (max - min)) * h;
  const line = DAU.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full" preserveAspectRatio="none" aria-hidden>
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
        x1={x(RELEASE_DAY)}
        x2={x(RELEASE_DAY)}
        y1="0"
        y2={h}
        className="stroke-fg-3"
        strokeDasharray="2 3"
        vectorEffect="non-scaling-stroke"
      />
      <polygon points={`0,${h} ${line} ${w},${h}`} fill="url(#wp-dau)" />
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

function Sidebar({ game }: { game: PreviewGame }) {
  return (
    <nav
      aria-hidden
      className="hidden max-h-[620px] overflow-hidden border-r border-line bg-bg-subtle/60 md:block"
    >
      <div className="flex h-10 items-center gap-2 border-b border-line px-3 text-[12.5px]">
        <span className="flex size-4 items-center justify-center rounded bg-surface-3 text-[9px] font-semibold text-fg-2">
          P
        </span>
        <span className="truncate text-fg-2">Pier Studio</span>
        <ChevronDown className="size-3 text-fg-3" />
        <span className="ml-auto flex items-center gap-2 text-fg-3">
          <Search className="size-3.5" />
          <SquarePen className="size-3.5" />
          <PanelLeft className="size-3.5" />
        </span>
      </div>
      <div className="p-2">
        <ul className="space-y-px">
          {TOP_NAV.map((item) => (
            <NavRow key={item.label} {...item} />
          ))}
        </ul>
        <div className="mt-3 flex h-[26px] items-center gap-2 px-2 text-[12.5px] text-fg-3">
          <ArrowLeft className="size-3.5" />
          Studio home
        </div>
        <div className="mt-1 flex items-center gap-2 px-2 py-1.5">
          <GameIcon game={game} className="size-5 rounded-md" />
          <span className="truncate text-[12.5px] font-medium text-fg">{game.name}</span>
        </div>
        {GAME_NAV.map((group) => (
          <div key={group.group} className="mt-2.5">
            <p className="px-2 pb-0.5 text-2xs text-fg-4">{group.group}</p>
            <ul className="space-y-px">
              {group.items.map((item) => (
                <NavRow key={item.label} {...item} active={item.label === 'Game home'} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

function AgentPanel({ game }: { game: PreviewGame }) {
  const steps = [
    ['get_game_metrics', 'Read 14 days of numbers'],
    ['get_release_impact', 'Compared before and after Update 41'],
    ['draft_event_plan', 'Drafted the event with tasks'],
  ];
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
      <div className="flex-1 space-y-3 p-3 text-[12.5px]">
        <p className="ml-auto w-fit max-w-[90%] rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-fg">
          Plan a Halloween event for {game.name} with Update 42.
        </p>
        <ul className="space-y-1.5">
          {steps.map(([tool, text]) => (
            <li key={tool} className="flex items-start gap-2">
              <Check className="mt-0.5 size-3 shrink-0 text-ok" aria-hidden />
              <span className="min-w-0">
                <span className="block text-fg-2">{text}</span>
                <span className="block font-mono text-[10px] text-fg-4">{tool}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="rounded-lg bg-white/[0.03] p-2.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]">
          <p className="flex items-center gap-1.5 text-2xs text-accent">
            <span aria-hidden className="size-1.5 rounded-full bg-brand" />
            Waiting for approval
          </p>
          <p className="mt-1.5 text-fg">Halloween Hunt, Fri 30 Oct to Fri 6 Nov</p>
          <p className="mt-1 text-2xs leading-4 text-fg-3">
            An event on the LiveOps calendar and 3 tasks. Nothing is created until an owner approves
            the plan.
          </p>
          <div aria-hidden className="mt-2.5 flex gap-1.5">
            <span className="inline-flex h-6 items-center rounded-md bg-fg px-2 text-2xs font-medium text-bg">
              Approve
            </span>
            <span className="inline-flex h-6 items-center rounded-md px-2 text-2xs text-fg-2 hairline">
              Review plan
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
      <div className="grid grid-cols-1 md:grid-cols-[188px_minmax(0,1fr)] xl:grid-cols-[188px_minmax(0,1fr)_256px]">
        <Sidebar game={game} />

        <div className="min-w-0">
          {/* Studio / Game / Section */}
          <div className="flex h-10 items-center gap-1.5 border-b border-line px-4 text-[12.5px]">
            <span className="hidden truncate text-fg-3 sm:inline">Pier Studio</span>
            <span aria-hidden className="hidden text-fg-4 sm:inline">
              /
            </span>
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-fg">
              <GameIcon game={game} />
              <span className="truncate">{game.name}</span>
              <ChevronsUpDown className="size-3 shrink-0 text-fg-3" aria-hidden />
            </span>
            <span aria-hidden className="text-fg-4">
              /
            </span>
            <span className="truncate text-fg-2">Game home</span>
            <span className="ml-auto flex shrink-0 items-center gap-2.5 text-fg-3">
              <span className="hidden h-6 w-48 items-center gap-2 rounded-md bg-bg px-2 text-2xs text-fg-4 hairline lg:flex">
                <Search className="size-3" aria-hidden />
                Search or jump to…
                <kbd className="ml-auto font-mono">⌘K</kbd>
              </span>
              <Bell className="hidden size-3.5 sm:block" aria-hidden />
              <Sparkles className="hidden size-3.5 text-[#6f8dff] sm:block" aria-hidden />
              <Maximize2 className="hidden size-3.5 sm:block" aria-hidden />
              <DemoDataBadge label="Example" />
            </span>
          </div>

          {/* Game header */}
          <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
            <GameIcon game={game} className="size-10 rounded-lg text-base" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold tracking-[-0.02em] text-fg">
                {game.name}
              </p>
              <dl className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-2xs">
                {[
                  ['Role', 'Owner'],
                  ['Studio', 'Pier Studio'],
                  ['Platform', 'Roblox'],
                ].map(([label, value]) => (
                  <div key={label} className="flex gap-1">
                    <dt className="text-fg-3">{label}</dt>
                    <dd className="text-fg-2">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <Settings className="size-3.5 text-fg-3" aria-hidden />
          </div>

          <div className="space-y-4 px-4 py-4">
            <section>
              <h3 className="text-xs font-medium text-fg-2">This week in numbers</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
                {METRICS.map((metric, index) => (
                  <div
                    key={metric.label}
                    className={cn(
                      'min-w-0 rounded-lg px-2.5 py-2 hairline',
                      index === 0 &&
                        'bg-white/[0.04] shadow-[inset_0_0_0_1px_rgb(111_141_255/0.35)]',
                    )}
                  >
                    <p className="truncate text-2xs text-fg-3">{metric.label}</p>
                    <p className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-base font-medium text-fg tabular-nums">
                        {metric.value}
                      </span>
                      <span className={cn('text-[10px]', metric.up ? 'text-ok' : 'text-warn')}>
                        {metric.delta}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <div className="flex items-center gap-3 text-2xs text-fg-3">
                  <span className="text-fg-2">Daily active users, daily</span>
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden className="h-px w-3 border-t border-dashed border-fg-3" />
                    Update 41
                  </span>
                </div>
                <DauChart />
              </div>
            </section>

            <section>
              <h3 className="text-xs font-medium text-fg-2">Worth asking</h3>
              <ul className="mt-2 divide-y divide-line rounded-lg hairline">
                {WORTH_ASKING.map((question) => (
                  <li
                    key={question}
                    className="flex items-center gap-3 px-3 py-2 text-[12.5px] text-fg-2"
                  >
                    <span className="min-w-0 flex-1 truncate">{question}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-2xs text-fg-2 hairline">
                      Ask <ArrowUpRight className="size-3" aria-hidden />
                    </span>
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
