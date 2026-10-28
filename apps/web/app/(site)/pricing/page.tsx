import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PricingTier } from '@/components/glossy/pricing-tier';
import { loadPricingCatalog } from '@/lib/pricing-catalog';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'shipLua is in early access. Start free; paid plans come with a 7-day free trial when they open.',
};

function Feature({ title, detail }: { title: string; detail?: string }): ReactNode {
  return (
    <>
      <span className="block font-medium text-fg">{title}</span>
      {detail ? (
        <span className="mt-0.5 block text-[13px] leading-5 text-fg-3">{detail}</span>
      ) : null}
    </>
  );
}

const EVERY_PLAN: ReactNode[] = [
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
    detail="Claude Code, Codex and Cursor read your game through shipLua"
  />,
  <Feature
    key="team"
    title="Your whole team"
    detail="Roles, per-game access and an activity log that can’t be edited"
  />,
];

const FAQ: { q: string; a: string }[] = [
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
    a: 'We’re building shipLua with a small group of studios. New accounts may need an invite code, and free limits are kept small while we watch costs. Card payments are still in test mode, so paid plans open at launch and nothing is charged before then. A limited demo is separate from early access when it is turned on.',
  },
  {
    q: 'What happens when I run out of credits?',
    a: 'AI features pause until your included credits reset on your plan’s monthly date. Owners can buy a pack (1,000 for $10 or 3,000 for $27, valid a year) or set a monthly spending limit so a busy week can’t surprise them. Individual studios also get a small free AI review allowance shown in the Audit workflow.',
  },
  {
    q: 'Can I bring my own AI subscription?',
    a: 'Yes. Coding agents you already pay for, like Claude Code or Cursor, connect through the shipLua MCP server and use your own plan, not shipLua credits.',
  },
];

export default async function PricingPage() {
  const catalog = await loadPricingCatalog();
  const featuredId = 'CREATOR';

  return (
    <div className="relative isolate overflow-hidden">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-28">
        <div className="mx-auto max-w-3xl text-center motion-safe:animate-fade-up">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1 text-xs text-fg-2 ring-1 ring-white/10">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            Early access
          </p>
          <h1 className="t-hero">Start free. Pay when the AI earns it.</h1>
          <p className="t-lead mx-auto mt-5 max-w-[56ch]">
            Analytics, tasks, LiveOps and the Studio plugin are on every plan. Plans differ in how
            much hosted AI you get each month. Paid plans start with a 7-day free trial.
          </p>
        </div>

        {catalog ? (
          <div className="mt-16 grid grid-cols-1 items-start gap-5 md:grid-cols-2 xl:grid-cols-4">
            {catalog.plans.map((plan) => {
              const paid = plan.priceUsdMonthly > 0;
              const market =
                plan.limits.marketOpportunities === null
                  ? 'Every Market opportunity'
                  : `Top ${plan.limits.marketOpportunities} Market opportunities`;
              return (
                <PricingTier
                  key={plan.id}
                  featured={plan.id === featuredId}
                  className="site-reveal site-spotlight"
                  name={plan.name}
                  status={paid ? 'Opens at launch' : 'Available now'}
                  price={`$${plan.priceUsdMonthly}`}
                  period="/ month"
                  pitch={plan.summary}
                  cta={
                    paid
                      ? { label: 'Start free, trial later', href: '/signup' }
                      : { label: 'Create a workspace', href: '/signup' }
                  }
                  note={
                    paid
                      ? `${catalog.terms.trialDays}-day free trial, ${catalog.terms.trialCredits} credits, cancel anytime.`
                      : 'No card needed.'
                  }
                  features={[
                    <Feature
                      key="credits"
                      title={`${plan.monthlyCredits.toLocaleString('en-US')} AI credits a month`}
                    />,
                    <Feature key="market" title={market} />,
                    ...plan.highlights
                      .filter(
                        (h) =>
                          !h.toLowerCase().includes('credit') &&
                          !h.toLowerCase().includes('market opportunity'),
                      )
                      .slice(0, 2)
                      .map((h) => <Feature key={h} title={h} />),
                    paid ? (
                      <Feature key="all" title="Everything in Individual" />
                    ) : (
                      <Feature key="all" title="Every core feature" detail="See the list below" />
                    ),
                  ]}
                />
              );
            })}
          </div>
        ) : (
          <p className="mt-16 text-center text-sm text-fg-3">
            Plan details could not be loaded right now. Create a workspace to see live limits, or
            try again shortly.
          </p>
        )}

        <section aria-labelledby="every-plan" className="mx-auto mt-20 max-w-4xl">
          <h2
            id="every-plan"
            className="text-center font-display text-2xl font-semibold tracking-tight"
          >
            On every plan, including Individual
          </h2>
          <ul className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
            {EVERY_PLAN.map((item, index) => (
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
            {FAQ.map((item) => (
              <details
                key={item.q}
                className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-fg">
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

        <p className="mt-10 text-center text-xs text-fg-3">
          Prices in US dollars per studio. Nothing is charged automatically during early access.
          {catalog?.demoEnabled
            ? ' A limited demo is available separately from early access.'
            : null}
        </p>
      </div>
    </div>
  );
}
