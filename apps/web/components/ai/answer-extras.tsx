'use client';

import { ShowChartSchema, chartQuery, type ConversationRunDto } from '@luaflow/contracts';
import { ArrowUpRight, Download, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { QueryChart } from '@/components/analytics/query-chart';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { exploreHref } from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { installCommands } from '@/lib/studio';

/** At most this many charts per answer, whatever the run asked for. */
const MAX_CHARTS = 3;

/**
 * The charts an answer asked for with show_chart, redrawn from live data for the days they
 * covered. Each opens in Explore, where it can be saved and added to a dashboard.
 */
export function AnswerCharts({ run }: { run: ConversationRunDto | null }) {
  const { href } = useOrg();
  if (!run) return null;
  const charts = run.steps
    .filter(
      (step) => step.toolName === 'show_chart' && step.decision === 'ALLOWED' && !step.isError,
    )
    .flatMap((step) => {
      const parsed = ShowChartSchema.safeParse(step.inputSummary ?? {});
      if (!parsed.success) return [];
      return [
        {
          key: step.index,
          chart: parsed.data,
          query: chartQuery(parsed.data, new Date(step.createdAt)),
        },
      ];
    })
    .slice(0, MAX_CHARTS);
  if (charts.length === 0) return null;
  return (
    <div className="my-3 space-y-3">
      {charts.map(({ key, chart, query }) => (
        <QueryChart
          key={key}
          projectId={chart.projectId}
          query={query}
          height={180}
          {...(chart.title ? { title: chart.title } : {})}
          actions={
            <Button asChild size="sm" variant="ghost">
              <Link
                href={exploreHref(href(`/experiences/${chart.projectId}`), {
                  metric: query.metric,
                  from: query.from,
                  to: query.to,
                })}
              >
                Open in Explore
                <ArrowUpRight aria-hidden />
              </Link>
            </Button>
          }
        />
      ))}
    </div>
  );
}

/** A line under an answer that suggested memories, linking to where a member keeps them. */
export function AnswerMemoryNote({ run }: { run: ConversationRunDto | null }) {
  const { href } = useOrg();
  if (!run) return null;
  const saved = run.steps.filter(
    (step) => step.toolName === 'remember' && step.decision === 'ALLOWED' && !step.isError,
  );
  const projectId = saved[0]?.inputSummary?.projectId;
  if (saved.length === 0 || typeof projectId !== 'string') return null;
  return (
    <p className="mt-2 text-xs text-fg-3">
      Suggested {saved.length === 1 ? 'one thing' : `${saved.length} things`} to remember about this
      game.{' '}
      <Link
        href={href(`/experiences/${projectId}/playbook#memory`)}
        className="text-fg-2 underline-offset-2 hover:underline"
      >
        Keep or dismiss
      </Link>
    </p>
  );
}

/** Official Roblox docs for the MCP server built into Studio. */
const ROBLOX_STUDIO_MCP_DOCS = 'https://create.roblox.com/docs/studio/mcp';

const allowed = (run: ConversationRunDto, tool: string) =>
  run.steps.filter(
    (step) => step.toolName === tool && step.decision === 'ALLOWED' && !step.isError,
  );

/**
 * Setup the answer explained with get_setup_help, as cards with the real download and links,
 * so the member gets the file or page itself and not only a description of it.
 */
export function AnswerSetupCards({ run }: { run: ConversationRunDto | null }) {
  const { href } = useOrg();
  if (!run) return null;
  const topics = new Map<string, string | null>();
  for (const step of allowed(run, 'get_setup_help')) {
    const topic = step.inputSummary?.topic;
    const projectId = step.inputSummary?.projectId;
    if (typeof topic === 'string' && !topics.has(topic)) {
      topics.set(topic, typeof projectId === 'string' ? projectId : null);
    }
  }
  if (topics.size === 0) return null;
  const game = (projectId: string | null, path = '') =>
    href(projectId ? `/experiences/${projectId}${path}` : '/experiences');
  const origin =
    typeof window === 'undefined' || window.location.hostname === 'luaflow-web.onrender.com'
      ? 'https://shiplua.com'
      : window.location.origin;
  return (
    <div className="my-3 space-y-2">
      {[...topics].map(([topic, projectId]) => {
        switch (topic) {
          case 'studio_plugin': {
            const commands = installCommands(origin);
            return (
              <SetupCard key={topic} title="shipLua Studio plugin">
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="primary">
                    <a href={commands.download} download>
                      <Download aria-hidden />
                      Download ShipLua.rbxmx
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link href={href('/settings?tab=studio')}>All install options</Link>
                  </Button>
                </div>
                <details className="mt-2 text-xs text-fg-3">
                  <summary className="cursor-pointer">Let your own AI agent install it</summary>
                  <CopyBlock
                    className="mt-2"
                    value={commands.agentPrompt}
                    label="Install prompt for your agent"
                  />
                </details>
              </SetupCard>
            );
          }
          case 'place_scan':
            return (
              <SetupCard key={topic} title="Check your place">
                <LinkButton href={game(projectId, projectId ? '/reviews' : '')}>
                  Code reviews
                </LinkButton>
                {projectId ? (
                  <LinkButton href={game(projectId, '/playbook')}>Playbook</LinkButton>
                ) : null}
              </SetupCard>
            );
          case 'roblox_studio_mcp':
            return (
              <SetupCard key={topic} title="Roblox Studio MCP">
                <Button asChild size="sm" variant="ghost">
                  <a href={ROBLOX_STUDIO_MCP_DOCS} target="_blank" rel="noreferrer">
                    Roblox’s setup guide
                    <ExternalLink aria-hidden />
                  </a>
                </Button>
              </SetupCard>
            );
          case 'shiplua_mcp':
            return (
              <SetupCard key={topic} title="Connect your agent to shipLua">
                <LinkButton href={href('/operations')}>Create a token</LinkButton>
              </SetupCard>
            );
          case 'analytics_sdk':
            return (
              <SetupCard key={topic} title="shipLua analytics SDK">
                <LinkButton href="/docs/install-sdk">Install guide</LinkButton>
                {projectId ? (
                  <LinkButton href={game(projectId, '/integration')}>Integration</LinkButton>
                ) : null}
              </SetupCard>
            );
          case 'roblox_analytics':
            return (
              <SetupCard key={topic} title="Roblox analytics">
                <LinkButton href="/docs/connect-roblox">How to connect</LinkButton>
                {projectId ? (
                  <LinkButton href={game(projectId, '/settings')}>Game settings</LinkButton>
                ) : null}
              </SetupCard>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}

function SetupCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-md bg-bg-subtle px-3 py-2.5 hairline transition-[box-shadow] duration-200',
        'hover:shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent)_30%,transparent),0_6px_18px_-10px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]',
        'focus-within:shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent)_40%,transparent)]',
        'motion-reduce:transition-none',
      )}
    >
      <p className="mb-2 text-xs font-medium text-fg-2">{title}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function LinkButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button asChild size="sm" variant="ghost">
      <Link href={href}>
        {children}
        <ArrowUpRight aria-hidden />
      </Link>
    </Button>
  );
}

/** A line under an answer that suggested playbook answers, linking to where a member accepts them. */
export function AnswerPlaybookNote({ run }: { run: ConversationRunDto | null }) {
  const { href } = useOrg();
  if (!run) return null;
  const steps = allowed(run, 'suggest_playbook_answers');
  const projectId = steps[0]?.inputSummary?.projectId;
  if (steps.length === 0 || typeof projectId !== 'string') return null;
  return (
    <p className="mt-2 text-xs text-fg-3">
      Suggested answers for this game’s playbook checklist.{' '}
      <Link
        href={href(`/experiences/${projectId}/playbook`)}
        className="text-fg-2 underline-offset-2 hover:underline"
      >
        Accept or dismiss
      </Link>
    </p>
  );
}
