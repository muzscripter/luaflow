import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BRAND_BUTTON } from '@/components/site/cta';
import { GlassFold } from '@/components/site/fx/glass-fold';
import TiltedCard, { TiltedCardLayer } from '@/components/site/reactbits/TiltedCard';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

/*
 * "Built for how you ship games": ShipLua inside Claude Code, Codex and Cursor through the ShipLua
 * MCP server (/v1/mcp). The setup lines match the snippets Settings > AI tools generates; there the
 * URL and token are filled in for the workspace.
 */

function AgentCard({
  logo,
  name,
  caption,
  surface,
  tone = 'light',
  children,
}: {
  logo: string;
  name: string;
  caption: string;
  surface: string;
  /** Text colour over the surface: light on dark or saturated surfaces, dark on pale ones. */
  tone?: 'light' | 'dark';
  children: ReactNode;
}) {
  return (
    <TiltedCard
      className="aspect-[7/10] w-full"
      containerWidth="100%"
      containerHeight="auto"
      imageWidth="100%"
      imageHeight="100%"
      radius={16}
      rotateAmplitude={8}
      scaleOnHover={1.03}
      glare={0.35}
      shadow={0.6}
      showTooltip={false}
      gyroscope={false}
      altText={name}
    >
      <div className="absolute inset-0" style={{ background: surface }} />
      <TiltedCardLayer depth={18} className="flex items-center justify-center px-7 pb-28">
        {children}
      </TiltedCardLayer>
      <div
        className={cn(
          'absolute inset-x-7 bottom-7',
          tone === 'light' ? 'text-white' : 'text-[#111113]',
        )}
      >
        <span className="flex items-center gap-2.5">
          {/* Brand marks from svgl; decorative next to the written name. */}
          <img src={logo} alt="" className="size-6" />
          <span className="text-lg font-semibold tracking-[-0.02em]">{name}</span>
        </span>
        <span
          className={cn(
            'mt-2 block text-[15px] leading-6',
            tone === 'light' ? 'text-white/80' : 'text-[#111113]/70',
          )}
        >
          {caption}
        </span>
      </div>
    </TiltedCard>
  );
}

function ClaudeTerminal() {
  return (
    <div className="w-full max-w-[290px] rounded-xl bg-black/55 p-4 font-mono text-[11px] leading-5 text-white/85 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.8)] backdrop-blur-md">
      <p className="text-white/50">$ claude</p>
      <p className="mt-2">&gt; what&rsquo;s blocking the Combat Update?</p>
      <p className="mt-2 text-white/60">
        shiplua · get_release <span className="text-[#7fdca4]">✓</span>
      </p>
      <p className="mt-2">2 blocked: YUG-5 waits on YUG-2,</p>
      <p>YUG-9 waits on QA sign-off.</p>
    </div>
  );
}

function CodexDraft() {
  return (
    <div className="w-full max-w-[290px] rounded-xl bg-white p-4 text-[12px] text-[#111113] shadow-[0_24px_60px_-20px_rgb(0_0_0/0.6)]">
      <p className="font-semibold">Fix ProcessReceipt handler</p>
      <p className="mt-1 text-[11px] text-[#6b6b73]">Shop.server.lua · draft task</p>
      <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#fdecec] px-2 py-0.5 text-[10px] font-medium text-[#b42318]">
        <span aria-hidden className="size-1.5 rounded-full bg-[#b42318]" />
        Guardian finding · Critical
      </span>
      <div className="mt-3 space-y-0.5 rounded-md bg-[#f5f5f6] p-2 font-mono text-[10px] leading-4">
        <p className="text-[#c0262d]">- grant(player)</p>
        <p className="text-[#13795b]">+ if saved then grant(player) end</p>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="font-mono text-[10px] text-[#6b6b73]">shiplua · draft_task</span>
        <span className="rounded-md bg-[#111113] px-2 py-1 text-[10px] font-medium text-white">
          Awaiting
        </span>
      </div>
    </div>
  );
}

