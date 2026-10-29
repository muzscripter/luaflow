import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader, Prose } from '@/components/site/prose';
import {
  formatPassRate,
  getRobloxBenchLeaderboard,
  getRobloxBenchManifest,
} from '@/lib/robloxbench/load';
import { BENCHMARK_LABEL, BENCHMARK_PUBLIC } from '@/lib/robloxbench/visibility';

export const metadata: Metadata = {
  title: BENCHMARK_LABEL,
  description:
    'shipLua Benchmark: a public benchmark of AI models on Roblox development tasks: Luau, APIs, security, and analytics.',
};

const CATEGORY_BLURBS: Record<string, string> = {
  luau_scripting: 'Write Luau modules graded by unit tests (HumanEval-style).',
  api_qa: 'Short factual answers on Open Cloud, OAuth, webhooks, and analytics APIs.',
  bug_fix: 'Repair broken scripts until fail-to-pass tests go green (SWE-bench-lite).',
  security: 'Remotes, DataStores, replication secrets, and purchase grants.',
  analytics: 'Reason over synthetic Analytics Query–shaped samples — never invented live KPIs.',
};

export default function RobloxBenchPage() {
  // Hidden until there are published runs; the page and its data stay for when it returns.
  if (!BENCHMARK_PUBLIC) notFound();
  const board = getRobloxBenchLeaderboard();
  const manifest = getRobloxBenchManifest();
  const runs = [...board.runs].sort((a, b) => b.score - a.score || a.model.localeCompare(b.model));
  const hasResults = runs.length > 0;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 md:py-24">
      <PageHeader
        eyebrow="Research · Benchmark"
        title={BENCHMARK_LABEL}
        lead="A lean public suite for scoring AI models on Roblox development work — Luau, Open Cloud, security, and analytics — not generic coding puzzles."
        wide
      />

      <Prose className="mt-12">
        <p>
          Method borrows from HumanEval (executable unit tests), SWE-bench (fail-to-pass bug
          repair), and LiveCodeBench (scenario breadth and honest skips when tooling is missing).
          Full write-up: <code>benchmarks/robloxbench/METHODOLOGY.md</code> in the shipLua
          repository.
        </p>
      </Prose>

      <section className="mt-14" aria-labelledby="suite-heading">
        <h2 id="suite-heading" className="text-xl font-semibold tracking-[-0.02em] text-fg">
          Seed suite {manifest.version}
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-fg-2">
          {manifest.taskCount} tasks across {manifest.categories.length} categories. Scores are pass
          rates over graded tasks; skipped tasks (for example missing Luau CLI) are excluded from
          the denominator.
        </p>
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {manifest.categories.map((id) => (
            <li key={id} className="grid gap-1 py-4 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10">
              <p className="text-sm font-medium text-fg">{manifest.categoryLabels[id] ?? id}</p>
              <p className="text-sm leading-6 text-fg-2">{CATEGORY_BLURBS[id]}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-16" aria-labelledby="leaderboard-heading">
        <h2 id="leaderboard-heading" className="text-xl font-semibold tracking-[-0.02em] text-fg">
          Leaderboard
        </h2>
        {!hasResults ? (
          <div className="mt-6 max-w-2xl border border-dashed border-line px-5 py-8">
            <p className="text-sm font-medium text-fg">No results yet</p>
            <p className="mt-2 text-sm leading-6 text-fg-2">
              Published runs will appear here from{' '}
              <code className="font-mono text-[0.85em] text-fg">results/leaderboard.json</code>. We
              do not show estimated or placeholder model scores.
            </p>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-fg-2">
              Suite {board.suiteVersion}
              {board.updatedAt ? (
                <>
                  {' '}
                  · updated{' '}
                  <time dateTime={board.updatedAt}>
                    {new Date(board.updatedAt).toISOString().slice(0, 10)}
                  </time>
                </>
              ) : null}
            </p>
            <div className="mt-6 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-fg-3">
                    <th className="py-2 pr-4 font-medium">Rank</th>
                    <th className="py-2 pr-4 font-medium">Model</th>
                    <th className="py-2 pr-4 font-medium">Provider</th>
                    <th className="py-2 pr-4 font-medium">Pass rate</th>
                    <th className="py-2 pr-4 font-medium">Passed</th>
                    <th className="py-2 pr-4 font-medium">Failed</th>
                    <th className="py-2 font-medium">Skipped</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run, index) => (
                    <tr key={run.runId} className="border-b border-line/70 text-fg-2">
                      <td className="py-3 pr-4 tabular-nums text-fg-3">{index + 1}</td>
                      <td className="py-3 pr-4 font-medium text-fg">{run.model}</td>
                      <td className="py-3 pr-4">{run.provider}</td>
                      <td className="py-3 pr-4 tabular-nums text-fg">
                        {formatPassRate(run.score)}
                      </td>
                      <td className="py-3 pr-4 tabular-nums">{run.passed}</td>
                      <td className="py-3 pr-4 tabular-nums">{run.failed}</td>
                      <td className="py-3 tabular-nums">{run.skipped}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <p className="mt-12 max-w-2xl text-sm leading-6 text-fg-3">
        The {BENCHMARK_LABEL.toLowerCase()} is research infrastructure from shipLua. It is not
        affiliated with or endorsed by Roblox Corporation. Run the harness yourself from the repo;
        API keys stay in your environment.
      </p>
    </div>
  );
}
