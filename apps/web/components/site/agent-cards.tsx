import { ArrowRight } from 'lucide-react';
import { McpGuide } from '@/components/site/mcp-guide';
import Link from 'next/link';
import { BRAND_BUTTON } from '@/components/site/cta';
import { GlassFold } from '@/components/site/fx/glass-fold';
import { AgentCardGrid } from '@/components/site/agent-card-grid';
import { Button } from '@/components/ui/button';

/*
 * "Built for how you ship games": shipLua inside Claude Code, Codex and Cursor through the shipLua
 * MCP server (/v1/mcp). The exact setup lines live in Settings > AI tools, filled in per workspace.
 */

export function AgentCards() {
  return (
    <section
      id="agents"
      className="relative isolate mx-auto max-w-[1200px] scroll-mt-24 px-4 py-20 sm:px-6 md:py-24"
    >
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-[520px] opacity-45 [mask-image:radial-gradient(closest-side,#000_35%,transparent)]"
      >
        <GlassFold color1="#1d3fd6" color2="#05060f" color3="#8fb4ff" speed={0.25} noise={0.14} />
        <div className="absolute inset-0 bg-[radial-gradient(45%_45%_at_50%_35%,rgb(9_9_11/0.75),transparent)]" />
      </div>
      <div className="site-reveal mx-auto max-w-3xl text-center">
        <h2 className="t-hero-2">Built for how you ship games</h2>
        <p className="t-lead mx-auto mt-3 max-w-[52ch]">
          Your game&rsquo;s numbers, tasks and updates inside the coding agent you already use.
          Agents read and draft; anything that changes work waits for a person in shipLua.
        </p>
      </div>
      <AgentCardGrid className="mt-12" />
      <McpGuide />
      <div className="site-reveal mt-12 flex flex-col items-center gap-3 text-center">
        <Button asChild size="lg" className={BRAND_BUTTON}>
          <Link href="/app">
            Connect your agent <ArrowRight />
          </Link>
        </Button>
        <p className="text-xs text-fg-3">
          Works through the shipLua MCP server. Settings &rsaquo; AI tools gives you the one-line
          setup for each agent, and tokens can be revoked at any time.
        </p>
      </div>
    </section>
  );
}
