import {
  ArrowRight,
  Check,
  CircleDashed,
  GitBranch,
  History,
  Lock,
  ScrollText,
  ShieldCheck,
  Upload,
  Users,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { AuditConsole } from '@/components/site/audit-console';
import { Faq } from '@/components/site/faq';
import { ScriptCheckDemo } from '@/components/site/script-check-demo';
import { Section } from '@/components/site/section';
import { Button } from '@/components/ui/button';
import { SectionLabel } from '@/components/ui/misc';
import { getRuleCatalog, getSampleReport } from '@/lib/sample-report';

const CATEGORY_COPY: Record<string, { title: string; blurb: string }> = {
  monetization: {
    title: 'Monetization',
    blurb:
      'Purchases that charge players and grant nothing, double grants, client-side entitlement checks.',
  },
  security: {
    title: 'Security',
    blurb:
      'Backdoors from free models, runtime code loading, leaked credentials, remotes that trust the client.',
  },
  reliability: {
    title: 'Reliability',
    blurb: 'DataStore calls that throw and lose progress, shutdowns that skip saves.',
  },
  performance: {
    title: 'Performance',
    blurb: 'Loops that never yield and freeze servers or clients.',
  },
  quality: { title: 'Quality', blurb: 'Changes that never replicate and deprecated scheduling.' },
};

const STATUS = [
  {
    state: 'Available',
    items: [
      'Guardian audits from .rbxlx, .rbxmx and Rojo folders',
      'Finding history: dedupe, auto-resolve, regression reopen',
      'Triage with false-positive and accepted-risk states',
      'Workspaces, roles and an append-only activity log',
    ],
  },
  {
    state: 'In development',
    items: [
      'Roblox Open Cloud connection (OAuth 2.0 and scoped API keys)',
      'Developer product and game pass catalog import',
      'Scheduled audits and email alerts',
    ],
  },
  {
    state: 'Planned',
    items: [
      'Analytics: retention, engagement and revenue where Roblox exposes them',
      'Studio companion for in-Studio findings and playtests',
      'AI operations with plans you approve before anything changes',
    ],
  },
];

const FAQ = [
  {
    q: 'What do I upload?',
    a: (
      <>
        A place saved as XML (<code className="font-mono text-xs">.rbxlx</code>), a model (
        <code className="font-mono text-xs">.rbxmx</code>), or a folder of Luau sources such as a
        Rojo project. Binary <code className="font-mono text-xs">.rbxl</code> files are not
        supported yet; in Studio choose File → Save to File As and pick the XML format.{' '}
        <Link className="text-fg underline underline-offset-4" href="/docs/exporting-your-place">
          Exporting guide
        </Link>
      </>
    ),
  },
  {
    q: 'Do you keep my source code?',
    a: 'No. The upload is analyzed in memory and discarded. LuaFlow stores the file name, a SHA-256 hash, script counts and the findings, including short excerpts around each issue with credentials masked.',
  },
  {
    q: 'Does LuaFlow change my game?',
    a: 'No. Guardian reads an export and proposes fixes. Nothing is published to Roblox. When live integrations arrive they start read-only, and any future change workflow requires explicit approval from a person on your team.',
  },
  {
    q: 'Do you need my Roblox password or cookie?',
    a: 'Never. LuaFlow will connect through Roblox’s official OAuth 2.0 and scoped Open Cloud API keys only. Treat any tool that asks for your .ROBLOSECURITY cookie as compromised.',
  },
  {
    q: 'How accurate are the findings?',
    a: 'Every rule is deterministic and versioned, and every finding carries a confidence level. Heuristic rules say so. You can mark a finding as a false positive and it stays dismissed on later audits.',
  },
  {
    q: 'How is this different from asking an AI to review my scripts?',
    a: 'LuaFlow remembers. Each audit is compared with the last, fixed issues resolve on their own, regressions reopen, your team’s triage decisions persist, and every action is logged. The checks are reproducible, so the same place always gives the same result.',
  },
];

export default function HomePage() {
  const report = getSampleReport();
  const catalog = getRuleCatalog();
  const categories = Object.keys(CATEGORY_COPY).map((key) => ({
    key,
    ...CATEGORY_COPY[key]!,
    rules: catalog.filter((rule) => rule.category === key),
  }));

  return (
    <>
      {/* Hero */}
      <div className="relative overflow-hidden">
        <div aria-hidden className="bg-grid absolute inset-0" />
        <div
          aria-hidden
          className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(200_240_75/0.07),transparent)]"
        />
        <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-20 sm:px-6 md:pt-24">
          <div className="max-w-3xl animate-fade-up">
            <Link
              href="/#roadmap"
              className="inline-flex items-center gap-2 rounded-full bg-surface/80 py-1 pr-3 pl-1 text-xs text-fg-2 hairline transition-colors hover:text-fg"
            >
              <span className="rounded-full bg-signal/15 px-2 py-0.5 font-mono text-2xs text-signal">
                Early access
              </span>
              Guardian audits are live
              <ArrowRight className="size-3" aria-hidden />
            </Link>
            <h1 className="mt-6 font-display text-[2.75rem] leading-[1.02] font-semibold tracking-[-0.045em] sm:text-6xl md:text-7xl">
              <span className="text-gradient">Your Roblox studio.</span>
              <br />
              <span className="text-fg">Under control.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-fg-2 md:text-lg md:leading-8">
              Audit your games, uncover issues, optimize operations, and manage your experiences
              with an intelligent platform built specifically for Roblox developers.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild variant="primary" size="lg">
                <Link href="/signup">
                  Audit a place free
                  <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/#try">Check a script now</Link>
              </Button>
            </div>
          </div>

          <div className="mt-14 animate-fade-up [animation-delay:120ms] md:mt-16">
            <AuditConsole report={report} />
            <p className="mt-3 text-center text-2xs text-fg-3">
              Real output from Guardian {`v1`} on a sample shop place. Select a finding to see the
              evidence and the proposed fix.
            </p>
          </div>
        </div>
      </div>

      {/* Spec strip */}
      <div className="border-y border-line bg-bg-subtle">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 divide-line px-4 sm:px-6 md:grid-cols-4 md:divide-x">
          {[
            [`${catalog.length} rules`, 'across 5 categories, versioned'],
            ['0 bytes', 'of your source kept after analysis'],
            ['Every audit', 'compared with the one before'],
            ['Every action', 'recorded in an append-only log'],
          ].map(([term, detail]) => (
            <div key={term} className="px-0 py-6 md:px-6 md:first:pl-0">
              <dt className="font-display text-xl font-semibold tracking-tight">{term}</dt>
              <dd className="mt-1 text-xs text-fg-3">{detail}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* What Guardian catches */}
      <Section
        id="product"
        eyebrow="Guardian"
        title="The issues that cost Roblox games players and Robux."
        lead="Guardian reads your place the way a senior Roblox engineer would on review day: it follows purchase handlers, remotes, DataStores and every script that came in with a free model."
      >
        <div className="grid gap-px overflow-hidden rounded-xl bg-line hairline md:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <div key={category.key} className="flex flex-col bg-bg p-6">
              <div className="flex items-baseline justify-between">
                <h3 className="font-display text-lg font-semibold tracking-tight">
                  {category.title}
                </h3>
                <span className="font-mono text-2xs text-fg-3">{category.rules.length} rules</span>
              </div>
              <p className="mt-2 text-sm leading-6 text-fg-2">{category.blurb}</p>
              <ul className="mt-5 space-y-2 border-t border-line pt-4">
                {category.rules.map((rule) => (
                  <li key={rule.id} className="flex gap-2 text-xs leading-5 text-fg-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-signal" aria-hidden />
                    {rule.title}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="flex flex-col justify-between bg-bg p-6">
            <div>
              <h3 className="font-display text-lg font-semibold tracking-tight">
                Every finding explains itself
              </h3>
              <p className="mt-2 text-sm leading-6 text-fg-2">
                What was observed, why it matters to players and revenue, the exact lines, and a
                proposed fix in Luau you can review before applying.
              </p>
            </div>
            <Link
              href="/docs/rules"
              className="mt-6 inline-flex items-center gap-1.5 text-sm text-fg hover:text-signal"
            >
              Rule reference <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </Section>

      {/* Live demo */}
      <Section
        id="try"
        eyebrow="Try it"
        title="Check a script right now."
        lead="Paste any Luau script. The checker runs the same rules on our servers, answers in milliseconds and keeps nothing."
        className="-mt-20 md:-mt-28"
      >
        <ScriptCheckDemo />
      </Section>

      {/* How it works */}
      <Section
        id="how-it-works"
        eyebrow="How it works"
        title="From export to verified fix."
        className="border-t border-line"
      >
        <ol className="grid gap-10 md:grid-cols-3 md:gap-6">
          {[
            {
              icon: Upload,
              title: 'Export',
              body: 'Save your place as .rbxlx from Studio, or select your Rojo folder. No Roblox credentials needed.',
            },
            {
              icon: ScrollText,
              title: 'Audit',
              body: 'Guardian parses every script, follows purchase and data flows and produces a report ranked by severity and confidence.',
            },
            {
              icon: Wrench,
              title: 'Fix and verify',
              body: 'Apply the proposed fixes in Studio and audit again. Fixed issues resolve automatically; anything that comes back reopens.',
            },
          ].map((step, index) => (
            <li key={step.title} className="relative">
              <div className="relative z-10 flex size-10 items-center justify-center rounded-lg bg-surface-2 hairline">
                <step.icon className="size-4.5 text-fg" aria-hidden />
              </div>
              <p className="mt-5 font-mono text-2xs text-fg-3">0{index + 1}</p>
              <h3 className="mt-1 font-display text-lg font-semibold tracking-tight">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-fg-2">{step.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* Differentiators */}
      <Section
        eyebrow="Operations, not a chat window"
        title="Built to remember your game."
        lead="A one-off review forgets everything the moment it ends. LuaFlow keeps the context a studio needs to run a game for years."
        className="border-t border-line"
      >
        <div className="grid gap-4 md:grid-cols-2">
          {[
            {
              icon: History,
              title: 'History for every issue',
              body: 'Findings are fingerprinted, so each audit shows what is new, what you fixed and what regressed, independent of line numbers.',
            },
            {
              icon: GitBranch,
              title: 'Reproducible checks',
              body: 'Deterministic, versioned rules. The same export always produces the same report, so results can be trusted in a team.',
            },
            {
              icon: Users,
              title: 'Team workflow',
              body: 'Owners, admins, developers, analysts and viewers, each with exactly the access they need. Every change is attributed.',
            },
            {
              icon: Lock,
              title: 'Changes stay yours',
              body: 'LuaFlow proposes; people decide. Nothing touches a live game, and future automation will run through approvals you control.',
            },
          ].map((item) => (
            <div key={item.title} className="flex gap-4 rounded-lg bg-surface p-5 hairline">
              <item.icon className="mt-0.5 size-5 shrink-0 text-signal" aria-hidden />
              <div>
                <h3 className="text-sm font-medium">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-fg-2">{item.body}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      {/* Roadmap honesty */}
      <Section
        id="roadmap"
        eyebrow="What’s live"
        title="Exactly what works today."
        lead="LuaFlow is in early access. We list capabilities by status so you never have to guess whether something is real."
        className="border-t border-line"
      >
        <div className="grid gap-px overflow-hidden rounded-xl bg-line hairline md:grid-cols-3">
          {STATUS.map((column, index) => (
            <div key={column.state} className="bg-bg p-6">
              <p className="flex items-center gap-2 text-sm font-medium">
                {index === 0 ? (
                  <ShieldCheck className="size-4 text-signal" aria-hidden />
                ) : (
                  <CircleDashed className="size-4 text-fg-3" aria-hidden />
                )}
                {column.state}
              </p>
              <ul className="mt-4 space-y-3">
                {column.items.map((item) => (
                  <li key={item} className="text-sm leading-6 text-fg-2">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      {/* Security teaser */}
      <Section className="border-t border-line">
        <div className="grid gap-10 md:grid-cols-[1fr_1.2fr] md:items-center">
          <div>
            <SectionLabel className="text-signal">Security</SectionLabel>
            <h2 className="mt-3 font-display text-3xl leading-[1.1] font-semibold tracking-[-0.03em] md:text-[2.5rem]">
              Designed for studios that can’t afford a leak.
            </h2>
            <p className="mt-4 text-[15px] leading-7 text-fg-2">
              Your game is your business. LuaFlow treats it that way, from how we authenticate you
              to how we isolate every workspace in the database.
            </p>
            <Button asChild variant="outline" className="mt-6">
              <Link href="/security">
                Read the security model <ArrowRight />
              </Link>
            </Button>
          </div>
          <ul className="grid gap-px overflow-hidden rounded-xl bg-line hairline sm:grid-cols-2">
            {[
              ['No passwords or cookies', 'Only official Roblox OAuth 2.0 and scoped API keys.'],
              [
                'Workspace isolation',
                'Enforced in application code and by database row-level security.',
              ],
              ['Uploads not retained', 'Analyzed in memory; secrets in excerpts are masked.'],
              ['Append-only activity log', 'Every sign-in, role change and audit is recorded.'],
            ].map(([title, body]) => (
              <li key={title} className="bg-bg p-5">
                <p className="text-sm font-medium">{title}</p>
                <p className="mt-1 text-xs leading-5 text-fg-3">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      {/* FAQ */}
      <Section
        id="faq"
        eyebrow="FAQ"
        title="Questions studios ask first."
        className="border-t border-line"
      >
        <Faq items={FAQ} />
      </Section>

      {/* CTA */}
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-[-0.03em] md:text-3xl">
              Run your first audit in under five minutes.
            </h2>
            <p className="mt-2 text-sm text-fg-2">
              Free during early access. No Roblox credentials required.
            </p>
          </div>
          <Button asChild variant="primary" size="lg">
            <Link href="/signup">
              Create a workspace <ArrowRight />
            </Link>
          </Button>
        </div>
      </div>
    </>
  );
}
