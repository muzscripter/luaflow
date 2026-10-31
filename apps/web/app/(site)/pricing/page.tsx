import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { BillingCatalogDto, PlanComparisonSectionDto } from '@luaflow/contracts';
import { Check } from 'lucide-react';
import { PricingTier } from '@/components/glossy/pricing-tier';
import { WaitlistForm } from './waitlist-form';
import { loadPricingCatalog } from '@/lib/pricing-catalog';
import { cn } from '@/lib/cn';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'shipLua is in early access. Start free. Paid plans are on a waitlist until billing is live.',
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

/** "every plan" or "Pro and up", from the plan whose hosted-AI terms first include `shiplua chat`. */
function cliPlansLabel(catalog: BillingCatalogDto): string {
  const row = catalog.aiBenefits?.find((benefit) => benefit.key === 'cli_chat');
  const index = catalog.plans.findIndex((plan) => row?.values[plan.id] === 'Included');
  if (index === 0) return 'every plan';
  return `${catalog.plans[index]?.name ?? 'Pro'} and up`;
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

const everyPlan = (cliPlans: string): ReactNode[] => [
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
    title="Studio plugin and hosted MCP"
    detail={`Claude Code, Codex and Cursor read your game through shipLua. The shipLua CLI and shiplua chat are on ${cliPlans}`}
  />,
  <Feature
    key="team"
    title="Your whole team"
    detail="Roles, per-game access and an activity log that can’t be edited"
  />,
];

const faq = (cliPlans: string): { q: string; a: string }[] => [
  {
    q: 'What is a credit?',
    a: 'One credit is about one US cent of AI use. Each answer, plan, review or agent run holds a few credits while it works, then you pay only what it used and the rest comes back. Analytics, tasks, LiveOps and the Studio plugin never use credits.',
  },
  {
    q: 'How does the 7-day trial work?',
    a: 'Each studio can try one paid plan free for 7 days, once. A card is needed to start it so one person can’t start endless trials, and the trial includes 300 credits. Cancel before day 7 from Plan and billing and nothing is charged.',
  },
  {
    q: 'Why is everything in early access?',
    a: 'We’re building shipLua with a small group of studios. New accounts may need an invite code, and free limits are kept small while we watch costs. Paid plans are not open to buy yet. Join the waitlist and nothing is charged before billing is live. A limited demo is separate from early access when it is turned on.',
  },
  {
    q: 'What happens when I run out of credits?',
    a: 'AI features pause until your included credits reset on your plan’s monthly date. Owners can buy a pack (1,000 for $10 or 3,000 for $27, valid a year) or set a monthly spending limit so a busy week can’t surprise them. Individual studios also get a small free AI review allowance shown in the Audit workflow.',
  },
  {
    q: 'Can I bring my own AI subscription?',
    a: `Yes. Coding agents you already pay for, like Claude Code or Cursor, connect through the shipLua MCP server and use your own plan, not shipLua credits. On ${cliPlans}, shiplua chat can also run on your own AI key.`,
  },
];

export default async function PricingPage() {
  const catalog = await loadPricingCatalog();
  const featuredId = 'CREATOR';
  const livePrices = catalog.plans.some((plan) => plan.purchasable);
  const cliPlans = cliPlansLabel(catalog);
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
          <h1 className="t-hero">Start free. Pay when the AI earns it.</h1>
          <p className="t-lead mx-auto mt-5 max-w-[56ch]">
            Analytics, tasks, LiveOps and the Studio plugin are on every plan. Plans differ in how
            much hosted AI you get each month. Paid plans open from the waitlist, with a 7-day trial
            once billing is live.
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

        {!livePrices ? (
          <p className="mt-6 text-center text-sm text-fg-3">
            Card checkout is not open yet. Join the waitlist for a paid plan, or create a free
            workspace to use Individual limits now.
          </p>
        ) : null}

        {sections.length > 0 ? (
          <section aria-labelledby="compare-plans" className="mx-auto mt-20 max-w-5xl">
            <h2
              id="compare-plans"
              className="text-center font-display text-2xl font-semibold tracking-tight"
            >
              Compare plans
            </h2>
            <div className="mt-8 overflow-x-auto rounded-2xl ring-1 ring-white/[0.06]">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.06] text-xs text-fg-3">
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

        <WaitlistForm catalog={catalog} />

        <section aria-labelledby="every-plan" className="mx-auto mt-20 max-w-4xl">
          <h2
            id="every-plan"
            className="text-center font-display text-2xl font-semibold tracking-tight"
          >
            On every plan, including Individual
          </h2>
          <ul className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
            {everyPlan(cliPlans).map((item, index) => (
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
            {faq(cliPlans).map((item) => (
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
          Prices in US dollars per studio. Nothing is charged automatically during early access.
          {catalog?.demoEnabled
            ? ' A limited demo is available separately from early access.'
            : null}
        </p>
      </div>
    </div>
  );
}
