import {
  Activity,
  Bot,
  CalendarRange,
  Compass,
  Filter,
  FlaskConical,
  Gauge,
  HeartPulse,
  House,
  ListTodo,
  Plug,
  type LucideIcon,
  Puzzle,
  Rocket,
  ScanSearch,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BRAND_BUTTON } from '@/components/site/cta';
import { PageHeader } from '@/components/site/prose';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Features',
  description:
    'Roblox analytics, A/B tests, remote configs, live ops and AI agents that ask before they act.',
};

/*
 * Everything shipLua does today, in two parts: what sets it apart, then the basics. Keep it to
 * what is live; anything that needs the shipLua SDK says so.
 */

interface Feature {
  icon: LucideIcon;
  title: string;
  body: string;
  /** Shown under the body: what the feature needs. */
  needs?: string;
}

const STANDOUT: (Feature & { code?: string })[] = [
  {
    icon: FlaskConical,
    title: 'A/B tests inside your game',
    body: 'Try two tutorials, progression curves, prices or menus on different players at the same time. Each player keeps one variant, and anyone shipLua can’t reach gets your default. Results show each variant’s players, the metric with its 95% range, lift against control and a p-value, plus guardrails that flag a variant that hurts payers or errors.',
    code: 'ShipLua:GetVariant(player, "Tutorial", "Control")',
    needs: 'Needs the shipLua SDK. Rolling a winner out needs an owner’s approval.',
  },
  {
    icon: SlidersHorizontal,
    title: 'Remote configs',
    body: 'Change values like starting coins, drop rates or event timers without publishing the place. Target a segment, and keep a safe default in code for when the network is down.',
    code: 'ShipLua:GetConfig(player, "StartingCoins", 100)',
    needs: 'Needs the shipLua SDK. Publishing a change needs a person.',
  },
  {
    icon: Rocket,
    title: 'Every update on the chart',
    body: 'Updates are marked on every graph, and update impact compares the days before and after each one. You see whether Update 41 moved retention instead of guessing.',
  },
  {
    icon: Bot,
    title: 'AI agents that ask first',
    body: 'Ask the built-in agent, or Claude Code, Codex and Cursor through the shipLua MCP server, to read your numbers and draft the event, tasks or plan. Drafts wait in Approvals; nothing is created or changed until you say yes.',
  },
];

