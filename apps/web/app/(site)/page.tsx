import { ArrowRight, ArrowUpRight, Play } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LiquidLink } from '@/components/glossy/liquid-button';
import { AgentCards } from '@/components/site/agent-cards';
import { AgentRun } from '@/components/site/agent-run';
import { ModuleBento, ToolsRow } from '@/components/site/bento';
import { BRAND_BUTTON } from '@/components/site/cta';
import { AuditConsole } from '@/components/site/audit-console';
import { Faq } from '@/components/site/faq';
import { GlassFold } from '@/components/site/fx/glass-fold';
import { IntegrationsHub } from '@/components/site/integrations-hub';
import { LiveOpsPlan } from '@/components/site/liveops-plan';
import { LogoCloud } from '@/components/site/logo-cloud';
import { OpsPreview } from '@/components/site/ops-preview';
import { ReleaseBoard } from '@/components/site/release-board';
import SpecularButton from '@/components/site/reactbits/SpecularButton';
import { ScriptCheckDemo } from '@/components/site/script-check-demo';
import { PluginDock } from '@/components/site/showcase';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { getRuleCatalog, getSampleReport } from '@/lib/sample-report';
import { formatNumber } from '@/lib/format';
import { getShowcase } from '@/lib/showcase';

type Availability = 'available' | 'building' | 'planned';

const AVAILABILITY: Record<Availability, { label: string; dot: string }> = {
  available: { label: 'Available', dot: 'bg-ok' },
  building: { label: 'In development', dot: 'bg-warn' },
  planned: { label: 'Planned', dot: 'bg-fg-4' },
};

const STATUS: { area: string; items: [string, Availability][] }[] = [
  {
    area: 'Workspace',
    items: [
      ['Studios, experiences and roles', 'available'],
      ['Append-only activity log', 'available'],
      ['Tasks, projects and releases', 'building'],
      ['Approval requests', 'building'],
    ],
  },
  {
    area: 'Intelligence',
    items: [
      ['Game health from Roblox analytics', 'available'],
      ['Assistant plans from your own data', 'available'],
      ['Agent runs with approvals', 'building'],
      ['Insights, alerts and anomaly detection', 'planned'],
    ],
  },
  {
    area: 'Guardian',
    items: [
      ['Audits from place files, Rojo and the Studio plugin', 'available'],
      ['Opt-in AI review', 'available'],
      ['Findings to tasks', 'building'],
      ['Scheduled audits', 'planned'],
    ],
  },
  {
    area: 'LiveOps',
    items: [
      ['Player feedback inbox', 'available'],
      ['Event calendar and AI event plans', 'planned'],
      ['Discord, GitHub and calendar links', 'planned'],
      ['In-game event activation', 'planned'],
    ],
  },
];

const ROLES = ['Owner', 'Admin', 'Project manager', 'Developer', 'Analyst', 'Viewer'] as const;

const PERMISSIONS: { action: string; allowed: (typeof ROLES)[number][] }[] = [
  { action: 'Approve agent actions', allowed: ['Owner', 'Admin'] },
  { action: 'Connect Roblox and billing', allowed: ['Owner', 'Admin'] },
  { action: 'Plan releases and assign work', allowed: ['Owner', 'Admin', 'Project manager'] },
  {
    action: 'Work on assigned tasks',
    allowed: ['Owner', 'Admin', 'Project manager', 'Developer'],
  },
  { action: 'Read analytics', allowed: ['Owner', 'Admin', 'Project manager', 'Analyst'] },
  { action: 'View projects and audits', allowed: [...ROLES] },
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

function Story({
  id,
  label,
  title,
  body,
  status,
  children,
  className,
}: {
  id?: string;
  label: string;
  title: string;
  body: ReactNode;
  status?: Availability;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn('scroll-mt-14', className)}>
      <div className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-32">
        <div className="site-reveal mx-auto max-w-3xl text-center">
          <p className="t-eyebrow flex items-center justify-center gap-3">
            {label}
            {status ? <AvailabilityTag status={status} /> : null}
          </p>
          <h2 className="t-hero-2 mt-3">{title}</h2>
          <div className="mx-auto mt-5 max-w-2xl text-[17px] leading-8 text-fg-3">{body}</div>
        </div>
        <div className="site-reveal site-bezel mt-12 md:mt-16">
          <div className="site-bezel-inner">{children}</div>
        </div>
      </div>
    </section>
  );
}

function AvailabilityTag({ status }: { status: Availability }) {
  const { label, dot } = AVAILABILITY[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-2xs font-normal text-fg-3">
      <span aria-hidden className={cn('size-1.5 rounded-full', dot)} />
      {label}
    </span>
  );
}

