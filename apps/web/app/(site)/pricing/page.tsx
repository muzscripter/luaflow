import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { BillingCatalogDto, PlanComparisonSectionDto } from '@luaflow/contracts';
import { Check, ShieldCheck, Wrench, Rocket, Code2 } from 'lucide-react';
import { PricingTier } from '@/components/glossy/pricing-tier';
import { WaitlistForm } from './waitlist-form';
import { loadPricingCatalog } from '@/lib/pricing-catalog';
import { cn } from '@/lib/cn';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'shipLua AI audits, secures and sets up your Roblox game. Start free; paid plans are on a waitlist until billing is live.',
};

function Feature({ title, detail }: { title: string; detail?: string }): ReactNode {
  return (
    <>
      <span className="block font-medium text-fg">{title}</span>
      {detail ? (
        <span className="mt-0.5 block text-[13px] leading-5 text-fg-2">{detail}</span>
      ) : null}
    </>
  );
}

/**
 * The compare table: the server's grouped rows, or the AI table alone from an older API.
 * true / false render as a check / a dash with words for screen readers.
 */
function comparisonSections(catalog: BillingCatalogDto): PlanComparisonSectionDto[] {
  if (catalog.comparison?.length) return catalog.comparison;
  return catalog.aiBenefits?.length
    ? [
        {
          title: 'AI',
          rows: catalog.aiBenefits.map(({ key, label, values }) => ({ key, label, values })),
        },
      ]
    : [];
}

function CompareCell({ value }: { value: string | boolean }): ReactNode {
  if (value === true) {
    return (
      <>
        <Check aria-hidden className="mx-auto size-4 text-[var(--color-brand,#2f5bff)]" />
        <span className="sr-only">Included</span>
      </>
    );
  }
  if (value === false) {
    return (
      <>
        <span aria-hidden className="text-fg-3">
          —
        </span>
        <span className="sr-only">Not included</span>
      </>
    );
  }
  return <>{value}</>;
}

/** What shipLua AI credits are meant for, in the order a game goes through them. */
const aiJobs: { icon: typeof ShieldCheck; title: string; detail: string; examples: string[] }[] = [
  {
    icon: ShieldCheck,
    title: 'Audit',
    detail:
      'Read every script in your place from the Studio plugin and find what can break or be exploited.',
    examples: [
      'Remote spam and missing server checks',
      'Unsafe data saves and session locks',
      'Leaked keys and webhooks',
    ],
  },
  {
    icon: Wrench,
    title: 'Secure',
    detail: 'Turn findings into fixes you review in Studio. Nothing changes until you approve it.',
    examples: [
      'Fix suggestions with a diff',
      'Apply, skip or undo each one',
      'Re-check after the fix',
    ],
  },
  {
    icon: Rocket,
    title: 'Set up',
    detail: 'Get the parts every live game needs in place without reading a manual.',
    examples: ['Analytics SDK and events', 'Funnels and A/B tests', 'Update plans and LiveOps'],
  },
];

const everyPlan: ReactNode[] = [
  <Feature
    key="security"
    title="Security checks from Studio"
    detail="Rule checks for remote spam, data saves, session locks and leaks. No file export needed"
  />,
  <Feature
    key="analytics"
    title="Game analytics"
    detail="Players, retention, crashes and revenue from Roblox and the shipLua SDK"
  />,
  <Feature
    key="work"
    title="Tasks, updates and LiveOps"
    detail="Plan releases and events with your team"
  />,
  <Feature
    key="studio"
    title="Studio plugin and MCP"
    detail="Claude Code, Codex and Cursor read your game through shipLua, on your own AI plan. The shipLua CLI and shiplua chat come with Pro and up"
  />,
  <Feature
    key="team"
    title="Your whole team"
    detail="Roles, per-game access and an activity log that can’t be edited"
  />,
];

