import { ArrowRight, ArrowUpRight, Eye, Lock, Play, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { LiquidLink } from '@/components/glossy/liquid-button';
import { AgentCards } from '@/components/site/agent-cards';
import { AgentRun } from '@/components/site/agent-run';
import { AuditConsole } from '@/components/site/audit-console';
import { BRAND_BUTTON } from '@/components/site/cta';
import { Faq } from '@/components/site/faq';
import { GlassFold } from '@/components/site/fx/glass-fold';
import { IntegrationsHub } from '@/components/site/integrations-hub';
import { LogoCloud } from '@/components/site/logo-cloud';
import { OpsPreview } from '@/components/site/ops-preview';
import { ProductTour, type TourTab } from '@/components/site/product-tour';
import SpecularButton from '@/components/site/reactbits/SpecularButton';
import { ReleaseBoard } from '@/components/site/release-board';
import { ScriptCheckDemo } from '@/components/site/script-check-demo';
import { Button } from '@/components/ui/button';
import { getRuleCatalog, getSampleReport } from '@/lib/sample-report';
import { formatNumber } from '@/lib/format';
import { getShowcase } from '@/lib/showcase';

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
    q: 'What does ShipLua connect to?',
    a: (
      <>
        Roblox through official Open Cloud APIs with read-only scopes you approve, your place files
        or Rojo folders, and the ShipLua Studio plugin. Discord, GitHub and calendar links are
        planned.{' '}
        <Link className="text-fg underline underline-offset-4" href="/docs/exporting-your-place">
          Exporting guide
        </Link>
      </>
    ),
  },
  {
    q: 'Can the AI change my game?',
    a: 'No. Agents read, investigate and propose. Anything that changes work or data needs approval from an owner or admin, and ShipLua has no way to edit a live place, product or price.',
  },
  {
    q: 'Where do the numbers come from?',
    a: 'From Roblox Open Cloud where it exposes them, such as crash rate, memory and concurrency. Metrics Roblox does not expose, like tutorial funnels, will need an opt-in telemetry module in your game. Sample screens on this page are labelled.',
  },
  {
    q: 'Do you keep my source code?',
    a: 'No. Uploads are analyzed in memory and discarded. ShipLua keeps the findings with a few lines around each issue, credentials masked.',
  },
  {
    q: 'Do you need my Roblox password or cookie?',
    a: 'Never. ShipLua uses Roblox OAuth 2.0 and scoped API keys only. Treat any tool that asks for your .ROBLOSECURITY cookie as compromised.',
  },
];

export default async function HomePage() {
  const report = getSampleReport();
  const showcase = await getShowcase();
  const ruleCount = getRuleCatalog().length;

  const tabs: TourTab[] = [
    {
      id: 'guardian',
      label: 'Guardian audits',
      status: 'Available',
      title: 'Find the bugs that cost you players.',
      body: `${ruleCount} versioned rules for purchases, remotes, data saves and performance, each with the exact line and a fix you can paste.`,
      note: 'Real Guardian output on a sample shop place. Pick a finding, a script or a severity.',
      panel: <AuditConsole report={report} />,
    },
    {
      id: 'releases',
      label: 'Releases and tasks',
      status: 'In development',
      title: 'Know on Tuesday when Friday will slip.',
      body: 'Tasks, owners and dependencies for each update. ShipLua follows the critical path and flags a release at risk early.',
      note: 'Sample board. The studio and tasks are fictional.',
      panel: <ReleaseBoard />,
    },
    {
      id: 'agents',
      label: 'AI agents',
      status: 'Available',
      title: 'Agents that investigate before they suggest.',
      body: 'Create an agent, schedule it or ask your studio a question. Each run shows what it read, what it concluded and what it wants to do. Agents only read and propose; nothing moves until a person approves it.',
      note: 'Sample run. The numbers are illustrative.',
      panel: <AgentRun />,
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
          <h1 className="t-hero max-w-[21ch] motion-safe:animate-fade-up">
            Built for how Roblox studios ship.{' '}
            <span className="text-fg-3">Audits, releases and AI operations in one place.</span>
          </h1>
          <div className="mt-9 flex flex-wrap items-center gap-3 motion-safe:animate-fade-up motion-safe:[animation-delay:120ms]">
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

        <div
          id="product"
          className="mx-auto mt-16 max-w-[1240px] scroll-mt-20 px-4 sm:px-6 md:mt-20"
        >
          <div className="site-bezel site-rim motion-safe:animate-fade-up motion-safe:[animation-delay:240ms]">
            <div className="site-bezel-inner">
              <OpsPreview />
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-fg-3">
            A sample workspace. North Pier Studio and Harbor Tycoon are fictional.
          </p>
        </div>
      </section>

      <LogoCloud />

      {/* Live sentence */}
      {showcase && !showcase.isDemo && showcase.totals.playing !== null ? (
        <section className="site-reveal mx-auto max-w-[1200px] px-4 pt-20 sm:px-6 md:pt-24">
          <p className="t-hero-2 max-w-[24ch]">
            <span className="underline decoration-brand decoration-2 underline-offset-8">
              {formatNumber(showcase.totals.playing)}
            </span>{' '}
            people are playing games that run on ShipLua right now.{' '}
            <span className="text-fg-3">From solo developers to full studios.</span>
          </p>
          <ul className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
            {showcase.games.map((game) => (
              <li key={game.universeId}>
                <a
                  href={game.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center gap-3"
                >
                  {game.iconUrl ? (
                    // Roblox serves icons from its CDN; next/image would proxy them for no gain.
                    <img src={game.iconUrl} alt="" className="size-9 rounded-lg object-cover" />
                  ) : null}
                  <span>
                    <span className="block text-[15px] font-semibold text-fg-2 transition-colors group-hover:text-fg">
                      {game.name}
                    </span>
                    <span className="block text-xs text-fg-3">{game.studio}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* What it does */}
      <section id="what" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
          <div className="site-reveal mx-auto mb-10 max-w-3xl text-center">
            <h2 className="t-hero-2">What ShipLua does</h2>
            <p className="t-lead mx-auto mt-3 max-w-[52ch]">
              Audits you can run today, and the studio tools we are building around them.
            </p>
          </div>
          <div className="site-reveal">
            <ProductTour tabs={tabs} />
          </div>
        </div>
      </section>

      {/* Integrations */}
      <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
        <IntegrationsHub />
      </section>

      {/* Try it */}
      <section id="try" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
          <div className="site-reveal mx-auto mb-12 max-w-3xl text-center">
            <p className="t-eyebrow">Try Guardian</p>
            <h2 className="t-hero-2 mt-3">Check a script without signing up.</h2>
            <p className="mx-auto mt-5 max-w-2xl text-[17px] leading-8 text-fg-3">
              Paste any Luau script. The same rules run on our servers, answer in milliseconds and
              keep nothing.
            </p>
          </div>
          <div className="site-reveal site-bezel">
            <ScriptCheckDemo />
          </div>
        </div>
      </section>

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
          <ul className="site-reveal grid grid-cols-1 gap-4 md:grid-cols-3">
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
          <h2 className="t-hero-2 mx-auto max-w-[16ch]">
            Ship your next update with ShipLua.{' '}
            <span className="text-fg-3">Free during early access.</span>
          </h2>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className={BRAND_BUTTON}>
              <Link href="/signup">
                Create a workspace <ArrowRight />
              </Link>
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
          <p className="mt-6 text-xs text-fg-3">No card, no Roblox password.</p>
        </div>
      </section>
    </>
  );
}
