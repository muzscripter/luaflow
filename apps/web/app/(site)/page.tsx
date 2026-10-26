import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AuditConsole } from '@/components/site/audit-console';
import { Faq } from '@/components/site/faq';
import { ScriptCheckDemo } from '@/components/site/script-check-demo';
import { Section } from '@/components/site/section';
import {
  DataSaveReport,
  MemoryByAge,
  PluginDock,
  ReceiptFix,
  RemoteTrace,
} from '@/components/site/showcase';
import { Button } from '@/components/ui/button';
import { getRuleCatalog, getSampleReport } from '@/lib/sample-report';
import { getShowcase } from '@/lib/showcase';
import { LiveShowcase, StudioStrip } from '@/components/site/live-showcase';

const AVAILABLE = [
  ['Script audits', 'Place files, Rojo folders, or straight from Studio with the plugin.'],
  ['AI review', 'Opt-in second pass over the riskiest scripts, against 35 checks.'],
  ['Game health', 'Crashes per version, server memory, out-of-memory exits, frame rate.'],
  ['Player feedback', 'One inbox for feedback, grouped into themes you can plan around.'],
  ['Assistant', 'Update plans and player notes written from your own data.'],
  ['Teams', 'Roles, approvals and an append-only activity log.'],
];

const NEXT = [
  'Scheduled audits with email alerts',
  'Developer product and game pass catalog import',
  'Retention and revenue views where Roblox exposes them',
  'Plugin in the Creator Store',
];

const FAQ = [
  {
    q: 'What does LuaFlow read?',
    a: (
      <>
        Scripts, from the Studio plugin, a place saved as XML (
        <code className="font-mono text-xs">.rbxlx</code>) or a Rojo folder. Analytics, through
        Roblox&rsquo;s official Open Cloud APIs with read-only scopes you approve.{' '}
        <Link className="text-fg underline underline-offset-4" href="/docs/exporting-your-place">
          Exporting guide
        </Link>
      </>
    ),
  },
  {
    q: 'Do you keep my source code?',
    a: 'No. Uploads are analyzed in memory and discarded. LuaFlow keeps the findings with a few lines around each issue, credentials masked. If you ask for an AI review, the selected scripts are kept encrypted until it finishes, then erased.',
  },
  {
    q: 'Does LuaFlow change my game?',
    a: 'No. It reads and proposes. The plugin never edits your place, and nothing is published to Roblox.',
  },
  {
    q: 'Do you need my Roblox password or cookie?',
    a: 'Never. LuaFlow uses Roblox OAuth 2.0 and scoped API keys only. Treat any tool that asks for your .ROBLOSECURITY cookie as compromised.',
  },
  {
    q: 'Why not paste my scripts into a chatbot?',
    a: 'A chat forgets. LuaFlow compares every audit with the last, resolves what you fixed, reopens regressions, keeps your team’s triage decisions, and reads real crash and memory data from Roblox. Its rule checks give the same answer every time.',
  },
];

function Capability({
  id,
  label,
  title,
  body,
  children,
  flip = false,
}: {
  id?: string;
  label: string;
  title: string;
  body: ReactNode;
  children: ReactNode;
  flip?: boolean;
}) {
  return (
    <div
      id={id}
      className="grid grid-cols-1 scroll-mt-20 items-center gap-8 py-14 md:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16"
    >
      <div className={flip ? 'lg:order-2' : undefined}>
        <p className="t-eyebrow">{label}</p>
        <h3 className="mt-2 text-2xl leading-[1.2] font-semibold tracking-[-0.025em] md:text-[1.75rem]">
          {title}
        </h3>
        <div className="mt-4 max-w-md text-[15px] leading-7 text-fg-2">{body}</div>
      </div>
      <div className={flip ? 'lg:order-1' : undefined}>{children}</div>
    </div>
  );
}

