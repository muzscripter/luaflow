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
    status: 'Planned',
    title: 'Market trend insights',
    body: 'Upcoming insights into rising Roblox games, genre momentum and changes in public player counts. Build context around what is gaining attention before choosing your next idea.',
    href: '/#market',
    link: 'Preview Market',
  },
];

export default function RoadmapPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Roadmap"
        title="What's next for shipLua"
        lead="From early access to launch, and the Roblox market insights we are building next."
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
      <p className="mt-8 max-w-2xl text-sm leading-6 text-fg-3">
        Plans may change as we learn from studios. Market trend insights are upcoming; no release
        date is committed yet. Market uses public Roblox data, never another studio's private
        revenue or retention.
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
