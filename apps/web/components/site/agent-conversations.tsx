'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/*
 * Homepage demo of the three ways to talk to the shipLua agent. Each tab is a premade, scrollable
 * conversation (it opens at the latest message, so scroll up for the start). Tool names are the
 * real MCP tools; the game and numbers are examples, as the caption says.
 */

type Line =
  | { from: 'you'; text: string }
  | { from: 'agent'; text: string }
  | { from: 'tool'; name: string; note: string }
  | { from: 'approve'; text: string }
  | { from: 'usage'; text: string };

/** `terminal` tabs draw lines the way `shiplua chat` does (apps/cli/src/tui.ts). */
type Tab = {
  id: string;
  label: string;
  where: string;
  terminal?: boolean;
  /** Placeholder of the input bar the surface shows under the chat. */
  input?: string;
  /** The hint row inside the input bar, under the text (plugin 0.13.0: "shipLua  ·  / for commands"). */
  hint?: string;
  lines: Line[];
};

const TABS: Tab[] = [
  {
    id: 'cli',
    label: 'shiplua chat',
    where: 'Terminal · shipLua credits · Haiku 5.5',
    terminal: true,
    lines: [
      { from: 'you', text: 'How did last week’s update do?' },
      { from: 'tool', name: 'get_release_impact', note: '' },
      {
        from: 'agent',
        text: 'Day 1 retention went from 36.8% to 38.2% after Update 41. Robux per daily player is up 11%. Crash rate held at 0.3%.',
      },
      { from: 'usage', text: 'Haiku 5.5 · 1,240 tokens · 12 credits used · 174 left this month' },
      { from: 'you', text: 'Where do new players quit?' },
      { from: 'tool', name: 'get_funnel', note: '' },
      {
        from: 'agent',
        text: 'The biggest drop is between “Hatched a first pet” and “Joined a trade”: 58,100 to 22,900. Players who never open the trading board leave there. On mobile it is two menus deep.',
      },
      { from: 'usage', text: 'Haiku 5.5 · 1,910 tokens · 16 credits used · 158 left this month' },
      { from: 'you', text: 'Set up a test for a trade prompt after the first hatch.' },
      { from: 'tool', name: 'propose_experiment', note: '' },
      { from: 'tool', name: 'draft_task', note: '' },
      {
        from: 'agent',
        text: 'Drafted an A/B test with half of new players and a task to build it. Both wait in shipLua for your OK.',
      },
      { from: 'usage', text: 'Haiku 5.5 · 2,860 tokens · 21 credits used · 137 left this month' },
    ],
  },
  {
    id: 'plugin',
    label: 'Studio plugin',
    where: 'Roblox Studio · shipLua panel',
    input: 'Ask shipLua, or type / for commands',
    hint: 'shipLua  ·  / for commands',
    lines: [
      { from: 'you', text: 'Check the scripts I have open for anything risky.' },
      { from: 'tool', name: 'lint_place', note: 'ServerScriptService · 3 scripts' },
      {
        from: 'agent',
        text: 'PurchaseHandler returns PurchaseGranted before the grant and the save finish. If the server stops in between, a player pays and never gets the item. Data saves look fine.',
      },
      { from: 'you', text: 'Fix it.' },
      { from: 'tool', name: 'propose_changes', note: 'PurchaseHandler · 1 change' },
      {
        from: 'agent',
        text: 'The change grants the item, saves, and only then returns PurchaseGranted. It is one ChangeHistory step, so Ctrl+Z undoes it.',
      },
      {
        from: 'approve',
        text: 'Purchase code always waits for a person. Review the change, then Approve or Reject.',
      },
    ],
  },
  {
    id: 'mcp',
    label: 'Claude Code · Codex · Cursor',
    where: 'Your AI tool, through shipLua MCP',
    lines: [
      { from: 'you', text: 'Plan the Halloween event for Harbor Tycoon.' },
      { from: 'tool', name: 'get_game_metrics', note: 'Last 28 days' },
      { from: 'tool', name: 'get_update_timing', note: 'Best day to ship' },
      {
        from: 'agent',
        text: 'Players peak on Saturdays, so ship on a Friday. Last year’s event lifted daily players by about a fifth for two weeks.',
      },
      { from: 'tool', name: 'draft_event_plan', note: 'Halloween · 3 tasks' },
      {
        from: 'approve',
        text: 'The plan lands in shipLua as a draft with owners to assign. You approve it there.',
      },
    ],
  },
];