export default async function HomePage() {
  const report = getSampleReport();
  const showcase = await getShowcase();
  const ruleCount = getRuleCatalog().length;

  return (
    <>
      {/* Hero */}
      <section className="mx-auto max-w-[1200px] px-4 pt-16 sm:px-6 md:pt-24">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-end lg:gap-20">
          <div className="max-w-[640px]">
            <p className="flex items-center gap-2 text-[13px] text-fg-3">
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-2xs font-medium text-fg-2 hairline">
                Early access
              </span>
              Free while we build it with studios
            </p>
            <h1 className="t-display mt-6">Roblox development, under control.</h1>
            <p className="t-lead mt-5 max-w-[540px]">
              Audit your scripts, watch crashes and server memory, and turn player feedback into the
              next update. One workspace for the studio, one plugin inside Studio.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild variant="primary" size="lg">
                <Link href="/signup">
                  Get started free
                  <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/#try">Check a script</Link>
              </Button>
            </div>
          </div>
          <dl className="hidden divide-y divide-line border-y border-line text-[13px] lg:block">
            {[
              ['Reads', 'Scripts, Roblox analytics, player feedback'],
              ['Checks', `${ruleCount} versioned rules, plus optional AI review`],
              ['Never', 'Asks for your password or edits your place'],
            ].map(([term, detail]) => (
              <div key={term} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 py-3">
                <dt className="text-fg-3">{term}</dt>
                <dd className="text-fg-2">{detail}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div id="product" className="mt-14 scroll-mt-20 md:mt-16">
          <AuditConsole report={report} />
          <p className="mt-3 text-xs text-fg-3">
            Real output from LuaFlow&rsquo;s rule engine on a sample shop place. Pick a finding, a
            script or a severity.
          </p>
        </div>
      </section>

      {showcase ? (
        <div className="mt-12 md:mt-20">
          <StudioStrip studios={showcase.studios} />
        </div>
      ) : null}

      {/* Capabilities */}
      <section className={showcase ? undefined : 'mt-12 border-t border-line md:mt-20'}>
        <div className="mx-auto max-w-[1200px] divide-y divide-line px-4 sm:px-6">
          <Capability
            label="Exploits"
            title="Find the remotes exploiters will find first."
            body={
              <p>
                LuaFlow follows each remote from the client to what it changes on the server and
                flags handlers that trust a price, an amount or a target sent by the player.
                Backdoors from free models,{' '}
                <code className="font-mono text-[13px]">loadstring</code> and leaked keys are
                checked on every run.
              </p>
            }
          >
            <RemoteTrace />
          </Capability>

          <Capability
            flip
            label="Data saves"
            title="Know which saves can lose progress."
            body={
              <p>
                Every DataStore call is listed with the protections it has: pcall, retries, and a
                session lock. The ones that can overwrite newer data are called out by line, with
                the change that fixes them.
              </p>
            }
          >
            <DataSaveReport />
          </Capability>

          <div className="grid grid-cols-1 gap-16 py-14 md:py-20 lg:grid-cols-2">
            <div>
              <p className="t-eyebrow">Purchases</p>
              <h3 className="mt-2 text-2xl leading-[1.2] font-semibold tracking-[-0.025em]">
                Robux in, items out, every time.
              </h3>
              <p className="mt-3 mb-6 max-w-md text-[15px] leading-7 text-fg-2">
                Receipt handlers that grant before saving, double grants and client-side ownership
                checks, with a fix you can paste.
              </p>
              <ReceiptFix />
            </div>
            <div>
              <p className="t-eyebrow">Game health</p>
              <h3 className="mt-2 text-2xl leading-[1.2] font-semibold tracking-[-0.025em]">
                See the leak before players do.
              </h3>
              <p className="mt-3 mb-6 max-w-md text-[15px] leading-7 text-fg-2">
                Crash rate per place version, memory by server age, out-of-memory exits and frame
                rate, read from Roblox analytics and checked for regressions.
              </p>
              <MemoryByAge />
            </div>
          </div>
        </div>
      </section>

      {/* Studio plugin */}
      {showcase ? <LiveShowcase data={showcase} /> : null}

      <section id="studio" className="scroll-mt-14 border-y border-line bg-bg-subtle">
        <div className="mx-auto grid grid-cols-1 max-w-[1200px] items-center gap-12 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-24">
          <div className="max-w-xl">
            <p className="t-eyebrow">Studio plugin</p>
            <h2 className="t-h2 mt-2">Run the check where you write the code.</h2>
            <p className="t-lead mt-4">
              The plugin reads the open place, sends it for a check and opens each finding at the
              right line. Nothing to export, nothing changed in your place.
            </p>
            <ol className="mt-8 space-y-4 text-[14px]">
              {[
                ['Install', 'Copy one command from Settings and paste it into a terminal.'],
                ['Sign in', 'The plugin shows a code. Approve it in the browser.'],
                ['Check', 'Press Check this place. Findings link straight to the script.'],
              ].map(([title, body], index) => (
                <li key={title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                  <span className="font-mono text-xs leading-6 text-fg-3">0{index + 1}</span>
                  <p className="leading-6 text-fg-2">
                    <span className="text-fg">{title}.</span> {body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
          <PluginDock />
        </div>
      </section>

      {/* Try it */}
      <Section
        id="try"
        eyebrow="Try it"
        title="Check a script without signing up."
        lead="Paste any Luau script. The same rules run on our servers, answer in milliseconds and keep nothing."
      >
        <ScriptCheckDemo />
      </Section>

      {/* Status */}
      <section id="status" className="scroll-mt-14 border-t border-line">
        <div className="mx-auto grid grid-cols-1 max-w-[1200px] gap-12 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
          <div>
            <p className="t-eyebrow">Status</p>
            <h2 className="t-h2 mt-2">What works today.</h2>
            <p className="mt-4 max-w-sm text-[15px] leading-7 text-fg-2">
              Listed plainly, so you never have to guess whether something is real.
            </p>
          </div>
          <div>
            <dl className="grid grid-cols-1 gap-x-10 sm:grid-cols-2">
              {AVAILABLE.map(([title, body]) => (
                <div key={title} className="border-t border-line py-4">
                  <dt className="flex items-center gap-2 text-sm font-medium text-fg">
                    <span aria-hidden className="size-1.5 rounded-full bg-ok" />
                    {title}
                    <span className="sr-only">, available</span>
                  </dt>
                  <dd className="mt-1 text-[13px] leading-6 text-fg-2">{body}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-8 border-t border-line pt-4">
              <p className="text-sm font-medium text-fg-2">Next</p>
              <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-fg-3">
                {NEXT.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Security */}
      <section className="border-t border-line">
        <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">
              Built for studios that can&rsquo;t afford a leak.
            </h2>
            <Link
              href="/security"
              className="inline-flex items-center gap-1 text-sm text-fg-2 transition-colors hover:text-fg"
            >
              Security model <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <ul className="mt-8 grid gap-px overflow-hidden rounded-lg bg-line hairline sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['No passwords or cookies', 'Official Roblox OAuth 2.0 and scoped API keys only.'],
              ['Workspace isolation', 'Enforced in code and by database row-level security.'],
              ['Source not retained', 'Analyzed in memory; secrets in excerpts are masked.'],
              ['Every action logged', 'Sign-ins, role changes and audits, append-only.'],
            ].map(([title, body]) => (
              <li key={title} className="bg-bg p-5">
                <p className="text-sm font-medium">{title}</p>
                <p className="mt-1 text-[13px] leading-5 text-fg-3">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-14 border-t border-line">
        <div className="mx-auto grid grid-cols-1 max-w-[1200px] gap-10 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
          <div>
            <p className="t-eyebrow">FAQ</p>
            <h2 className="t-h2 mt-2">Questions studios ask first.</h2>
          </div>
          <Faq items={FAQ} />
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-[-0.025em]">
              Run your first check in five minutes.
            </h2>
            <p className="mt-1.5 text-sm text-fg-2">
              Free during early access. No card, no Roblox password.
            </p>
          </div>
          <Button asChild variant="primary" size="lg">
            <Link href="/signup">
              Create a workspace <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
