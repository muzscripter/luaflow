import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { BRAND_BUTTON } from '@/components/site/cta';
import { Button } from '@/components/ui/button';
import {
  formatPassRate,
  getRobloxBenchLeaderboard,
  getRobloxBenchManifest,
} from '@/lib/robloxbench/load';
import { BENCHMARK_HREF, BENCHMARK_LABEL } from '@/lib/robloxbench/visibility';

/*
 * Homepage Benchmark strip: real RobloxBench leaderboard data only. Empty runs show
 * "No results yet" — never estimated or placeholder scores. Agent MCP setup stays on
 * /docs/ai-tools (header More menu + footer Developers).
 */

export function BenchmarkSection() {
  const board = getRobloxBenchLeaderboard();
  const manifest = getRobloxBenchManifest();
  const runs = [...board.runs].sort((a, b) => b.score - a.score || a.model.localeCompare(b.model));
  const hasResults = runs.length > 0;

  return (
    <section
      id="benchmark"
      className="relative isolate mx-auto max-w-[1200px] scroll-mt-24 px-4 py-24 sm:px-6 md:py-28"
    >
      <div className="site-reveal mx-auto max-w-3xl text-center">
        <p className="t-eyebrow">Research</p>
        <h2 className="t-hero-2 mt-3">{BENCHMARK_LABEL}</h2>
        <p className="t-lead mx-auto mt-3 max-w-[52ch]">
          A public suite for scoring AI models on Roblox development work — Luau, Open Cloud,
          security, and analytics.
        </p>
      </div>

      <div className="site-reveal mx-auto mt-12 max-w-3xl rounded-2xl bg-surface p-6 hairline sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-medium text-fg">Leaderboard</h3>
            <p className="mt-1 text-sm text-fg-3">
              Suite {manifest.version} · {manifest.taskCount} tasks
            </p>
          </div>
          <Link
            href={BENCHMARK_HREF}
            className="inline-flex items-center gap-1.5 text-sm text-fg-2 transition-colors hover:text-fg"
          >
            Full page <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>

        {!hasResults ? (
          <div className="mt-6 rounded-xl border border-dashed border-line px-5 py-8 text-center">
            <p className="text-sm font-medium text-fg">No results yet</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-fg-2">
              Published runs will appear here from the suite leaderboard. We do not show estimated
              or placeholder model scores.
            </p>
          </div>
        ) : (
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-fg-3">
                  <th className="py-2 pr-4 font-medium">Model</th>
                  <th className="py-2 pr-4 font-medium">Pass rate</th>
                  <th className="py-2 font-medium">Provider</th>
                </tr>
              </thead>
              <tbody>
                {runs.slice(0, 5).map((run) => (
                  <tr key={run.runId} className="border-b border-line/70 text-fg-2">
                    <td className="py-3 pr-4 font-medium text-fg">{run.model}</td>
                    <td className="py-3 pr-4 tabular-nums text-fg">{formatPassRate(run.score)}</td>
                    <td className="py-3">{run.provider}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="site-reveal mt-10 flex flex-col items-center gap-3 text-center">
        <Button asChild size="lg" className={BRAND_BUTTON}>
          <Link href={BENCHMARK_HREF}>
            Open the {BENCHMARK_LABEL.toLowerCase()} <ArrowRight />
          </Link>
        </Button>
        <p className="text-xs text-fg-3">
          Connect Claude, Codex or Cursor through the shipLua MCP server in{' '}
          <Link href="/docs/ai-tools" className="text-fg-2 underline underline-offset-4">
            AI, MCP and editors
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