const BASICS: { group: string; items: Feature[] }[] = [
  {
    group: 'Analytics from Roblox',
    items: [
      {
        icon: House,
        title: 'Game home',
        body: 'Daily active users, peak players, day 1 and day 7 retention, session length, crash rate, revenue and hours played, over 7 to 90 days, with the prior period to compare.',
      },
      {
        icon: Users,
        title: 'Engagement and monetization',
        body: 'Retention, playtime, payer conversion and revenue over time, read from the Roblox Analytics API.',
      },
      {
        icon: HeartPulse,
        title: 'Health',
        body: 'Client crash rate by place version, server memory by server age, out-of-memory exits and server frame rate.',
      },
      {
        icon: Gauge,
        title: 'Compared with similar experiences',
        body: 'How your numbers sit against games like yours, from Roblox’s benchmarks (an experimental Roblox API).',
      },
    ],
  },
  {
    group: 'Analytics from your game',
    items: [
      {
        icon: Activity,
        title: 'Realtime',
        body: 'Players and events as they arrive, so you see a launch land in minutes.',
        needs: 'shipLua SDK',
      },
      {
        icon: Filter,
        title: 'Funnels',
        body: 'Where new players drop between joining and their first purchase, step by step.',
        needs: 'shipLua SDK',
      },
      {
        icon: Puzzle,
        title: 'Segments and custom events',
        body: 'Track anything with TrackDesign, TrackPurchase and TrackFunnelStep, then slice it by segment.',
        needs: 'shipLua SDK',
      },
      {
        icon: Compass,
        title: 'Explore',
        body: 'Ask your own questions of the raw events when the built-in pages don’t cover it.',
        needs: 'shipLua SDK',
      },
    ],
  },
  {
    group: 'Running the game',
    items: [
      {
        icon: ListTodo,
        title: 'Tasks and updates',
        body: 'A board for each update with owners, blockers and the critical path, in the order your team ships.',
      },
      {
        icon: CalendarRange,
        title: 'LiveOps calendar',
        body: 'Plan events against your update dates, so the Halloween event and Update 42 land together.',
      },
      {
        icon: ScanSearch,
        title: 'Code reviews',
        body: 'Press Check this place in the Studio plugin, or upload a Rojo project, and shipLua checks for broken data saves, session locking, leaked webhooks and remote spam before you ship.',
      },
      {
        icon: Plug,
        title: 'Studio plugin',
        body: 'Sign in from Roblox Studio with a one-time code and add the game you have open in one click.',
      },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        wide
        eyebrow="Features"
        title="Know what works. Ship more of it."
        lead="Roblox analytics, experiments and live ops in one workspace, with AI agents that do the busywork and wait for your OK."
      />

      <section aria-labelledby="standout" className="mt-16">
        <h2 id="standout" className="t-h2 site-reveal">
          What makes it different
        </h2>
        <p className="site-reveal t-lead mt-3 max-w-2xl text-fg-3">
          Playtime can stay flat for reasons that have nothing to do with your change: school
          starts, a rival game updates, a video goes viral. A test splits players at the same
          moment, so both groups live through the same outside world and the gap between them is the
          change itself.
        </p>
        <ul className="mt-10 grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
          {STANDOUT.map(({ icon: Icon, title, body, code, needs }) => (
            <li key={title} className="flex h-full flex-col rounded-xl bg-surface p-6 hairline">
              <span className="flex size-9 items-center justify-center rounded-lg bg-brand/15 text-accent">
                <Icon className="size-4" aria-hidden />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.02em] text-fg">{title}</h3>
              <p className="mt-2 flex-1 text-[15px] leading-6 text-fg-2">{body}</p>
              {code ? (
                <code className="mt-4 w-fit max-w-full overflow-x-auto rounded-md bg-bg px-2.5 py-1.5 font-mono text-2xs text-fg-2 hairline">
                  {code}
                </code>
              ) : null}
              {needs ? <p className="mt-auto pt-4 text-xs text-fg-4">{needs}</p> : null}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="basics" className="mt-24">
        <h2 id="basics" className="t-h2">
          The basics, done properly
        </h2>
        <div className="mt-10 space-y-12">
          {BASICS.map((group) => (
            <div key={group.group}>
              <h3 className="text-sm font-medium text-fg-2">{group.group}</h3>
              {/* Divided grid: one shared outline, no staggered reveal partial borders. */}
              <ul className="mt-4 grid grid-cols-1 overflow-hidden rounded-xl shadow-[inset_0_0_0_1px_var(--color-line)] sm:grid-cols-2 lg:grid-cols-4">
                {group.items.map(({ icon: Icon, title, body, needs }) => (
                  <li
                    key={title}
                    className="flex h-full flex-col border-line bg-surface p-5 shadow-[inset_0_0_0_1px_var(--color-line)]"
                  >
                    <Icon className="size-4 text-fg-3" aria-hidden />
                    <p className="mt-3 text-sm font-medium text-fg">{title}</p>
                    <p className="mt-1.5 flex-1 text-[13px] leading-5 text-fg-3">{body}</p>
                    {needs ? (
                      <p className="mt-auto pt-3 font-mono text-2xs text-fg-4">{needs}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="site-reveal mt-24 rounded-xl bg-surface p-8 text-center hairline">
        <h2 className="t-h2">Add the SDK in a few minutes</h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-fg-2">
          One server-side module, from the model file or Rojo, with Wally once it is published. Your
          key lives in Roblox Secrets, never in a script.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className={BRAND_BUTTON}>
            <Link href="/signup">Get started</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/docs">Read the docs</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
