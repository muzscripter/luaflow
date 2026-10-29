import type { ReactNode } from 'react';
import { TiltCard } from '@/components/site/fx/tilt-card';
import { cn } from '@/lib/cn';

/*
 * The coding agents shipLua works with (Claude Code, Codex, Cursor) as cards on their brand
 * colours, each with a small example of shipLua's MCP tools inside it. Used by the homepage
 * "Works with" section; the exact setup lines live in Settings > AI tools.
 * Cards tilt with the light TiltCard; the React Bits one repainted every frame and lagged.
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
    <TiltCard className="aspect-[7/10] w-full">
      <div className="absolute inset-0" style={{ background: surface }} />
      <div className="absolute inset-0 flex items-center justify-center px-7 pb-28">{children}</div>
      <div
        className={cn(
          'absolute inset-x-7 bottom-7',
          tone === 'light' ? 'text-white' : 'text-[#111113]',
        )}
      >
        <span className="flex items-center gap-2.5">
          {/* Brand marks from svgl; decorative next to the written name. */}
          <img loading="lazy" decoding="async" src={logo} alt="" className="size-6" />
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
    </TiltCard>
  );
}

function ClaudeTerminal() {
  return (
    <div className="w-full max-w-[290px] rounded-xl bg-[#2a120b]/80 p-4 font-mono text-[11px] leading-5 text-white/85 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.8)]">
      <p className="text-white/50">$ claude</p>
      <p className="mt-2">&gt; did Update 41 help retention?</p>
      <p className="mt-2 text-white/60">
        shiplua · get_release_impact <span className="text-[#7fdca4]">✓</span>
      </p>
      <p className="mt-2">D1 went 29.3% to 31.4% after it</p>
      <p>shipped. Timing, not proof of cause.</p>
    </div>
  );
}

function CodexDraft() {
  return (
    <div className="w-full max-w-[290px] rounded-xl bg-white p-4 text-[12px] text-[#111113] shadow-[0_24px_60px_-20px_rgb(0_0_0/0.6)]">
      <p className="font-semibold">Fix trade window on mobile</p>
      <p className="mt-1 text-[11px] text-[#6b6b73]">TradeUI.client.lua · draft task</p>
      <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-medium text-brand">
        <span aria-hidden className="size-1.5 rounded-full bg-brand" />
        From 14 player reports
      </span>
      <div className="mt-3 space-y-0.5 rounded-md bg-[#f5f5f6] p-2 font-mono text-[10px] leading-4">
        <p className="text-[#c0262d]">- frame.Size = UDim2.fromOffset(640, 420)</p>
        <p className="text-[#13795b]">+ frame.Size = UDim2.fromScale(0.9, 0.7)</p>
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
    ['bg-brand', 'Finish pet idle animations'],
    ['bg-accent', 'Wire the event shop UI'],
    ['bg-fg-4', 'Test the update on mobile'],
  ];
  return (
    <div className="w-full max-w-[290px] overflow-hidden rounded-xl bg-[#141416] text-[11px] shadow-[0_20px_50px_-20px_rgb(0_0_0/0.9)] ring-1 ring-white/10">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 text-white/60">
        <span className="size-2 rounded-full bg-white/20" />
        Update 42 · my tasks
      </div>
      <div className="space-y-2 p-3">
        <p className="font-mono text-white/60">
          shiplua · list_tasks <span className="text-[#7fdca4]">✓</span>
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

/** Claude Code, Codex and Cursor on their brand colours. */
export function AgentCardGrid({ className }: { className?: string }) {
  return (
    <div className={cn('site-stagger grid grid-cols-1 gap-6 md:grid-cols-3', className)}>
      <AgentCard
        logo="/logos/claude.svg"
        name="Claude Code"
        caption="Ask how an update did, from the terminal"
        surface="radial-gradient(120% 90% at 30% 10%, #e08a6b, #c96a4f 45%, #8e3f2c)"
      >
        <ClaudeTerminal />
      </AgentCard>
      <AgentCard
        logo="/logos/openai.svg"
        name="Codex"
        caption="Turn player reports into drafted tasks"
        surface="radial-gradient(90% 80% at 20% 20%, #8fa8ff, transparent 60%), radial-gradient(90% 80% at 80% 80%, #9b6bff, transparent 60%), #3b4cc0"
      >
        <CodexDraft />
      </AgentCard>
      <AgentCard
        logo="/logos/cursor.svg"
        name="Cursor"
        caption="Your update's tasks next to the code"
        surface="radial-gradient(100% 80% at 50% 0%, #3a3a40, #1a1a1d 60%, #0e0e10)"
      >
        <CursorPanel />
      </AgentCard>
    </div>
  );
}
