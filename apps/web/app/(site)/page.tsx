import { ArrowRight, ArrowUpRight, Eye, Lock, Play, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { LiquidLink } from '@/components/glossy/liquid-button';
import { AgentCards } from '@/components/site/agent-cards';
import { BRAND_BUTTON } from '@/components/site/cta';
import { Faq } from '@/components/site/faq';
import { GlassFold } from '@/components/site/fx/glass-fold';
import { LogoCloud } from '@/components/site/logo-cloud';
import { LaunchCountdown } from '@/components/site/launch-countdown';
import { MarketSection } from '@/components/site/market-section';
import { UseCases } from '@/components/site/use-cases';
import { RevenuePreview } from '@/components/site/preview/revenue-preview';
import { ExperimentPreview } from '@/components/site/preview/experiment-preview';
import { FunnelPreview } from '@/components/site/preview/funnel-preview';
import { FALLBACK_GAME, type PreviewGame } from '@/components/site/preview/game';
import { WorkspacePreview } from '@/components/site/preview/workspace-preview';
import { ProductTour, type TourTab } from '@/components/site/product-tour';
import SpecularButton from '@/components/site/reactbits/SpecularButton';
import { ReleaseBoard } from '@/components/site/release-board';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import { getExampleGames } from '@/lib/example-games';
import { getShowcase } from '@/lib/showcase';

/** The public game the hero workspace is drawn around (Adopt Me!), when Roblox answers. */
const HERO_UNIVERSE = '383310974';

const PRINCIPLES = [
  {
    icon: Eye,
    title: 'Read-only Roblox access',
    body: 'Official OAuth 2.0 and scoped API keys. Never a password or cookie.',
  },
  {
    icon: UserCheck,
    title: 'People approve every change',
    body: 'Agents read and propose. Owners and admins decide; roles cover the rest of the team.',
  },
  {
    icon: Lock,
    title: 'Isolated workspaces',
    body: 'Enforced in code and by row-level security in the database, with every action logged.',
  },
];

const FAQ = [
  {
    q: 'Where do the numbers come from?',
    a: "Roblox's Analytics API gives daily players, retention, session length, crash rate and revenue once you connect with read-only access. Funnels, A/B tests and custom events come from the shipLua SDK, a small server-side Luau module you add to your game; it is in development.",
  },
  {
    q: 'Can the AI change my game?',
    a: 'No. Agents read, investigate and draft: tasks, events, experiment rollouts. Anything that changes work or data waits for an owner or admin, and shipLua cannot edit a live place, product or price.',
  },
  {
    q: 'Does it work with Rojo and Wally?',
    a: (
      <>
        Yes. Code reviews run from the Studio plugin on the place you have open, or from an uploaded
        Rojo project, and your coding agent can reach shipLua through its MCP server.{' '}
        <Link className="text-fg underline underline-offset-4" href="/docs/exporting-your-place">
          Exporting guide
        </Link>
      </>
    ),
  },
  {
    q: 'Do you need my Roblox password or cookie?',
    a: 'Never. shipLua uses Roblox OAuth 2.0 and scoped API keys only. Treat any tool that asks for your .ROBLOSECURITY cookie as compromised.',
  },
];

export default async function HomePage() {
  const [showcase, examples] = await Promise.all([getShowcase(), getExampleGames()]);
  // Every game the site shows, with Roblox's live public player count; demo data never counts.
  const listed = showcase && !showcase.isDemo ? showcase.games : [];
  const monitored = [
    ...listed.flatMap((game) => (game.playing !== null ? [game.playing] : [])),
    ...examples.map((game) => game.playing),
  ];
  const monitoredPlayers = monitored.reduce((total, playing) => total + playing, 0);
  const heroSource = examples.find((game) => game.universeId === HERO_UNIVERSE);
  const heroGame: PreviewGame = heroSource
    ? {
        name: heroSource.name,
        iconUrl: heroSource.iconUrl,
        playing: heroSource.playing,
        visits: heroSource.visits,
        favorites: heroSource.favorites,
        likeRatio: heroSource.likeRatio,
      }
    : FALLBACK_GAME;

  const tabs: TourTab[] = [
    {
      id: 'understand',
      label: 'Understand',
      status: 'Available',
      title: 'See what players do, and what changed it.',
      body: "Daily players, retention, session length, crash rate and revenue from Roblox's Analytics API, with every update marked on the chart. Funnels and custom events come from the shipLua SDK.",
      note: 'Funnels need the shipLua SDK in your game. Example with illustrative numbers.',
      panel: <FunnelPreview />,
    },
    {
      id: 'optimize',
      label: 'Optimize',
      status: 'Available',
      title: 'Test the change before everyone gets it.',
      body: 'Split players between two tutorials, prices or menus with a default fallback, and see which one keeps more of them. Code reviews catch broken purchases and data-save bugs before they ship.',
      note: 'Example experiment with illustrative numbers.',
      panel: <ExperimentPreview />,
    },
    {
      id: 'operate',
      label: 'Operate',
      status: 'Available',
      title: 'Ship updates and events on time.',
      body: 'Tasks, owners and blockers for each update, a LiveOps calendar for events, and agents that draft the busywork. Nothing moves until a person approves it.',
      note: 'Example board. The studio and tasks are fictional.',
      panel: <ReleaseBoard />,
    },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative isolate">
        <div
          aria-hidden
          className="absolute inset-x-0 top-[-56px] -z-10 h-[820px] opacity-50 [mask-image:linear-gradient(to_bottom,#000_30%,transparent_95%)]"
        >
          <GlassFold color1="#1d3fd6" color2="#05060f" color3="#8fb4ff" speed={0.35} noise={0.14} />
          <div className="absolute inset-0 bg-[radial-gradient(55%_55%_at_30%_42%,rgb(9_9_11/0.78),rgb(9_9_11/0.25)_70%,transparent)]" />
        </div>
        <div className="mx-auto max-w-[1200px] px-4 pt-20 sm:px-6 md:pt-28">
          <p className="mb-5 text-sm font-medium tracking-[-0.01em] text-accent motion-safe:animate-fade-up">
            shipLua
          </p>
          <h1 className="t-hero max-w-[22ch] motion-safe:animate-fade-up">
            Powerful for studios. Easy for everyone who ships.{' '}
            <span className="text-fg-3">
              See what players do, spot what&rsquo;s rising on Roblox, and let AI draft the busywork
              &mdash; without living in spreadsheets.
            </span>
          </h1>
          <LaunchCountdown />
          <div className="mt-9 flex flex-wrap items-center gap-3 motion-safe:animate-fade-up motion-safe:[animation-delay:120ms]">
            <Button asChild size="lg" className={BRAND_BUTTON}>
              <Link href="/signup">
                Start free
                <ArrowRight />
              </Link>
            </Button>
            <LiquidLink href="/signup" className="h-10 rounded-lg px-4 text-[14px]">
              Browse Market free
            </LiquidLink>
            <LiquidLink href="/#what" className="h-10 rounded-lg px-4 text-[14px]">
              <Play className="size-4" aria-hidden />
              See how it works
            </LiquidLink>
          </div>
          <p className="mt-5 text-xs text-fg-3 motion-safe:animate-fade-up motion-safe:[animation-delay:180ms]">
            Free during early access. No card. Market discovery is free with any account.
          </p>
        </div>

        <div
          id="product"
          className="mx-auto mt-16 max-w-[1240px] scroll-mt-20 px-4 sm:px-6 md:mt-20"
        >
          <div className="site-bezel site-rim site-hero-rise">
            <div className="site-bezel-inner">
              <WorkspacePreview game={heroGame} />
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-fg-3">
            {heroSource
              ? `An example workspace. ${heroGame.name} is a public Roblox game shown for illustration, not a shipLua customer. Its name, icon, player count, likes, favorites and visits are live from Roblox; the analytics are illustrative.`
              : 'An example workspace. The studio, game and numbers are fictional.'}
          </p>
        </div>
      </section>

      <LogoCloud />

      <UseCases />

      {/* Live sentence */}
      {monitored.length > 0 ? (
        <section className="site-reveal mx-auto max-w-[1200px] px-4 pt-20 sm:px-6 md:pt-24">
          <p className="t-hero-2 max-w-[24ch]">
            Monitoring{' '}
            <span className="underline decoration-brand decoration-2 underline-offset-8">
              {formatNumber(monitoredPlayers)}
            </span>{' '}
            players across {monitored.length} games right now.{' '}
            <span className="text-fg-3">Live public numbers from Roblox.</span>
          </p>
        </section>
      ) : null}

      {/* Understand, optimize, operate */}
      <section id="what" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
          <div className="site-reveal mx-auto mb-10 max-w-3xl text-center">
            <h2 className="t-hero-2">One loop for every update</h2>
            <p className="t-lead mx-auto mt-3 max-w-[52ch]">
              Read what players did, try a better version, ship it on time. Then read again.
            </p>
          </div>
          <div className="site-reveal">
            <ProductTour tabs={tabs} />
          </div>
        </div>
      </section>

      {/* Robux */}
      <section id="revenue" className="scroll-mt-14">
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <div className="site-reveal">
            <h2 className="t-hero-2 max-w-[14ch]">Earn more Robux from the players you have.</h2>
            <p className="t-lead mt-4 max-w-[46ch]">
              See Robux per day and who pays, straight from Roblox, with every update on the chart.
            </p>
            <ul className="site-stagger mt-8 space-y-4 text-sm leading-6 text-fg-2">
              <li>
                <span className="font-medium text-fg">Know what moved revenue.</span> Each update is
                marked, so a jump after the trading board or a dip after a price change is plain to
                see.
              </li>
              <li>
                <span className="font-medium text-fg">Test prices before everyone sees them.</span>{' '}
                Split players between two bundles or game pass prices and keep the one that earns
                more without hurting retention.
              </li>
              <li>
                <span className="font-medium text-fg">Catch broken purchases.</span> Code reviews
                flag purchase handlers that can lose a player&rsquo;s Robux before you ship.
              </li>
            </ul>
          </div>
          <div className="site-reveal">
            <RevenuePreview />
            <p className="mt-3 text-center text-xs text-fg-3">
              Example Monetization page with illustrative numbers.
            </p>
          </div>
        </div>
      </section>

      <MarketSection />

      <AgentCards />

      {/* Principles */}
      <section id="permissions" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
          <div className="site-reveal mb-10 flex flex-wrap items-end justify-between gap-4">
            <h2 className="t-hero-2 max-w-[16ch]">People decide. Agents propose.</h2>
            <Link
              href="/security"
              className="inline-flex items-center gap-1 text-sm text-fg-2 transition-colors hover:text-fg"
            >
              Security model <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <ul className="site-stagger grid grid-cols-1 gap-4 md:grid-cols-3">
            {PRINCIPLES.map((item) => (
              <li key={item.title} className="site-glass site-spotlight p-6">
                <item.icon className="size-5 text-fg-2" aria-hidden />
                <h3 className="mt-4 text-[15px] font-medium text-fg">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-fg-3">{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-14">
        <div className="site-reveal mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <h2 className="t-hero-2 max-w-[11ch]">Questions before you join</h2>
          <Faq items={FAQ} />
        </div>
      </section>

      {/* CTA */}
      <section className="site-reveal px-4 pt-4 pb-24 sm:px-6 md:pb-32">
        <div className="site-glass relative isolate mx-auto max-w-[1100px] overflow-hidden px-6 py-20 text-center sm:px-12 md:py-24">
          <div aria-hidden className="absolute inset-0 -z-10">
            <div className="site-aurora" />
            <div className="site-grain" />
          </div>
          <h2 className="t-hero-2 mx-auto max-w-[18ch]">
            Make your next update the one that sticks.{' '}
            <span className="text-fg-3">Start free during early access.</span>
          </h2>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className={BRAND_BUTTON}>
              <Link href="/signup">
                Create a workspace <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/signup">Browse Market free</Link>
            </Button>
            <SpecularButton
              href="/contact"
              size="sm"
              radius={8}
              baseColor="#3a3d4a"
              lineColor="#b9caff"
              proximity={40}
              idleIntensity={0.2}
            >
              Talk to us
            </SpecularButton>
          </div>
          <p className="mt-6 text-xs text-fg-3">
            No card, no Roblox password. Market is free to explore.
          </p>
        </div>
      </section>
    </>
  );
}
