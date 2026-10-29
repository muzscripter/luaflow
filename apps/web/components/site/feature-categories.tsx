import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  Brain,
  CalendarRange,
  Compass,
  Code2,
  Coins,
  Megaphone,
} from 'lucide-react';

const CATEGORIES = [
  {
    name: 'Intelligence',
    icon: Brain,
    title: 'Know where to look next.',
    body: 'Ask your studio a question, investigate with Brain, and review their proposals. Explore the Brain concept below.',
    href: '/#brain',
    link: 'Explore Brain',
  },
  {
    name: 'Analytics',
    icon: BarChart3,
    title: 'Understand the change.',
    body: 'Players, retention, revenue and stability from Roblox. Add the shipLua SDK for realtime events, funnels, segments and experiments.',
    href: '/features',
    link: 'Explore analytics',
  },
  {
    name: 'Growth',
    icon: Megaphone,
    title: 'Plan before you promote.',
    body: 'Check advertising readiness and track ad and creator campaign plans. Spend and results are entered by your team; campaign controls stay in your ad tools.',
    href: '/docs',
    link: 'Explore the docs',
  },
  {
    name: 'LiveOps',
    icon: CalendarRange,
    title: 'Give every update a plan.',
    body: 'Events, seasons, releases, tasks, owners and readiness. Coordinate the work, then compare the readings after you ship.',
    href: '/#what',
    link: 'See the tools',
  },
  {
    name: 'Marketplace',
    icon: Compass,
    title: 'See what’s moving on Roblox.',
    body: 'Market discovery, charts, game comparisons, studio profiles and tracked games. Public stats and observed growth stay distinct from estimates.',
    href: '/#market',
    link: 'Explore Market',
  },
  {
    name: 'Monetization',
    icon: Coins,
    title: 'Protect the purchase flow.',
    body: 'Track Robux, payer conversion and products. Compare updates and review purchase handling. Experiments and remote configs need the shipLua SDK.',
    href: '/#revenue',
    link: 'Explore monetization',
  },
  {
    name: 'Developer Tools',
    icon: Code2,
    title: 'Build with fewer blind spots.',
    body: 'Code reviews, place and Rojo analysis, the Studio plugin, Luau SDK, MCP tools and scheduled Brain runs.',
    href: '/docs/first-audit',
    link: 'Explore code reviews',
  },
];

export function FeatureCategories() {
  return (
    <section
      id="tools"
      aria-labelledby="tools-title"
      className="mx-auto max-w-[1200px] scroll-mt-20 px-4 py-24 sm:px-6 md:py-28"
    >
      <p className="t-eyebrow">One connected studio</p>
      <h2 id="tools-title" className="t-hero-2 mt-3 max-w-[24ch]">
        Every tool has a job. Together, they move your game forward.
      </h2>
      <div className="mt-10 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CATEGORIES.map((item) => (
          <article key={item.name} className="site-glass flex h-full flex-col p-6">
            <div className="flex items-center gap-2 text-sm text-fg-3">
              <item.icon className="size-4" aria-hidden />
              {item.name}
            </div>
            <h3 className="mt-5 text-lg font-medium">{item.title}</h3>
            <p className="mt-2 mb-6 flex-1 text-[15px] leading-7 text-fg-3">{item.body}</p>
            <Link
              href={item.href}
              className="mt-auto inline-flex items-center gap-2 text-sm text-fg-2 hover:text-fg"
            >
              {item.link}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </article>
        ))}
      </div>
      <div className="mt-6 rounded-lg border border-line p-5 text-sm leading-7 text-fg-3">
        <p className="font-medium text-fg">
          Read the signal → investigate the cause → plan the work → ship → compare again.
        </p>
        <p className="mt-2">
          Analytics surfaces a change. Brain helps frame the investigation. Code reviews check the
          code. Tasks, releases and LiveOps organize the response. Campaign plans keep promotion in
          context.
        </p>
      </div>
    </section>
  );
}
