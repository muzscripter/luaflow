import {
  CalendarClock,
  FlaskConical,
  LineChart,
  MessageSquareText,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import Link from 'next/link';

/*
 * Homepage and docs: what shipLua does, in small words. Each card is a real job a Roblox studio
 * has, the plain question behind it, and what shipLua does about it.
 */

export const USE_CASES = [
  {
    icon: FlaskConical,
    title: 'Test what keeps players',
    ask: 'Does faster leveling keep players longer?',
    body: 'Split players into groups. One group levels up faster, one stays the same. shipLua shows which group comes back more. The AI can set the test up for you, or you set it up by hand.',
  },
  {
    icon: LineChart,
    title: 'See why players leave',
    ask: 'Where do new players quit?',
    body: 'See each step of your tutorial and where players drop off. Fix the worst step first.',
  },
  {
    icon: TrendingUp,
    title: 'Grow your numbers',
    ask: 'How do I get more players to come back?',
    body: 'The AI reads your players, retention and Robux, then tells you what to change next and why. It only suggests ideas that fit your game.',
  },
  {
    icon: CalendarClock,
    title: 'LiveOps without a hire',
    ask: 'What should my next update be?',
    body: 'Plan events and updates in one place. The AI drafts the plan and the tasks; you say yes before anything happens.',
    more: { href: '/docs/update-planner', label: 'See the Coordinator' },
  },
  {
    icon: ShieldCheck,
    title: 'Catch problems early',
    ask: 'Did my last update break something?',
    body: 'Crash rate and errors after every update, and script checks for lost data or broken purchases before you ship.',
  },
  {
    icon: MessageSquareText,
    title: 'Hear your players',
    ask: 'What are players asking for?',
    body: 'Players send feedback from inside your game. shipLua groups it into themes so you see the top asks.',
  },
] as const;

export function UseCaseGrid() {
  return (
    <ul className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {USE_CASES.map((item) => (
        <li key={item.title} className="flex h-full flex-col rounded-xl bg-surface p-5 hairline">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-brand/15">
              <item.icon className="size-4 text-accent" aria-hidden />
            </span>
            <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-fg">{item.title}</h3>
          </div>
          <p className="mt-4 text-sm font-medium text-fg">&ldquo;{item.ask}&rdquo;</p>
          <p className="mt-2 flex-1 text-[15px] leading-6 text-fg-2">{item.body}</p>
          {'more' in item ? (
            <p className="mt-auto pt-4">
              <Link
                href={item.more.href}
                className="text-sm font-medium text-accent hover:underline"
              >
                {item.more.label}
              </Link>
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function UseCases() {
  return (
    <section id="use-cases" className="scroll-mt-14">
      <div className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-28">
        <div className="site-reveal mx-auto mb-10 max-w-3xl text-center">
          <h2 className="t-hero-2">What shipLua does</h2>
          <p className="t-lead mx-auto mt-3 max-w-[52ch]">
            It reads your game&rsquo;s numbers, tells you what to fix, and helps you test and ship
            the fix. Like having a LiveOps team, without hiring one.
          </p>
          <p className="mx-auto mt-3 max-w-[52ch] text-[15px] text-fg-3">
            Easy to use, even if you have never done analytics or LiveOps. Start with a free
            account: 200 AI credits a month, and you don&rsquo;t need to connect a game first.
          </p>
        </div>
        <div className="site-reveal">
          <UseCaseGrid />
        </div>
        <p className="site-reveal mt-6 text-center text-sm text-fg-3">
          New here?{' '}
          <Link href="/docs/what-shiplua-does" className="text-fg-2 underline underline-offset-4">
            Read what shipLua does in plain words
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
