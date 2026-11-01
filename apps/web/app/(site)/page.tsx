import { ArrowRight, ArrowUpRight, Eye, Lock, Play, UserCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { LiquidLink } from '@/components/glossy/liquid-button';
import { BRAND_BUTTON } from '@/components/site/cta';
import { Faq } from '@/components/site/faq';
import { LaunchCountdown } from '@/components/site/launch-countdown';
import { RevenuePreview } from '@/components/site/preview/revenue-preview';
import { FunnelPreview } from '@/components/site/preview/funnel-preview';
import { FALLBACK_GAME, type PreviewGame } from '@/components/site/preview/game';
import { WorkspacePreview } from '@/components/site/preview/workspace-preview';
import { DemoCaption } from '@/components/site/demo-caption';
import { PluginDemo } from '@/components/site/plugin-demo';
import { AgentsDemo } from '@/components/site/agents-demo';
import { CliTerminal } from '@/components/site/cli-terminal';
import { MarketShowcase } from '@/components/site/market-showcase';
import { LogoCloud } from '@/components/site/logo-cloud';
import { Button } from '@/components/ui/button';
import { getExampleGames } from '@/lib/example-games';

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
        Yes. shipLua reads your game through Roblox’s official sign-in and the API keys you approve,
        and never asks for your Roblox password or cookie. Agents can look and draft, but nothing
        changes in your game or studio until someone on your team approves it, unless you turn on
        auto-apply in the Studio plugin. Code that touches purchases always waits for a person. More
        on the{' '}
        <Link className="text-fg underline underline-offset-4" href="/security">
          security model
        </Link>
        .
      </>
    ),
  },
  {
    q: 'Do I have to install the Studio plugin?',
    a: (
      <>
        No. Ask from your terminal with{' '}
        <Link className="text-fg underline underline-offset-4" href="/install">
          shiplua chat
        </Link>
        , or connect the AI tool you already use (Claude Code, Codex, Cursor) to{' '}
        <Link className="text-fg underline underline-offset-4" href="/docs/ai-tools">
          shipLua MCP
        </Link>
        . The plugin is there when you want the agent inside Studio.
      </>
    ),
  },
  {
    q: 'What Roblox data does shipLua access?',
    a: 'Roblox OAuth for sign-in and read-only Open Cloud API keys you approve. shipLua never sees your Roblox password or cookie. Tokens are encrypted and deleted when you disconnect.',
  },
  {
    q: 'Does using shipLua comply with Roblox’s terms?',
    a: (
      <>
        shipLua uses only Roblox’s published OAuth and Open Cloud APIs, and our terms forbid
        anything that breaks Roblox’s rules. See{' '}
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
        Only members of your studio, by role. Workspaces are isolated in code and in the database.
        We never sell your data. Details in the{' '}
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
        Yes. Delete your account yourself in Settings. To have a whole studio erased, ask through
        the{' '}
        <Link className="text-fg underline underline-offset-4" href="/contact">
          contact page
        </Link>{' '}
        and we will do it within 30 days, except security log entries. See{' '}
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
  const examples = await getExampleGames();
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

  return (
    <>
      {/* Hero */}
      <section className="relative isolate">
        <div className="mx-auto max-w-[1200px] px-4 pt-8 sm:px-6 md:pt-10">
          <h1 className="t-hero max-w-[22ch] motion-safe:animate-fade-up">
            Your game has data. <span className="text-fg-3">shipLua knows what to do with it.</span>
          </h1>
          <p className="t-lead mt-3 max-w-[68ch] motion-safe:animate-fade-up motion-safe:[animation-delay:80ms]">
            Analytics, live ops and an AI agent for Roblox games. It reads your numbers, tells you
            what to fix, and helps you test and ship the fix.
          </p>
          <LaunchCountdown />
          <div className="mt-5 flex flex-wrap items-center gap-3 motion-safe:animate-fade-up motion-safe:[animation-delay:120ms]">
            <Button asChild size="lg" className={BRAND_BUTTON}>
              <Link href="/signup">
                Start free
                <ArrowRight />
              </Link>
            </Button>
            <LiquidLink href="/#understand" className="h-11 rounded-lg px-4 text-[14px]">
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
          <DemoCaption>
            {heroSource
              ? `${heroGame.name} public counts are live from Roblox; analytics in the frame are illustrative.`
              : 'The studio, game and numbers in the frame are fictional.'}
          </DemoCaption>
        </div>
      </section>

      {/* Understand */}
      <OutcomeRow
        id="understand"
        eyebrow="Understand"
        title="See where players quit, and why."
        lead="Daily players, retention, crash rate and revenue from Roblox, with every update marked on the chart. Funnels and custom events come from the shipLua SDK."
        points={[
          ['Funnels.', 'Each step of your first session, and where players drop.'],
          ['Release impact.', 'What changed after each update, side by side.'],
          ['A/B tests.', 'Split players between two versions and keep the one that holds them.'],
        ]}
        media={
          <>
            <FunnelPreview />
            <DemoCaption />
          </>
        }
      />

      {/* Earn */}
      <OutcomeRow
        id="revenue"
        eyebrow="Earn"
        title="Earn more Robux from the players you have."
        lead="See Robux per day and who pays, straight from Roblox, with every update on the chart."
        points={[
          [
            'Test prices before everyone sees them.',
            'Keep the bundle that earns more without hurting retention.',
          ],
          [
            'Catch broken purchases.',
            'Code reviews flag purchase handlers that can lose a player’s Robux.',
          ],
        ]}
        media={
          <>
            <RevenuePreview />
            <DemoCaption />
          </>
        }
        reverse
      />

      {/* Agents */}
      <section id="agents" aria-labelledby="agents-title" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
          <div className="site-reveal grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end lg:gap-14">
            <div>
              <p className="t-eyebrow text-brand">Agents</p>
              <h2 id="agents-title" className="t-hero-2 mt-3 max-w-[16ch]">
                Give a goal. Agents find the fix and test it.
              </h2>
            </div>
            <p className="t-lead max-w-[56ch]">
              Brain splits your goal and hands each step to the right agent. They read your numbers,
              pick a test that fits your game, work out how long it needs, and draft it. You
              approve, it runs, and the result comes back with a verdict. Try it: accept the draft
              below.
            </p>
          </div>
          <div className="site-reveal mt-10">
            <AgentsDemo />
            <DemoCaption>Example run. The game and numbers are examples.</DemoCaption>
          </div>
        </div>
      </section>

      <MarketShowcase />

      {/* Ship */}
      <section id="cli" aria-labelledby="cli-title" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
            <div className="site-reveal">
              <p className="t-eyebrow text-brand">Ship</p>
              <h2 id="cli-title" className="t-hero-2 mt-3 max-w-[16ch]">
                Ask your game right inside Studio.
              </h2>
              <p className="t-lead mt-4 max-w-[46ch]">
                The shipLua panel checks the open place, proposes fixes as one undo step, sets up
                funnels and A/B tests, and shows what your agents are doing. Nothing changes until
                you approve. Try it: pick a suggestion or type / in the panel.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className={BRAND_BUTTON}>
                  <Link href="/download">
                    Get the Studio plugin <ArrowRight aria-hidden />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="ghost" className="min-h-11">
                  <Link href="/install">Install the CLI</Link>
                </Button>
              </div>
            </div>
            <div className="site-reveal min-w-0">
              <PluginDemo />
              <DemoCaption>Interactive example. The game and numbers are examples.</DemoCaption>
            </div>
          </div>
          <CliTerminal />
        </div>
        <LogoCloud />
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
            <Button asChild size="lg" variant="ghost" className="min-h-11">
              <Link href="/contact">Talk to us</Link>
            </Button>
          </div>
          <p className="mt-6 text-xs text-fg-2">No card, no Roblox password.</p>
        </div>
      </section>
    </>
  );
}

/** One outcome: words on one side, one real product frame on the other. */
function OutcomeRow({
  id,
  eyebrow,
  title,
  lead,
  points,
  media,
  actions,
  reverse = false,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lead: string;
  points: [string, string][];
  media: ReactNode;
  actions?: ReactNode;
  reverse?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-14">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
        <div className={reverse ? 'site-reveal lg:order-2' : 'site-reveal'}>
          <p className="t-eyebrow text-brand">{eyebrow}</p>
          <h2 id={`${id}-title`} className="t-hero-2 mt-3 max-w-[16ch]">
            {title}
          </h2>
          <p className="t-lead mt-4 max-w-[46ch]">{lead}</p>
          {points.length > 0 ? (
            <ul className="site-stagger mt-8 space-y-4 text-[15px] leading-6 text-fg-2">
              {points.map(([head, body]) => (
                <li key={head}>
                  <span className="font-medium text-fg">{head}</span> {body}
                </li>
              ))}
            </ul>
          ) : null}
          {actions}
        </div>
        <div className={reverse ? 'site-reveal min-w-0 lg:order-1' : 'site-reveal min-w-0'}>
          {media}
        </div>
      </div>
    </section>
  );
}
