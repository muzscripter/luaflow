import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Prose } from '@/components/site/prose';

export const metadata: Metadata = {
  title: 'Intelligence Lab',
  description:
    'What shipLua implements today, what we want to investigate, and how we will report benchmarks.',
};

export default function ResearchPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="shipLua / Research"
        title="Intelligence Lab"
        lead="Better questions. Clearer evidence. A public place for what works today and what still needs to be proved."
      />
      <nav aria-label="Research sections" className="mt-8 flex flex-wrap gap-4 text-sm text-fg-2">
        <a href="#implemented" className="hover:underline">
          Implemented
        </a>
        <a href="#active" className="hover:underline">
          Active research
        </a>
        <a href="#future" className="hover:underline">
          Future plans
        </a>
        <a href="#benchmarks" className="hover:underline">
          Benchmarks
        </a>
        <Link href="/research/robloxbench" className="hover:underline">
          RobloxBench
        </Link>
      </nav>
      <Prose>
        <h2 id="implemented">Implemented</h2>
        <p>
          The building blocks in the current codebase, including Market discovery, tracking and
          comparisons. Availability depends on permissions, configuration and connected data.
        </p>
        <ul>
          <li>Guardian: versioned rules, source findings and purchase handling checks.</li>
          <li>
            Analytics: Roblox metric readings, SDK events, funnels, retention, segments,
            experiments, remote configs, stability signals and advertising readiness checks.
          </li>
          <li>
            Agents: questions and investigations with tool context, proposals and approval controls.
          </li>
          <li>
            Studio context: tasks, releases, LiveOps plans and manually entered ad and creator
            campaign plans.
          </li>
          <li>
            <Link href="/research/robloxbench">RobloxBench</Link>: a public suite for comparing AI
            models on Roblox development tasks (Luau, APIs, security, analytics). Scores appear only
            when published runs exist; empty boards stay empty.
          </li>
        </ul>
        <p>
          Brain is the flagship direction for bringing these tools together. The{' '}
          <Link href="/#brain">homepage demo</Link> uses fictional example data to show the intended
          workflow. It does not read a connected game.
        </p>
        <h2 id="active">Active research</h2>
        <p>
          Open investigation topics for this refresh, with no completed study or measured
          improvement claimed.
        </p>
        <ul>
          <li>Distinguishing an unusual change from a normal busy or quiet day.</li>
          <li>Explaining possible causes while making uncertainty and missing data clear.</li>
          <li>
            Checking whether a recommended next step is useful to a studio, with supporting
            evidence.
          </li>
        </ul>
        <p>
          These topics are not shipping commitments. We will publish methods and limitations
          alongside any results.
        </p>
        <h2 id="future">Future plans</h2>
        <ul>
          <li>
            Compare recommendations with what a team actually shipped and what happened afterwards.
          </li>
          <li>
            Make it easier to follow evidence across analytics, audits, campaigns and LiveOps.
          </li>
          <li>
            Connect Market signals, creator campaign context and game outcomes while keeping public
            estimates distinct from measured revenue.
          </li>
        </ul>
        <p>
          Plans may change. No automatic learning from outcomes, guaranteed growth or launch dates
          are promised.
        </p>
        <h2 id="benchmarks">Quarterly benchmark placeholders</h2>
        <p>
          No benchmark results are published here. Q1–Q4 are reporting slots without an assigned
          year, committed delivery date or implied completed evaluation. For model task scores, see{' '}
          <Link href="/research/robloxbench">RobloxBench</Link>.
        </p>
      </Prose>
      <div className="mt-6 grid max-w-4xl gap-4 sm:grid-cols-2">
        {['Q1', 'Q2', 'Q3', 'Q4'].map((quarter) => (
          <article key={quarter} className="site-glass p-6">
            <h3 className="text-base font-medium">{quarter}</h3>
            <p className="mt-2 text-sm text-fg-2">Not published · placeholder</p>
            <dl className="mt-4 space-y-2 text-sm text-fg-3">
              <div>
                <dt className="inline">Method: </dt>
                <dd className="inline">To be defined</dd>
              </div>
              <div>
                <dt className="inline">Dataset and comparison: </dt>
                <dd className="inline">To be documented</dd>
              </div>
              <div>
                <dt className="inline">Results and limitations: </dt>
                <dd className="inline">No results available</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>
      <div className="mt-10 flex flex-wrap gap-6 text-sm text-fg-2">
        <Link href="/#brain" className="underline underline-offset-4">
          Explore the Brain demo
        </Link>
        <Link href="/research/robloxbench" className="underline underline-offset-4">
          Open RobloxBench
        </Link>
      </div>
    </div>
  );
}
