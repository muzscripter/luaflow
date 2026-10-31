import { ArrowRight, ArrowUpRight, Eye, Lock, Play, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { AgentWays } from '@/components/site/agent-cards';
import { LiquidLink } from '@/components/glossy/liquid-button';
import { BenchmarkSection } from '@/components/site/benchmark-section';
import { BRAND_BUTTON } from '@/components/site/cta';
import { Faq } from '@/components/site/faq';
import { LazyBrainDemo } from '@/components/site/lazy-brain-demo';
import { FeatureCategories } from '@/components/site/feature-categories';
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
import { ReleaseBoard } from '@/components/site/release-board';
import { DemoDataBadge } from '@/components/states/demo-data-badge';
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

/** Trust FAQ — answers match /security, /privacy, /docs/data-handling and /terms. */
const FAQ = [
  {
    q: 'Is shipLua safe to connect to my studio?',
    a: (
      <>
        Passwords use Argon2id; sessions are random HttpOnly tokens with only a hash stored; CSRF
        checks run on every change; workspace owners and admins need two-factor when the key service
        is available. Agents only read and draft — a person must approve anything that changes work.
        More on the{' '}
        <Link className="text-fg underline underline-offset-4" href="/security">
          security model
        </Link>
        .
      </>
    ),
  },
  {
    q: 'What Roblox data does shipLua access?',
    a: 'Official OAuth 2.0 (identity) and scoped Open Cloud API keys with read-only scopes you approve — analytics, products and similar. shipLua never asks for, sees or stores your Roblox password or .ROBLOSECURITY cookie. Tokens are envelope-encrypted and deleted when you disconnect.',
  },
  {
    q: 'Does using shipLua comply with Roblox’s terms?',
    a: (
      <>
        shipLua uses Roblox’s published OAuth and Open Cloud APIs only, never cookie-only endpoints.
        Our terms require you not to use shipLua for anything that breaks Roblox’s terms or the law.
        See{' '}
        <Link className="text-fg underline underline-offset-4" href="/terms">
          terms of service
        </Link>
        .
      </>
    ),
  },
  {
    q: 'Who can see my studio’s data?',
    a: (
      <>
        Only members of your studio, according to their role. Workspaces are isolated in application
        code and again by PostgreSQL row-level security. We do not sell your data or use it for
        advertising. Details in the{' '}
        <Link className="text-fg underline underline-offset-4" href="/privacy">
          privacy policy
        </Link>
        .
      </>
    ),
  },
  {
    q: 'Can I delete my data?',
    a: (
      <>
        Self-service deletion of accounts and studios is in development. Until then, ask through the{' '}
        <Link className="text-fg underline underline-offset-4" href="/contact">
          contact page
        </Link>{' '}
        and we will delete your account or studio, except activity log entries kept for security.
        See{' '}
        <Link className="text-fg underline underline-offset-4" href="/docs/data-handling">
          data handling
        </Link>
        .
      </>
    ),
  },
];

export const revalidate = 60;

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
      panel: <FunnelPreview />,
    },
    {
      id: 'optimize',
      label: 'Optimize',
      status: 'Available',
      title: 'Test the change before everyone gets it.',
      body: 'Split players between two tutorials, prices or menus with a default fallback, and see which one keeps more of them. Code reviews catch broken purchases and data-save bugs before they ship.',
      panel: <ExperimentPreview />,
    },
    {
      id: 'operate',
      label: 'Operate',
      status: 'Available',
      title: 'Ship updates and events on time.',
      body: 'Tasks, owners and blockers for each update, a LiveOps calendar for events, and agents that draft the busywork. Nothing moves until a person approves it.',
      panel: <ReleaseBoard />,
    },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative isolate">
        <div className="mx-auto max-w-[1200px] px-4 pt-8 sm:px-6 md:pt-10">
          <h1 className="t-hero max-w-[22ch] motion-safe:animate-fade-up">
            Your game has data. <span className="text-fg-3">shipLua knows what to do with it.</span>
          </h1>
          <p className="t-lead mt-3 max-w-[68ch] motion-safe:animate-fade-up motion-safe:[animation-delay:80ms]">
            Everything you need to build, understand, and grow your Roblox game.
          </p>
          <LaunchCountdown />
          <div className="mt-5 flex flex-wrap items-center gap-3 motion-safe:animate-fade-up motion-safe:[animation-delay:120ms]">
            <Button asChild size="lg" className={BRAND_BUTTON}>
              <Link href="/signup">
                Start free
                <ArrowRight />
              </Link>
            </Button>
            <LiquidLink href="/#what" className="h-10 rounded-lg px-4 text-[14px]">
              <Play className="size-4" aria-hidden />
              See how it works
            </LiquidLink>
          </div>
        </div>

        <div id="product" className="mx-auto mt-6 max-w-[1240px] scroll-mt-20 px-4 sm:px-6 md:mt-8">
          <div className="site-bezel site-rim site-hero-rise">
            <div className="site-bezel-inner">
              <WorkspacePreview game={heroGame} />
            </div>
          </div>
          <p className="mt-3 flex flex-wrap items-center justify-center gap-2 text-center text-xs text-fg-3">
            <DemoDataBadge />
            {heroSource
              ? `${heroGame.name} public counts are live from Roblox; analytics in the frame are illustrative.`
              : 'The studio, game and numbers in the frame are fictional.'}
          </p>
        </div>
      </section>

      <FeatureCategories />
      <LazyBrainDemo />
      <LogoCloud />

      <UseCases />

      {/* Live sentence */}
      {monitored.length > 0 ? (
        <section className="site-reveal mx-auto max-w-[1200px] px-4 pt-24 sm:px-6 md:pt-28">
          <p className="t-hero-2 max-w-[24ch]">
            Currently playing:{' '}
            <span className="underline decoration-brand decoration-2 underline-offset-8">
              {formatNumber(monitoredPlayers)}
            </span>{' '}
            players across {monitored.length} example games.{' '}
            <span className="text-fg-3">
              Public Roblox counts, not customer or connected-game totals.
            </span>
          </p>
        </section>
      ) : null}

      {/* Understand, optimize, operate */}
      <section id="what" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-28">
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
        <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 py-24 sm:px-6 md:py-28 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <div className="site-reveal">
            <h2 className="t-hero-2 max-w-[14ch]">Earn more Robux from the players you have.</h2>
            <p className="t-lead mt-4 max-w-[46ch]">
              See Robux per day and who pays, straight from Roblox, with every update on the chart.
            </p>
            <ul className="site-stagger mt-8 space-y-4 text-[15px] leading-6 text-fg-2">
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
            <p className="mt-3 flex justify-center">
              <DemoDataBadge />
            </p>
          </div>
        </div>
      </section>

      <MarketSection />

      <BenchmarkSection />

      {/* CLI */}
      <section id="cli" aria-labelledby="cli-title" className="scroll-mt-14">
        <div className="site-reveal mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-28">
          <p className="t-eyebrow text-brand">shipLua agent</p>
          <h2 id="cli-title" className="t-hero-2 mt-3 max-w-[24ch]">
            Your game agent, right in your terminal
          </h2>
          <AgentWays />
          <div
            id="cli-install"
            className="mt-12 grid scroll-mt-24 grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14"
          >
            <div>
              <h3 className="text-xl font-semibold tracking-tight">Start with the shipLua CLI</h3>
              <p className="t-lead mt-4 max-w-[46ch]">
                The CLI is available on every plan. Chat uses shipLua credits and depends on your
                plan; or bring your own Anthropic API key.
              </p>
              <p className="mt-4 text-sm leading-6 text-fg-3">
                When <code>shiplua chat</code> runs the shipLua agent, it starts a bridge: enter the
                code it prints in the shipLua plugin under Agent → Connect AI tools. If chat hands
                off to another AI tool, connect that tool through shipLua MCP instead.
              </p>
              <p className="mt-4 text-sm leading-6 text-fg-3">
                For a standalone Studio connection, run <code>shiplua bridge</code> and enter its
                code in the same plugin panel. Stop it before starting chat or MCP, which use the
                same port.
              </p>
              <Button asChild size="lg" className={`mt-8 ${BRAND_BUTTON}`}>
                <Link href="/download">
                  Get the Studio plugin <ArrowRight aria-hidden />
                </Link>
              </Button>
              <details className="site-glass mt-6 p-4 text-sm">
                <summary className="cursor-pointer font-medium">Bring your own key</summary>
                <p className="mt-3 leading-6 text-fg-3">
                  Set your Anthropic key locally, then switch chat to your own key. Requests go
                  directly to Anthropic; this mode uses no shipLua credits.
                </p>
                <pre className="mt-3 overflow-x-auto font-mono text-xs leading-6 text-fg-2">
                  <code>
                    {
                      'export ANTHROPIC_API_KEY="your-anthropic-key"\nshiplua ai use own\nshiplua chat'
                    }
                  </code>
                </pre>
                <p className="mt-2 text-xs text-fg-3">
                  macOS / Linux syntax. In PowerShell, use
                  $env:ANTHROPIC_API_KEY="your-anthropic-key".
                </p>
              </details>
            </div>
            <div className="site-bezel min-w-0">
              <div className="site-bezel-inner overflow-hidden">
                <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3">
                  <span aria-hidden className="size-2 rounded-full bg-brand" />
                  <p className="text-xs text-fg-3">Install the CLI · Node.js 20+</p>
                </div>
                <div className="p-5 sm:p-6">
                  <p className="text-sm font-medium text-fg">macOS / Linux</p>
                  <pre className="mt-3 overflow-x-auto font-mono text-[13px] leading-7 text-fg-2">
                    <code>
                      {
                        '# Install\ncurl -fsSL https://shiplua.com/cli/install.sh | sh\nexport PATH="$HOME/.shiplua/bin:$PATH"\n\n# Sign in at shiplua.com, then create a personal token\n# Settings → Studio → AI tools\nexport SHIPLUA_TOKEN="your-personal-token"\n\n# Start chat, then enter its code in the Studio plugin\nshiplua chat'
                      }
                    </code>
                  </pre>
                  <details className="mt-5 border-t border-white/10 pt-4">
                    <summary className="cursor-pointer text-sm font-medium text-fg">
                      Windows (PowerShell)
                    </summary>
                    <pre className="mt-3 overflow-x-auto font-mono text-xs leading-7 text-fg-2">
                      <code>
                        {
                          'irm https://shiplua.com/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1\n\n# Open a new PowerShell window after install\n# Sign in at shiplua.com and create a personal token\n# Settings → Studio → AI tools\n$env:SHIPLUA_TOKEN="your-personal-token"\nshiplua chat'
                        }
                      </code>
                    </pre>
                  </details>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Principles */}
      <section id="permissions" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-28">
          <div className="site-reveal mb-10 flex flex-wrap items-end justify-between gap-4">
            <h2 className="t-hero-2 max-w-[16ch]">People decide. Agents propose.</h2>
            <Link
              href="/security"
              className="inline-flex items-center gap-1 text-sm text-fg-2 transition-colors hover:text-fg"
            >
              Security model <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <ul className="site-stagger grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
            {PRINCIPLES.map((item) => (
              <li key={item.title} className="site-glass site-spotlight flex h-full flex-col p-6">
                <item.icon className="size-5 text-fg-2" aria-hidden />
                <h3 className="mt-4 text-[15px] font-medium text-fg">{item.title}</h3>
                <p className="mt-1.5 text-[15px] leading-6 text-fg-3">{item.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-14">
        <div className="site-reveal mx-auto grid max-w-[1200px] grid-cols-1 items-start gap-10 px-4 py-24 sm:px-6 md:py-28 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <h2 className="t-hero-2 max-w-[11ch] lg:sticky lg:top-24">Questions before you join</h2>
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
          <h2 className="t-hero-2 mx-auto max-w-[16ch]">
            Make your next update the one that sticks.{' '}
            <span className="text-fg-3">Free during early access.</span>
          </h2>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className={BRAND_BUTTON}>
              <Link href="/signup">
                Create a workspace <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link href="/contact">Talk to us</Link>
            </Button>
          </div>
          <p className="mt-6 text-xs text-fg-3">No card, no Roblox password.</p>
        </div>
      </section>
    </>
  );
}
