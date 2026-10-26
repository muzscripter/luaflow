import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * "Built for how you ship games": ShipLua inside Claude Code, Codex and Cursor through the ShipLua
 * MCP server. Not mounted on any page until that server ships, because before then it would be
 * a claim about something that does not exist yet.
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
    <figure
      className="relative flex aspect-[7/10] flex-col overflow-hidden rounded-2xl p-7 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]"
      style={{ background: surface }}
    >
      <div className="flex flex-1 items-center justify-center">{children}</div>
      <figcaption className={cn(tone === 'light' ? 'text-white' : 'text-[#111113]')}>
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
      </figcaption>
    </figure>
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
        <span aria-hidden className="size-1.5 rounded-full bg-[#fdecec]0" />
        Guardian finding · Critical
      </span>
      <div className="mt-3 space-y-0.5 rounded-md bg-[#f5f5f6] p-2 font-mono text-[10px] leading-4">
        <p className="text-[#c0262d]">- grant(player)</p>
        <p className="text-[#13795b]">+ if saved then grant(player) end</p>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="text-[11px] text-[#6b6b73]">Sent to ShipLua for approval</span>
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

export function AgentCards() {
  return (
    <section className="mx-auto max-w-[1200px] px-4 py-24 sm:px-6 md:py-32">
      <h2 className="t-hero-2">Built for how you ship games</h2>
      <p className="t-lead mt-3 max-w-[48ch]">
        Your studio&rsquo;s tasks, releases and Guardian findings, available inside the coding agent
        you already use. Anything that changes work still waits for a person in ShipLua.
      </p>
      <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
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
          caption="Turn Guardian findings into reviewed fixes"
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
    </section>
  );
}
