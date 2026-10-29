import { ArrowUpRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/site/prose';
import { pageMetadata } from '@/lib/page-meta';
import { BENCHMARK_HREF, BENCHMARK_LABEL, BENCHMARK_PUBLIC } from '@/lib/robloxbench/visibility';

export const metadata: Metadata = pageMetadata('research');

/*
 * Intelligence Lab: where shipLua says what its AI and analytics do today, what is still being
 * studied, and how results will be reported. Same rhythm as Roadmap and Security: a header, then
 * ruled rows with a status column. Nothing here claims a result that has not been published.
 */

type Status = 'live' | 'research' | 'planned';

const STATUS_LABEL: Record<Status, string> = {
  live: '● In the product',
  research: '○ Being studied',
  planned: '○ Planned',
};

const PILLARS = [
  {
    title: 'What it is',
    body: 'The part of shipLua that turns your game’s numbers, code and updates into explanations: Brain, the analytics engine and the agents that investigate for you.',
  },
  {
    title: 'What we study',
    body: 'How to tell a real change from a normal busy or quiet day, how to explain a likely cause without overstating it, and whether a suggested next step helps.',
  },
  {
    title: 'How we report',
    body: 'Methods and limits are published with every result. Until a study is done, this page says so instead of showing a number.',
  },
];

const SECTIONS: {
  id: string;
  title: string;
  status: Status;
  intro: string;
  items: { title: string; body: string }[];
}[] = [
  {
    id: 'implemented',
    title: 'In the product today',
    status: 'live',
    intro:
      'Building blocks in the current release. What you can use depends on your role, setup and the data you have connected.',
    items: [
      {
        title: 'Guardian',
        body: 'Versioned rules for scripts, data saves, session locks, leaks, remote spam and purchase handling.',
      },
      {
        title: 'Analytics',
        body: 'Roblox metric readings, SDK events, funnels, retention, segments, A/B tests, remote configs, stability signals and advertising readiness checks.',
      },
      {
        title: 'Agents',
        body: 'Questions and investigations with tool context. Agents propose; changes wait for a person to approve them.',
      },
      {
        title: 'Market',
        body: 'Trending and rising Roblox games from public pages and charts, with theme tags and comparisons.',
      },
      {
        title: 'Studio context',
        body: 'Tasks, releases, LiveOps plans and manually entered ad and creator campaign plans.',
      },
    ],
  },
  {
    id: 'active',
    title: 'Open questions',
    status: 'research',
    intro:
      'Topics we are investigating now. No completed study or measured improvement is claimed.',
    items: [
      {
        title: 'Unusual or normal?',
        body: 'Telling a real change in players, revenue or crashes apart from an ordinary busy or quiet day.',
      },
      {
        title: 'Likely causes',
        body: 'Explaining what may be behind a change while making uncertainty and missing data clear.',
      },
      {
        title: 'Useful next steps',
        body: 'Checking whether a suggested action helps a studio, with the evidence behind it.',
      },
    ],
  },
  {
    id: 'future',
    title: 'Later',
    status: 'planned',
    intro: 'Directions we intend to explore. These are not commitments or launch dates.',
    items: [
      {
        title: 'Advice against outcomes',
        body: 'Compare recommendations with what a team shipped and what happened afterwards.',
      },
      {
        title: 'One trail of evidence',
        body: 'Follow a finding across analytics, audits, campaigns and LiveOps in one place.',
      },
      {
        title: 'Market and your game',
        body: 'Connect Market signals and campaign context with game outcomes, keeping public estimates separate from measured revenue.',
      },
    ],
  },
];

export default function ResearchPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Intelligence Lab"
        title="How shipLua's AI works, and what we're still proving"
        lead="Intelligence Lab is the research side of shipLua. It lists what Brain, the analytics engine and the agents do today, the questions we are still studying, and how we will publish results."
      />

      <ul className="mt-12 grid gap-4 md:grid-cols-3">
        {PILLARS.map((pillar) => (
          <li key={pillar.title} className="site-glass p-6">
            <h2 className="text-base font-medium text-fg">{pillar.title}</h2>
            <p className="mt-2 text-sm leading-6 text-fg-2">{pillar.body}</p>
          </li>
        ))}
      </ul>

      <nav aria-label="On this page" className="mt-12 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {SECTIONS.map((section) => (
          <a key={section.id} href={`#${section.id}`} className="text-fg-2 hover:text-fg">
            {section.title}
          </a>
        ))}
        <a href="#reporting" className="text-fg-2 hover:text-fg">
          Reporting
        </a>
      </nav>

      <div className="mt-10 space-y-16">
        {SECTIONS.map((section) => (
          <section
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-title`}
            className="scroll-mt-24"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`${section.id}-title`} className="t-h2">
                {section.title}
              </h2>
              <span
                className={
                  section.status === 'live'
                    ? 'font-mono text-2xs text-ok'
                    : 'font-mono text-2xs text-fg-3'
                }
              >
                {STATUS_LABEL[section.status]}
              </span>
            </div>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-fg-2">{section.intro}</p>
            <dl className="mt-6 divide-y divide-line border-y border-line">
              {section.items.map((item) => (
                <div key={item.title} className="grid gap-1 py-4 md:grid-cols-[240px_1fr] md:gap-6">
                  <dt className="text-sm font-medium text-fg">{item.title}</dt>
                  <dd className="text-sm leading-6 text-fg-2">{item.body}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <section id="reporting" aria-labelledby="reporting-title" className="scroll-mt-24">
          <h2 id="reporting-title" className="t-h2">
            Reporting
          </h2>
          <div className="mt-3 max-w-3xl space-y-3 text-sm leading-6 text-fg-2">
            <p>
              No study results are published yet. When they are, each one comes with its method, the
              data it used and its limits, and nothing is estimated to fill a gap.
            </p>
            {BENCHMARK_PUBLIC ? (
              <p>
                Model scores on Roblox development tasks are on the{' '}
                <Link href={BENCHMARK_HREF} className="text-fg underline underline-offset-4">
                  {BENCHMARK_LABEL.toLowerCase()} page
                </Link>
                .
              </p>
            ) : null}
          </div>
        </section>
      </div>

      <div className="mt-16 flex flex-wrap gap-6 text-sm">
        <Link href="/#brain" className="inline-flex items-center gap-1 text-accent hover:text-fg">
          Try the Brain demo <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
        <Link href="/roadmap" className="inline-flex items-center gap-1 text-fg-2 hover:text-fg">
          See the roadmap <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <p className="mt-4 max-w-2xl text-xs leading-5 text-fg-3">
        The homepage Brain demo uses fictional example data to show the intended workflow. It does
        not read a connected game.
      </p>
    </div>
  );
}