const faq: { q: string; a: string }[] = [
  {
    q: 'What is shipLua AI for?',
    a: 'Auditing, securing and setting up your game: finding exploits and data-loss risks in your scripts, suggesting fixes you approve in Studio, and setting up analytics, funnels, A/B tests and update plans. Those jobs are short and focused, so a month of credits goes a long way.',
  },
  {
    q: 'Can shipLua AI write features for me?',
    a: 'Small ones, like a fix or a short script. It is not a coding subscription: building whole features takes many long AI runs and would use up a plan’s credits quickly. For heavy coding, connect Claude Code, Codex or Cursor through the shipLua MCP server; they use your own AI plan and still see your game’s data.',
  },
  {
    q: 'What is a credit?',
    a: 'One credit is about one US cent of AI use. A run holds a few credits while it works and returns what it did not use. Analytics, security rule checks, tasks, LiveOps and the Studio plugin never use credits.',
  },
  {
    q: 'How does the 7-day trial work?',
    a: 'Each studio can try one paid plan free for 7 days, once, with 300 credits. A card is needed to start it. Cancel before day 7 and nothing is charged.',
  },
  {
    q: 'Why is everything in early access?',
    a: 'We’re building shipLua with a small group of studios, so new accounts may need an invite code and free limits are small. Paid plans are not open yet; join the waitlist and nothing is charged.',
  },
  {
    q: 'What happens when I run out of credits?',
    a: 'AI features pause until your credits reset on your plan’s monthly date. Owners can buy a pack (1,000 for $10 or 3,000 for $27, valid a year) or set a monthly spending limit.',
  },
  {
    q: 'Can I bring my own AI subscription?',
    a: 'Yes. Coding agents you already pay for, like Claude Code or Cursor, connect through the shipLua MCP server and use your own plan, not shipLua credits. On Pro and up, and for beta testers, the shipLua CLI and shiplua chat can also run on your own AI key.',
  },
];

