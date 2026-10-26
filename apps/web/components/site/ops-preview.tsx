import {
  Activity,
  BarChart3,
  Bot,
  Boxes,
  CalendarRange,
  ChevronDown,
  LayoutGrid,
  ListChecks,
  Rocket,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';

/*
 * The homepage hero: a sample ShipLua workspace on the Overview screen. Everything here is
 * illustrative and labelled as sample data; the studio and experience are fictional.
 */

const NAV: { label: string; icon: typeof LayoutGrid; active?: boolean; count?: number }[] = [
  { label: 'Overview', icon: LayoutGrid, active: true },
  { label: 'Experiences', icon: Boxes },
  { label: 'AI Operations', icon: Bot, count: 1 },
  { label: 'Tasks', icon: ListChecks },
  { label: 'Releases', icon: Rocket },
  { label: 'LiveOps', icon: CalendarRange },
  { label: 'Analytics', icon: BarChart3 },
  { label: 'Guardian', icon: ShieldCheck },
  { label: 'Team', icon: Users },
  { label: 'Activity', icon: Activity },
];

const ATTENTION: { tone: 'danger' | 'warn' | 'idle'; title: string; detail: string }[] = [
  {
    tone: 'danger',
    title: 'Receipt handler grants before saving',
    detail: 'Guardian, Shop.server.lua:42',
  },
  {
    tone: 'warn',
    title: 'Combat Update has 2 blocking tasks',
    detail: 'Release due Friday, 30 Oct',
  },
  {
    tone: 'idle',
    title: 'Tutorial changes await your approval',
    detail: 'Proposed by the Analytics agent',
  },
];

const TONE_DOT = { danger: 'bg-danger', warn: 'bg-warn', idle: 'bg-fg-3' };

const ACTIVITY = [
  { who: 'MK', text: 'moved Optimize combat VFX to Review', when: '12m' },
  { who: 'JR', text: 'closed Inventory replication bug', when: '1h' },
  { who: 'AS', text: 'commented on Yuta animations', when: '2h' },
];

/** Day 1 retention, last 14 days, in percent. v1.8 shipped on day 7. */
const RETENTION = [
  31.4, 31.0, 31.6, 31.2, 30.9, 31.5, 31.2, 29.6, 28.4, 27.9, 27.5, 27.3, 27.0, 27.1,
];

function Sparkline() {
  const w = 220;
  const h = 44;
  const min = 26;
  const max = 32;
  const x = (i: number) => (i / (RETENTION.length - 1)) * w;
  const y = (v: number) => h - ((v - min) / (max - min)) * h;
  const points = RETENTION.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-11 w-full" preserveAspectRatio="none" aria-hidden>
      <line
        x1={x(7)}
        x2={x(7)}
        y1="0"
        y2={h}
        className="stroke-line-strong"
        strokeDasharray="2 3"
      />
      <polyline
        points={points}
        fill="none"
        className="stroke-fg-2"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={x(RETENTION.length - 1)} cy={y(27.1)} r="2.5" className="fill-warn" />
    </svg>
  );
}