function CursorPanel() {
  const findings: [string, string][] = [
    ['bg-sev-critical', 'Products sold, no receipt handler'],
    ['bg-sev-high', 'Remote trusts client amount'],
    ['bg-sev-medium', 'DataStore call without pcall'],
  ];
  return (
    <div className="w-full max-w-[290px] overflow-hidden rounded-xl bg-[#141416] text-[11px] shadow-[0_20px_50px_-20px_rgb(0_0_0/0.9)] ring-1 ring-white/10">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 text-white/60">
        <span className="size-2 rounded-full bg-white/20" />
        Shop.server.lua
      </div>
      <div className="space-y-2 p-3">
        <p className="font-mono text-white/60">
          shiplua · list_findings <span className="text-[#7fdca4]">✓</span>
        </p>
        <ul className="space-y-1.5">
          {findings.map(([dot, title]) => (
            <li key={title} className="flex items-center gap-2 text-white/85">
              <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', dot)} />
              {title}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const SETUP: { name: string; where: string; code: string }[] = [
  {
    name: 'Claude Code',
    where: 'In your terminal',
    code: 'claude mcp add --transport http shiplua <mcp-url> \\\n  --header "Authorization: Bearer <token>"',
  },
  {
    name: 'Codex',
    where: '~/.codex/config.toml',
    code: '[mcp_servers.shiplua]\nurl = "<mcp-url>"\nbearer_token_env_var = "SHIPLUA_TOKEN"',
  },
  {
    name: 'Cursor',
    where: '.cursor/mcp.json',
    code: '{ "mcpServers": { "shiplua": {\n  "url": "<mcp-url>",\n  "headers": { "Authorization": "Bearer <token>" }\n} } }',
  },
];

export function AgentCards() {
  return (
    <section
      id="agents"
      className="relative isolate mx-auto max-w-[1200px] scroll-mt-24 px-4 py-24 sm:px-6 md:py-32"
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
          Your studio&rsquo;s tasks, releases and Guardian findings, inside the coding agent you
          already use. Agents can read and suggest; anything that changes work waits for a person in
          ShipLua.
        </p>
      </div>
      <div className="site-reveal mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
        <AgentCard
          logo="/logos/claude.svg"
          name="Claude Code"
          caption="Ask about your studio from the terminal"
          surface="radial-gradient(120% 90% at 30% 10%, #e08a6b, #c96a4f 45%, #8e3f2c)"
        >
          <ClaudeTerminal />
        </AgentCard>
        <AgentCard
          logo="/logos/openai.svg"
          name="Codex"
          caption="Turn Guardian findings into drafted tasks"
          surface="radial-gradient(90% 80% at 20% 20%, #8fa8ff, transparent 60%), radial-gradient(90% 80% at 80% 80%, #9b6bff, transparent 60%), #3b4cc0"
        >
          <CodexDraft />
        </AgentCard>
        <AgentCard
          logo="/logos/cursor.svg"
          name="Cursor"
          caption="Your tasks and findings next to the code"
          surface="radial-gradient(100% 80% at 50% 0%, #3a3a40, #1a1a1d 60%, #0e0e10)"
        >
          <CursorPanel />
        </AgentCard>
      </div>
      <div className="site-reveal site-glass mt-6 grid grid-cols-1 divide-y divide-white/[0.06] overflow-hidden lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {SETUP.map((tool) => (
          <div key={tool.name} className="min-w-0 p-5">
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-fg">{tool.name}</span>
              <span className="truncate font-mono text-2xs text-fg-3">{tool.where}</span>
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-black/40 p-3 font-mono text-[11px] leading-5 text-fg-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
              {tool.code}
            </pre>
          </div>
        ))}
      </div>
      <div className="site-reveal mt-8 flex flex-col items-center gap-3 text-center">
        <Button asChild size="lg" className={BRAND_BUTTON}>
          <Link href="/app">
            Connect your agent <ArrowRight />
          </Link>
        </Button>
        <p className="text-xs text-fg-3">
          Settings &rsaquo; AI tools creates a token and fills in your URL. Tokens can be revoked at
          any time.
        </p>
      </div>
    </section>
  );
}
