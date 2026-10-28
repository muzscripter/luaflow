import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PricingTier } from '@/components/glossy/pricing-tier';
import { WaitlistForm } from './waitlist-form';

export const metadata: Metadata = {
  title: 'Pricing',
  description:
    'shipLua is in early access. Start free. Paid plans are on a waitlist until billing is live.',
};

/*
 * Plans, prices, credits and trial terms mirror packages/billing/src/catalog.ts (PLANS,
 * TOP_UP_PACKS, TRIAL_DAYS, TRIAL_CREDITS), which is what the server enforces. Change both
 * together. Card payments are not live, so paid plans take a waitlist instead of a checkout.
 */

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

const TIERS: {
  name: string;
  price: string;
  pitch: string;
  credits: string;
  market: string;
  extra: { title: string; detail?: string }[];
  featured?: boolean;
  paid: boolean;
  plan?: 'CREATOR' | 'STUDIO' | 'STUDIO_PRO';
}[] = [
  {
    name: 'Individual',
    price: '$0',
    pitch: 'Try shipLua on one game. Early access, with tight limits.',
    credits: '200 AI credits a month',
    market: 'Top 3 Market opportunities',
    extra: [],
    paid: false,
  },
  {
    name: 'Pro',
    price: '$15',
    pitch: 'For a solo developer who uses the assistant most days.',
    credits: '1,000 AI credits a month',
    market: 'Top 25 Market opportunities',
    extra: [],
    featured: true,
    paid: true,
    plan: 'CREATOR',
  },
  {
    name: 'Pro Plus',
    price: '$39',
    pitch: 'For a small team with scheduled agents.',
    credits: '3,000 AI credits a month',
    market: 'Every Market opportunity',
    extra: [{ title: 'Scheduled agents for the team' }],
    paid: true,
    plan: 'STUDIO',
  },
  {
    name: 'Enterprise',
    price: '$99',
    pitch: 'For studios running agents across several experiences.',
    credits: '8,000 AI credits a month',
    market: 'Every Market opportunity',
    extra: [{ title: 'Priority support from the team' }],
    paid: true,
    plan: 'STUDIO_PRO',
  },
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
    a: 'We’re building shipLua with a small group of studios. New accounts may need an invite code, and free limits are kept small while we watch costs. Paid plans are not open to buy yet. Join the waitlist and nothing is charged before billing is live.',
  },
  {
    q: 'What happens when I run out of credits?',
    a: 'AI features pause until your included credits reset on your plan’s monthly date. Owners can buy a pack (1,000 for $10 or 3,000 for $27, valid a year) or set a monthly spending limit so a busy week can’t surprise them.',
  },
  {
    q: 'Can I bring my own AI subscription?',
    a: 'Yes. Coding agents you already pay for, like Claude Code or Cursor, connect through the shipLua MCP server and use your own plan, not shipLua credits.',
  },
];

export default function PricingPage() {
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
            much hosted AI you get each month. Paid plans open from the waitlist, with a 7-day trial
            once billing is live.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4">
          {TIERS.map((tier) => (
            <PricingTier
              key={tier.name}
              featured={tier.featured}
              className="site-spotlight h-full"
              name={tier.name}
              status={tier.paid ? 'Waitlist' : 'Available now'}
              price={tier.price}
              period="/ month"
              pitch={tier.pitch}
              cta={
                tier.paid
                  ? { label: 'Join the waitlist', href: `#waitlist-${tier.plan ?? 'CREATOR'}` }
                  : { label: 'Create a workspace', href: '/signup' }
              }
              note={tier.paid ? 'No charge until billing is live.' : 'No card needed.'}
              features={[
                <Feature key="credits" title={tier.credits} />,
                <Feature key="market" title={tier.market} />,
                ...tier.extra.map((e) => (
                  <Feature key={e.title} title={e.title} detail={e.detail} />
                )),
                tier.paid ? (
                  <Feature key="all" title="Everything in Individual" />
                ) : (
                  <Feature key="all" title="Every core feature" detail="See the list below" />
                ),
              ]}
            />
          ))}
        </div>

        <WaitlistForm />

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

        <p className="mt-10 text-center text-xs text-fg-2">
          Prices in US dollars per studio. Nothing is charged automatically during early access.
        </p>
      </div>
    </div>
  );
}
