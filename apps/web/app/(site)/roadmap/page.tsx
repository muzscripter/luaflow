import { ArrowUpRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/site/prose';
import { LAUNCH_DATE, LAUNCH_LABEL } from '@/lib/launch';

export const metadata: Metadata = {
  title: 'Roadmap',
  description: 'The shipLua launch on November 25, 2026, and what comes next for Roblox studios.',
};

const PHASES = [
  {
    id: 'early-access',
    status: 'Available in early access',
    title: 'The studio foundations',
    body: 'Code reviews, studio workspaces, release planning and supervised AI agents. Explore the product today and help shape what ships next.',
    href: '/features',
    link: 'Explore features',
  },
  {
    id: 'launch',
    status: 'Launch target',
    title: 'Ready for more studios',
    body: 'Our focus for launch is a reliable first workspace, clear onboarding and a polished path from understanding your game to planning its next update.',
    href: '/signup',
    link: 'Start during early access',
  },
  {
    id: 'market-insights',
    status: 'Available with collected data',
    title: 'Market trend insights',
    body: 'Top tracked experiences, observed players and lifetime visits, rising weekly averages and genre comparisons from stored Roblox observations. Missing history stays unavailable.',
    href: '/#market',
    link: 'Preview Market',
  },
];

// Goal wording follows docs/ai-gameops-roadmap.md §5. Quarter labels are planning buckets,
// not dates: that source commits only the Nov 25 launch target, not quarterly delivery dates.
const QUARTER_GOALS = [
  {
    quarter: 'Q1',
    source: 'Phase 1 · launch foundations',
    goals: [
      'Factual daily owner summaries and a Brain feed with evidence and budget state.',
      'Release regression monitoring and versioned Terms / Data Use Policy acceptance.',
    ],
  },
  {
    quarter: 'Q2',
    source: 'Phase 2 · modules and measured advice',
    goals: [
      'Growth and LiveOps modules; Launch Prep tracking validation.',
      'Library module installation and removal, recommendation feedback and measured outcomes.',
      'Creator research and imports from permitted sources.',
    ],
  },
  {
    quarter: 'Q3',
    source: 'Phase 3 · finance and planning',
    goals: [
      'Revenue-share tracking, team splits and a DevEx calculator.',
      'Economy scenarios, goal tracking and one-year valuation projections with assumptions and ranges.',
      'Approved-source competitor watchlists and expiring shareable snapshots.',
    ],
  },
  {
    quarter: 'Q4',
    source: 'Phase 4 · learning and ecosystem',
    goals: [
      'Consent-linked curation and offline evaluation, then small-model canaries after validation.',
      'Natural-language query plans that preview bounded read-only queries.',
      'Expand Library and docs into Learn; consider a public API only after validation.',
    ],
  },
];

export default function RoadmapPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Roadmap"
        title="What's next for shipLua"
        lead="From early access to launch, with documented goals for the service and observed Roblox market insights."
      />
      <p className="mt-6 text-sm text-fg-2">
        Launch target:{' '}
        <time dateTime={LAUNCH_DATE} className="font-medium text-fg">
          {LAUNCH_LABEL}
        </time>{' '}
        at 00:00 UTC.
      </p>
      <ol className="mt-12 divide-y divide-line border-y border-line">
        {PHASES.map((phase) => (
          <li key={phase.id} id={phase.id} className="scroll-mt-24 py-8 md:py-10">
            <article className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10">
              <p className="text-sm font-medium text-accent">{phase.status}</p>
              <div className="max-w-2xl">
                <h2 className="text-xl font-semibold text-fg">{phase.title}</h2>
                <p className="mt-3 text-sm leading-7 text-fg-2">{phase.body}</p>
                <Link
                  href={phase.href}
                  className="mt-4 inline-flex items-center gap-1 text-sm text-accent hover:text-fg"
                >
                  {phase.link} <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
              </div>
            </article>
          </li>
        ))}
      </ol>
      <section aria-labelledby="quarterly-goals" className="mt-16">
        <h2 id="quarterly-goals" className="t-h2">
          Quarterly goals
        </h2>
        <p className="mt-4 max-w-3xl text-sm leading-6 text-fg-2">
          Q1–Q4 organize the four documented implementation phases in order. They have no assigned
          year or committed quarterly delivery dates. These are planned goals; the source sets a
          launch target of November 25, 2026 for Phase 1.
        </p>
        <p className="mt-2 text-xs text-fg-3">
          Source: docs/ai-gameops-roadmap.md, section 5 · Phased implementation plan.
        </p>
        <ol className="mt-6 divide-y divide-line border-y border-line">
          {QUARTER_GOALS.map((item) => (
            <li key={item.quarter} className="grid gap-4 py-6 md:grid-cols-[220px_1fr]">
              <div>
                <h3 className="text-lg font-medium text-accent">{item.quarter}</h3>
                <p className="mt-2 text-xs text-fg-3">{item.source} · Planned</p>
              </div>
              <ul className="list-disc space-y-2 pl-5 text-sm leading-6 text-fg-2">
                {item.goals.map((goal) => (
                  <li key={goal}>{goal}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
      <p className="mt-8 max-w-2xl text-sm leading-6 text-fg-3">
        Plans may change as we learn from studios. Market uses stored public Roblox observations,
        never another studio's private revenue or retention.
      </p>
      <Link
        href="/contact"
        className="mt-4 inline-flex items-center gap-1 text-sm text-fg-2 hover:text-fg"
      >
        Share what your studio needs <ArrowUpRight className="size-3.5" aria-hidden />
      </Link>
    </div>
  );
}