export default async function HomePage() {
  const report = getSampleReport();
  const showcase = await getShowcase();
  const ruleCount = getRuleCatalog().length;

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
            <LiquidLink href="/#product" className="h-10 rounded-lg px-4 text-[14px]">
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
        <section className="site-reveal mx-auto max-w-[1200px] px-4 pt-24 sm:px-6 md:pt-32">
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

      {/* Modules */}
      <section className="relative isolate">
        <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
          <div className="site-smoke top-[30%] left-[30%] h-[420px] w-[720px] opacity-50" />
        </div>
        <div className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-32">
          <div className="site-reveal mb-12 flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 className="t-hero-2">More than audits</h2>
              <p className="t-lead mt-3 max-w-[44ch]">
                Releases, LiveOps and agents that know your games, around the audit engine you can
                already use today.
              </p>
            </div>
            <Button asChild variant="secondary" size="lg" className="rounded-lg">
              <Link href="/experiences">See games on ShipLua</Link>
            </Button>
          </div>
          <div className="site-reveal">
            <ModuleBento game={showcase && !showcase.isDemo ? (showcase.games[0] ?? null) : null} />
          </div>
        </div>
      </section>

      {/* Tools */}
      <section className="mx-auto max-w-[1200px] px-4 pb-24 sm:px-6 md:pb-32">
        <IntegrationsHub />
        <div className="site-reveal mt-20">
          <ToolsRow />
        </div>
      </section>

      <AgentCards />

      <Story
        id="ai-operations"
        label="AI operations"
        status="building"
        title="Agents that investigate before they suggest."
        body={
          <p>
            ShipLua agents know your experiences, releases, team and goals. Each run is a record:
            what triggered it, what data it read, what it concluded and what it wants to do. Work
            only moves after a person approves it, and the agent checks whether it helped.
          </p>
        }
      >
        <AgentRun />
      </Story>

      <Story
        id="studio"
        label="Studio management"
        status="building"
        title="Every update, owner and deadline in one place."
        body={
          <p>
            Projects, tasks, dependencies and releases built around how Roblox teams ship. ShipLua
            follows the critical path and tells you on Tuesday, not Friday, when a release is at
            risk.
          </p>
        }
      >
        <ReleaseBoard />
      </Story>

      <Story
        id="liveops"
        label="LiveOps"
        status="planned"
        title="Plan the events that bring players back."
        body={
          <p>
            A calendar for events, releases and shop rotations, with AI-drafted event plans you can
            turn into tasks. Planning comes first; starting an event inside your game will need the
            ShipLua in-game module, which is planned.
          </p>
        }
      >
        <LiveOpsPlan />
      </Story>

      {/* Guardian */}
      <section id="guardian" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-32">
          <div className="site-reveal mx-auto max-w-3xl text-center">
            <div>
              <p className="t-eyebrow flex items-center justify-center gap-3">
                Guardian
                <AvailabilityTag status="available" />
              </p>
              <h2 className="t-hero-2 mt-3">Audits for the code your players depend on.</h2>
            </div>
            <p className="mx-auto mt-5 max-w-2xl text-[17px] leading-8 text-fg-3">
              {ruleCount} versioned rules for purchases, remotes, data saves, performance and code
              quality, with the exact line and a fix you can paste. Critical findings surface on the
              studio overview.
            </p>
          </div>
          <div className="site-reveal mt-12 md:mt-16">
            <div className="site-bezel">
              <AuditConsole report={report} />
            </div>
            <p className="mt-3 text-center text-xs text-fg-3">
              Real output from Guardian on a sample shop place. Pick a finding, a script or a
              severity.
            </p>
          </div>

          <div className="site-reveal mt-20 grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-20">
            <div className="max-w-xl">
              <h3 className="t-h3">Run it inside Studio.</h3>
              <p className="mt-2 text-[15px] leading-7 text-fg-2">
                The ShipLua plugin reads the open place, sends it for a check and opens each finding
                at the right line. Nothing to export, nothing changed in your place.
              </p>
              <ol className="mt-6 space-y-3 text-sm">
                {[
                  ['Install', 'Copy one command from Settings and paste it into a terminal.'],
                  ['Sign in', 'The plugin shows a code. Approve it in the browser.'],
                  ['Check', 'Press Check this place. Findings link straight to the script.'],
                ].map(([title, body], index) => (
                  <li key={title} className="grid grid-cols-[24px_minmax(0,1fr)] gap-3">
                    <span className="font-mono text-xs leading-6 text-fg-3">{index + 1}</span>
                    <p className="leading-6 text-fg-2">
                      <span className="text-fg">{title}.</span> {body}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
            <PluginDock />
          </div>
        </div>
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

      {/* Permissions */}
      <section id="permissions" className="scroll-mt-14">
        <div className="site-reveal mx-auto grid max-w-[1200px] grid-cols-1 gap-12 px-4 py-24 sm:px-6 md:py-32 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16">
          <div>
            <p className="t-eyebrow">Permissions</p>
            <h2 className="t-hero-2 mt-2">People decide. Agents propose.</h2>
            <ul className="mt-6 space-y-4 text-sm leading-6 text-fg-2">
              <li>
                <span className="text-fg">Read-only Roblox access.</span> Official OAuth 2.0 and
                scoped API keys. Never a password or cookie.
              </li>
              <li>
                <span className="text-fg">Approval for anything that changes work.</span> Agents
                cannot assign people, move dates or edit products on their own.
              </li>
              <li>
                <span className="text-fg">Isolated workspaces.</span> Enforced in code and by
                row-level security in the database, with every action logged.
              </li>
            </ul>
            <Link
              href="/security"
              className="mt-6 inline-flex items-center gap-1 text-sm text-fg-2 transition-colors hover:text-fg"
            >
              Security model <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <div className="scrollbar-thin relative overflow-x-auto rounded-xl bg-surface hairline">
            <table className="w-full min-w-[620px] text-left text-xs">
              <caption className="sr-only">Who can do what in a ShipLua studio</caption>
              <thead>
                <tr className="border-b border-line text-fg-3">
                  <th scope="col" className="px-4 py-3 font-normal">
                    Action
                  </th>
                  {ROLES.map((role) => (
                    <th key={role} scope="col" className="px-2 py-3 text-center font-normal">
                      {role}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {PERMISSIONS.map((row) => (
                  <tr key={row.action}>
                    <th scope="row" className="px-4 py-3 font-normal text-fg-2">
                      {row.action}
                    </th>
                    {ROLES.map((role) => {
                      const allowed = row.allowed.includes(role);
                      return (
                        <td key={role} className="px-2 py-3 text-center">
                          <span
                            aria-hidden
                            className={cn(
                              'inline-block size-1.5 rounded-full',
                              allowed ? 'bg-fg-2' : 'bg-line-strong',
                            )}
                          />
                          <span className="sr-only">{allowed ? 'Allowed' : 'Not allowed'}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="px-4 py-3 font-normal text-fg-2">
                    AI agents
                  </th>
                  <td colSpan={ROLES.length} className="px-2 py-3 text-center text-fg-3">
                    Propose only. Every change needs an owner or admin to approve it.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Status */}
      <section id="status" className="scroll-mt-14">
        <div className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-32">
          <div className="site-reveal mx-auto flex max-w-3xl flex-col items-center gap-5 text-center">
            <div>
              <p className="t-eyebrow">Status</p>
              <h2 className="t-hero-2 mt-3">What works today.</h2>
            </div>
            <p className="flex flex-wrap justify-center gap-x-5 gap-y-1">
              {(Object.keys(AVAILABILITY) as Availability[]).map((key) => (
                <AvailabilityTag key={key} status={key} />
              ))}
            </p>
          </div>
          <div className="site-reveal mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STATUS.map((group) => (
              <div key={group.area} className="site-glass site-spotlight p-6">
                <h3 className="border-b border-line pb-3 text-sm font-medium text-fg">
                  {group.area}
                </h3>
                <ul className="mt-3 space-y-2.5">
                  {group.items.map(([item, status]) => (
                    <li key={item} className="flex gap-2.5 text-[13px] leading-5">
                      <span
                        aria-hidden
                        className={cn(
                          'mt-[7px] size-1.5 shrink-0 rounded-full',
                          AVAILABILITY[status].dot,
                        )}
                      />
                      <span className={status === 'available' ? 'text-fg-2' : 'text-fg-3'}>
                        {item}
                        <span className="sr-only">, {AVAILABILITY[status].label}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-14">
        <div className="site-reveal mx-auto grid max-w-[1200px] grid-cols-1 gap-10 px-4 py-24 sm:px-6 md:py-32 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <h2 className="t-hero-2 max-w-[11ch]">Questions before you join</h2>
          <Faq items={FAQ} />
        </div>
      </section>

      {/* CTA */}
      <section className="site-reveal px-4 pt-8 pb-28 sm:px-6 md:pb-36">
        <div className="site-glass relative isolate mx-auto max-w-[1100px] overflow-hidden px-6 py-20 text-center sm:px-12 md:py-28">
          <div aria-hidden className="absolute inset-0 -z-10">
            <GlassFold
              color1="#1d3fd6"
              color2="#05060f"
              color3="#8fb4ff"
              speed={0.3}
              noise={0.14}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(70% 70% at 50% 50%, rgb(9 9 11 / 0.88), rgb(9 9 11 / 0.5) 70%, rgb(9 9 11 / 0.2))',
              }}
            />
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