export function AgentConversations() {
  const [active, setActive] = useState(TABS[0]!.id);
  const tab = TABS.find((t) => t.id === active) ?? TABS[0]!;
  const scroller = useRef<HTMLDivElement>(null);

  // Open each conversation at its latest message; the reader scrolls up for the start.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active]);

  return (
    <div className="site-bezel min-w-0">
      <div className="site-bezel-inner overflow-hidden">
        <div
          role="tablist"
          aria-label="Ways to talk to the agent"
          className="flex gap-1 overflow-x-auto border-b border-white/10 p-2"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`agent-tab-${t.id}`}
              aria-selected={t.id === active}
              aria-controls="agent-panel"
              onClick={() => setActive(t.id)}
              className={cn(
                'shrink-0 rounded-md px-3 py-1.5 text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none',
                t.id === active ? 'bg-white/[0.08] text-fg' : 'text-fg-3 hover:text-fg',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="border-b border-white/10 px-5 py-2 text-2xs text-fg-3">{tab.where}</p>
        <div
          id="agent-panel"
          role="tabpanel"
          aria-labelledby={`agent-tab-${tab.id}`}
          ref={scroller}
          tabIndex={0}
          className={cn(
            'h-[340px] overflow-y-auto px-5 py-4 outline-none',
            tab.terminal
              ? 'space-y-1.5 font-mono text-[12.5px] leading-[1.6]'
              : 'space-y-3 text-sm leading-6',
          )}
        >
          {tab.lines.map((line, index) =>
            tab.terminal ? (
              <TermLine key={`${tab.id}-${index}`} line={line} />
            ) : (
              <ChatLine key={`${tab.id}-${index}`} line={line} />
            ),
          )}
        </div>
        {tab.input ? (
          <div className="border-t border-white/10 px-4 py-3" aria-hidden>
            <div className="rounded-lg bg-white/[0.04] px-3 py-2 text-xs text-fg-4 hairline">
              <div className="truncate">{tab.input}</div>
              {tab.hint ? (
                <div className="mt-1.5 truncate text-2xs whitespace-pre text-fg-4/80">
                  {tab.hint}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TermLine({ line }: { line: Line }) {
  switch (line.from) {
    case 'you':
      return (
        <p className="pt-2 text-fg first:pt-0">
          <span className="text-fg-4">&gt; </span>
          {line.text}
        </p>
      );
    case 'tool':
      return (
        <p>
          <span className="text-accent">● </span>
          <span className="text-fg-4">{line.name}</span>
        </p>
      );
    case 'usage':
      return <p className="text-fg-4">{line.text}</p>;
    default:
      return <p className="text-fg-2">{line.text}</p>;
  }
}

function ChatLine({ line }: { line: Line }) {
  switch (line.from) {
    case 'you':
      return (
        <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-white/[0.06] px-3 py-2 text-fg">
          {line.text}
        </p>
      );
    case 'agent':
      return <p className="max-w-[92%] text-fg-2">{line.text}</p>;
    case 'tool':
      return (
        <p className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
          <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-fg-2">
            {line.name}
          </span>
          {line.note}
        </p>
      );
    case 'approve':
      return (
        <p className="rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-[13px] text-fg">
          {line.text}
        </p>
      );
    case 'usage':
      return <p className="text-xs text-fg-4">{line.text}</p>;
  }
}