function Panel({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('min-w-0 rounded-lg bg-bg hairline', className)}>
      <header className="flex h-9 items-center justify-between gap-2 border-b border-line px-3">
        <h3 className="truncate text-xs font-medium text-fg-2">{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function OpsPreview() {
  return (
    <figure
      aria-label="Sample ShipLua workspace showing a studio overview"
      className="overflow-hidden rounded-xl bg-surface shadow-pop"
    >
      {/* Top bar */}
      <div className="flex h-11 items-center gap-3 border-b border-line px-3">
        <span className="flex min-w-0 items-center gap-2 text-[13px]">
          <span
            aria-hidden
            className="flex size-5 shrink-0 items-center justify-center rounded bg-surface-3 text-2xs font-semibold text-fg-2"
          >
            N
          </span>
          <span className="truncate text-fg">North Pier Studio</span>
          <ChevronDown className="size-3.5 shrink-0 text-fg-3" aria-hidden />
        </span>
        <span className="hidden text-fg-4 sm:inline" aria-hidden>
          /
        </span>
        <span className="hidden truncate text-[13px] text-fg-2 sm:inline">Harbor Tycoon</span>
        <span className="ml-auto hidden h-7 w-56 items-center gap-2 rounded-md bg-bg px-2.5 text-xs text-fg-3 hairline lg:flex">
          <Search className="size-3.5" aria-hidden />
          Ask or search
          <kbd className="ml-auto font-mono text-2xs text-fg-4">Ctrl K</kbd>
        </span>
        <span className="ml-auto lg:ml-0">
          <DemoDataBadge label="Sample workspace" />
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[184px_minmax(0,1fr)]">
        {/* Sidebar */}
        <nav aria-hidden className="hidden border-r border-line bg-bg-subtle/60 p-2 md:block">
          <ul className="space-y-px">
            {NAV.map((item) => (
              <li
                key={item.label}
                className={cn(
                  'flex h-7 items-center gap-2.5 rounded-md px-2 text-[13px] text-fg-3',
                  item.active && 'bg-surface-2 text-fg',
                )}
              >
                <item.icon className="size-3.5 shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                {item.count ? (
                  <span className="rounded-sm bg-surface-3 px-1 font-mono text-2xs text-fg-2">
                    {item.count}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </nav>

        {/* Overview */}
        <div className="min-w-0 p-3 sm:p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1">
            <p className="text-[15px] font-medium text-fg">Studio Pulse</p>
            <p className="font-mono text-2xs text-fg-3">Tue 27 Oct, 09:00</p>
          </div>
          <p className="mt-1 max-w-[62ch] px-1 text-[13px] leading-6 text-fg-2">
            Harbor Tycoon is steady at 4.2k concurrent. Day 1 retention fell after v1.8, the Combat
            Update is two tasks from ready, and one change is waiting for your approval.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <Panel
              title="Needs attention"
              aside={<span className="font-mono text-2xs text-fg-3">3</span>}
            >
              <ul className="divide-y divide-line">
                {ATTENTION.map((item) => (
                  <li key={item.title} className="flex gap-2.5 px-3 py-2.5">
                    <span
                      aria-hidden
                      className={cn('mt-[7px] size-1.5 shrink-0 rounded-full', TONE_DOT[item.tone])}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] text-fg">{item.title}</span>
                      <span className="block truncate text-2xs text-fg-3">{item.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel
              title="Combat Update"
              aside={<span className="text-2xs text-fg-3">Due Fri 30 Oct</span>}
            >
              <div className="space-y-3 px-3 py-3">
                <div>
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="text-fg-2">Readiness</span>
                    <span className="font-mono text-fg">14 / 18 tasks</span>
                  </div>
                  <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <span className="w-[77.8%] bg-fg-2" />
                  </div>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    ['Blocked', '2', 'text-warn'],
                    ['Testing', '3 / 5', 'text-fg'],
                    ['Notes', 'Draft', 'text-fg'],
                  ].map(([label, value, tone]) => (
                    <div key={label} className="rounded-md bg-surface px-2 py-1.5">
                      <dt className="text-2xs text-fg-3">{label}</dt>
                      <dd className={cn('mt-0.5 font-medium', tone)}>{value}</dd>
                    </div>
                  ))}
                </dl>
                <ul className="space-y-1.5 border-t border-line pt-2.5 text-xs">
                  {[
                    ['Complete UI integration', 'JR', 'Wed'],
                    ['Finish Yuta animations', 'AS', 'Wed'],
                  ].map(([task, who, due]) => (
                    <li key={task} className="flex items-center gap-2">
                      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warn" />
                      <span className="min-w-0 flex-1 truncate text-fg-2">{task}</span>
                      <span className="font-mono text-2xs text-fg-3">
                        {who} {due}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>

            <Panel
              title="Insight"
              aside={<span className="text-2xs text-fg-3">Medium confidence</span>}
            >
              <div className="px-3 pt-3 pb-2">
                <p className="text-[13px] leading-5 text-fg">
                  Day 1 retention fell from 31.2% to 27.1% after v1.8.
                </p>
                <div className="mt-2">
                  <Sparkline />
                  <div className="flex justify-between font-mono text-2xs text-fg-4">
                    <span>13 Oct</span>
                    <span>v1.8</span>
                    <span>26 Oct</span>
                  </div>
                </div>
                <p className="mt-2 text-2xs leading-4 text-fg-3">
                  Tutorial completion dropped 9 points in the same window. Correlated, not yet a
                  proven cause.
                </p>
              </div>
            </Panel>

            <Panel
              title="Proposed action"
              aside={
                <span className="inline-flex items-center gap-1.5 text-2xs text-warn">
                  <span aria-hidden className="size-1.5 rounded-full bg-warn" />
                  Awaiting approval
                </span>
              }
            >
              <div className="px-3 py-3">
                <p className="text-[13px] leading-5 text-fg">
                  Shorten tutorial step 3 and test a skip option on 20% of new players.
                </p>
                <p className="mt-1.5 text-2xs leading-4 text-fg-3">
                  Creates 3 tasks for the gameplay team. Needs owner approval; nothing changes in
                  the game.
                </p>
                <div aria-hidden className="mt-3 flex gap-2">
                  <span className="inline-flex h-7 items-center rounded-md bg-fg px-2.5 text-xs font-medium text-bg">
                    Review plan
                  </span>
                  <span className="inline-flex h-7 items-center rounded-md px-2.5 text-xs text-fg-2 hairline">
                    Dismiss
                  </span>
                </div>
              </div>
            </Panel>
          </div>

          <Panel title="Team activity" className="mt-3 hidden sm:block">
            <ul className="grid grid-cols-1 divide-y divide-line lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              {ACTIVITY.map((item) => (
                <li key={item.text} className="flex min-w-0 items-center gap-2.5 px-3 py-2.5">
                  <span
                    aria-hidden
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-2xs font-medium text-fg-2"
                  >
                    {item.who}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-fg-2">{item.text}</span>
                  <span className="shrink-0 font-mono text-2xs text-fg-4">{item.when}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </figure>
  );
}