export default async function PricingPage() {
  const catalog = await loadPricingCatalog();
  const featuredId = 'CREATOR';
  const livePrices = catalog.plans.some((plan) => plan.purchasable);
  const sections = comparisonSections(catalog);

  return (
    <div className="relative isolate overflow-hidden">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-28">
        <div className="mx-auto max-w-3xl text-center motion-safe:animate-fade-up">
          <p className="mb-4">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.04] px-2 py-0.5 text-2xs font-medium text-fg-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]">
              Early access
            </span>
          </p>
          <h1 className="t-hero">Ship a game that’s audited, secured and set up.</h1>
          <p className="t-lead mx-auto mt-5 max-w-[60ch]">
            shipLua AI checks your scripts for exploits and data loss, suggests fixes you approve in
            Studio, and sets up analytics and A/B tests for you. Analytics, security rule checks and
            the Studio plugin are free on every plan.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4">
          {catalog.plans.map((plan, index) => {
            const paid = plan.priceUsdMonthly > 0;
            const below = index > 0 ? catalog.plans[index - 1] : undefined;
            // Older APIs send no keyLimits; fall back to the two limits every catalog has.
            const keyLimits = plan.keyLimits ?? [
              `${plan.monthlyCredits.toLocaleString('en-US')} AI credits a month`,
              plan.limits.marketOpportunities === null
                ? 'Every Market opportunity'
                : `Top ${plan.limits.marketOpportunities} Market opportunities`,
            ];
            return (
              <PricingTier
                key={plan.id}
                featured={plan.id === featuredId}
                className="site-spotlight h-full"
                name={plan.name}
                status={paid ? 'Waitlist' : 'Available now'}
                price={`$${plan.priceUsdMonthly}`}
                period="/ month"
                pitch={plan.summary}
                cta={
                  paid
                    ? { label: 'Join the waitlist', href: `#waitlist-${plan.id}` }
                    : { label: 'Create a workspace', href: '/signup' }
                }
                note={paid ? 'No charge until billing is live.' : 'No card needed.'}
                keyLimits={keyLimits}
                addsLabel={below ? `Everything in ${below.name}, plus` : 'Includes'}
                adds={plan.highlights.filter((line) => !/^Everything in /.test(line))}
              />
            );
          })}
        </div>

        <section aria-labelledby="ai-for" className="mx-auto mt-20 max-w-5xl">
          <h2
            id="ai-for"
            className="text-center font-display text-2xl font-semibold tracking-tight"
          >
            What your AI credits do
          </h2>
          <p className="mx-auto mt-3 max-w-[60ch] text-center text-sm leading-6 text-fg-2">
            Paid plans put shipLua AI to work on the jobs that keep a live game safe and running.
          </p>
          <ul className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {aiJobs.map(({ icon: Icon, title, detail, examples }) => (
              <li key={title} className="rounded-2xl bg-white/[0.02] p-6 ring-1 ring-white/[0.06]">
                <Icon aria-hidden className="size-5 text-[var(--color-brand,#2f5bff)]" />
                <h3 className="mt-4 text-base font-medium text-fg">{title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-fg-2">{detail}</p>
                <ul className="mt-4 space-y-2">
                  {examples.map((line) => (
                    <li
                      key={line}
                      className="flex items-start gap-2.5 text-[13px] leading-5 text-fg-2"
                    >
                      <Check
                        aria-hidden
                        className="mt-0.5 size-3.5 shrink-0 text-[var(--color-brand,#2f5bff)]"
                      />
                      {line}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex items-start gap-4 rounded-2xl bg-white/[0.02] p-6 ring-1 ring-white/[0.06]">
            <Code2 aria-hidden className="mt-0.5 size-5 shrink-0 text-fg-3" />
            <div className="text-sm leading-6">
              <p className="font-medium text-fg">Not a coding subscription</p>
              <p className="mt-1 text-fg-2">
                shipLua AI can write small fixes and short scripts, but building whole features
                would burn through credits fast. For heavy coding, connect Claude Code, Codex or
                Cursor through the shipLua MCP server on your own AI plan. They still see your
                game’s data.
              </p>
            </div>
          </div>
        </section>

        <WaitlistForm catalog={catalog} />

        {sections.length > 0 ? (
          <section
            aria-labelledby="compare-plans"
            className="mx-auto mt-20 max-w-5xl overflow-hidden"
          >
            <h2
              id="compare-plans"
              className="text-center font-display text-2xl font-semibold tracking-tight"
            >
              Compare plans
            </h2>
            <div className="mt-8 overflow-x-auto rounded-2xl ring-1 ring-white/[0.06]">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.06] text-xs text-fg-2">
                    <th scope="col" className="px-5 py-3 font-medium">
                      <span className="sr-only">Feature</span>
                    </th>
                    {catalog.plans.map((plan) => (
                      <th
                        key={plan.id}
                        scope="col"
                        className={cn(
                          'px-4 py-3 text-center font-medium',
                          plan.id === featuredId && 'bg-white/[0.02] text-fg',
                        )}
                      >
                        {plan.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                {sections.map((section) => (
                  <tbody key={section.title} className="divide-y divide-white/[0.06]">
                    <tr>
                      <th
                        scope="colgroup"
                        colSpan={catalog.plans.length + 1}
                        className="px-5 pt-6 pb-2 text-2xs font-medium tracking-wider text-fg-3 uppercase"
                      >
                        {section.title}
                      </th>
                    </tr>
                    {section.rows.map((row) => (
                      <tr key={row.key}>
                        <th scope="row" className="px-5 py-3 font-normal text-fg">
                          {row.label}
                        </th>
                        {catalog.plans.map((plan) => (
                          <td
                            key={plan.id}
                            className={cn(
                              'px-4 py-3 text-center text-fg-2 tabular-nums',
                              plan.id === featuredId && 'bg-white/[0.02]',
                            )}
                          >
                            <CompareCell value={row.values[plan.id] ?? false} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          </section>
        ) : null}

        <section aria-labelledby="every-plan" className="mx-auto mt-20 max-w-4xl">
          <h2
            id="every-plan"
            className="text-center font-display text-2xl font-semibold tracking-tight"
          >
            On every plan, including Individual
          </h2>
          <ul className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
            {everyPlan.map((item, index) => (
              <li
                key={index}
                className="rounded-2xl bg-white/[0.02] p-5 text-sm ring-1 ring-white/[0.06]"
              >
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="pricing-faq" className="mx-auto mt-20 max-w-3xl">
          <h2
            id="pricing-faq"
            className="text-center font-display text-2xl font-semibold tracking-tight"
          >
            Questions
          </h2>
          <div className="mt-8 divide-y divide-white/[0.06] rounded-2xl ring-1 ring-white/[0.06]">
            {faq.map((item) => (
              <details
                key={item.q}
                className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-sm text-sm font-medium text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent">
                  {item.q}
                  <span aria-hidden className="text-fg-3 transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-6 text-fg-2">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="mt-10 text-center text-xs text-fg-2">
          Prices in US dollars per studio. Early access: nothing is charged automatically, and card
          checkout{livePrices ? ' is open for some plans' : ' is not open yet'}. A 7-day trial
          starts once billing is live.
          {catalog?.demoEnabled ? ' A limited demo is available separately.' : null}
        </p>
      </div>
    </div>
  );
}
