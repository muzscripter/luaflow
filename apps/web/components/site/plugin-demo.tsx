'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/cn';

/*
 * Interactive homepage demo of the shipLua Studio plugin (apps/studio-plugin, 0.13.0): a Studio
 * window with the script editor on the left and the shipLua panel docked on the right. The panel
 * copies the plugin: top bar (Agents · title · ⚙ · New), context line, welcome chips, the "/" menu,
 * tool chips with the plugin's real tool names, a change that waits for Apply and a confirm, the
 * funnel step review, and the Agents list. Visitors click through it; nothing is sent anywhere.
 * Keep it in step with the plugin and don't show what it does not do. Game and numbers are examples.
 */

type Severity = 'HIGH' | 'MEDIUM';
type FunnelStep = { name: string; where: string; keep: boolean };
type ChangeState = 'waiting' | 'confirm' | 'applied' | 'skipped';

type Msg =
  | { kind: 'you'; text: string }
  | { kind: 'agent'; text: string }
  | { kind: 'tool'; name: string; note: string; done: boolean }
  | { kind: 'findings'; items: { severity: Severity; title: string; where: string }[] }
  | { kind: 'chips'; items: { label: string; run: Scenario }[] }
  | { kind: 'change'; state: ChangeState }
  | { kind: 'funnel'; steps: FunnelStep[]; added: boolean }
  | { kind: 'step'; text: string; tone?: 'ok' | 'dim' };

type Scenario = 'check' | 'fix' | 'funnels' | 'abtest' | 'ask';
type View = 'chat' | 'agents';

type AgentRow = { name: string; color: string; doing: string; paused: boolean };

const GAME = 'Harbor Tycoon';

/** The plugin's "/" commands (ShipLua.server.luau), minus Settings and Help which open other pages. */
const COMMANDS: { name: string; detail: string; run: Scenario | 'agents' }[] = [
  { name: '/check', detail: 'Check this place for bugs that lose data or money', run: 'check' },
  { name: '/fix', detail: 'Fix a crash or metric drop shipLua measured', run: 'fix' },
  { name: '/funnels', detail: 'Set up funnels', run: 'funnels' },
  { name: '/abtest', detail: 'Draft an A/B test', run: 'abtest' },
  { name: '/ask', detail: 'Plan an update, read feedback, earn more', run: 'ask' },
  { name: '/agents', detail: 'Your AI tools and changes waiting for you', run: 'agents' },
];

const WELCOME_CHIPS: { label: string; run: Scenario }[] = [
  { label: 'Check this place', run: 'check' },
  { label: 'Set up funnels', run: 'funnels' },
  { label: 'Draft an A/B test', run: 'abtest' },
  { label: 'Ask about my game', run: 'ask' },
];

const START_AGENTS: AgentRow[] = [
  {
    name: 'Brain',
    color: 'bg-[#3b6cf6]',
    doing: 'Planning Update 42 with Builder and Economy',
    paused: false,
  },
  {
    name: 'Builder',
    color: 'bg-[#3fae7a]',
    doing: 'Editing ShopServer · waiting for your OK',
    paused: false,
  },
  {
    name: 'Economy',
    color: 'bg-[#e0896b]',
    doing: 'Checking gem prices against the playbook',
    paused: false,
  },
  { name: 'QA', color: 'bg-[#8a8a8a]', doing: 'Last ran 2 h ago', paused: true },
];

const CODE_BEFORE = [
  'local Decision = Enum.ProductPurchaseDecision',
  '',
  'local function processReceipt(receipt)',
  '  local player = getPlayer(receipt)',
  '  if not player then',
  '    return Decision.NotProcessedYet',
  '  end',
  '  task.spawn(grant, player, receipt)',
  '  task.spawn(save, player)',
  '  return Decision.PurchaseGranted',
  'end',
];

const CODE_AFTER = [
  'local Decision = Enum.ProductPurchaseDecision',
  '',
  'local function processReceipt(receipt)',
  '  local player = getPlayer(receipt)',
  '  if not player then',
  '    return Decision.NotProcessedYet',
  '  end',
  '  local ok = grant(player, receipt)',
  '    and save(player)',
  '  if not ok then',
  '    return Decision.NotProcessedYet',
  '  end',
  '  return Decision.PurchaseGranted',
  'end',
];

/** Lines of CODE_BEFORE the check flags, and lines of CODE_AFTER the fix adds (0-based). */
const FLAGGED = new Set([7, 8, 9]);
const ADDED = new Set([7, 8, 9, 10, 11]);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function PluginDemo() {
  const [view, setView] = useState<View>('chat');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [agents, setAgents] = useState<AgentRow[]>(START_AGENTS);
  const [confirmStop, setConfirmStop] = useState(false);
  const [code, setCode] = useState<'before' | 'flagged' | 'after'>('before');
  const run = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [msgs, busy]);

  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const push = (msg: Msg) => setMsgs((list) => [...list, msg]);
  /** Replace the last message of a kind, e.g. a tool chip that finishes. */
  const updateLast = (kind: Msg['kind'], next: (msg: Msg) => Msg) =>
    setMsgs((list) => {
      const index = list.map((m) => m.kind).lastIndexOf(kind);
      if (index < 0) return list;
      const copy = list.slice();
      copy[index] = next(copy[index]!);
      return copy;
    });

  const play = useCallback(async (scenario: Scenario, said?: string) => {
    const id = ++run.current;
    const alive = () => run.current === id;
    const wait = async (ms: number) => {
      await sleep(ms);
      return alive();
    };
    const tool = async (name: string, note: string, ms = 900) => {
      push({ kind: 'tool', name, note, done: false });
      if (!(await wait(ms))) return false;
      updateLast('tool', (m) => (m.kind === 'tool' ? { ...m, done: true } : m));
      return wait(250);
    };

    setView('chat');
    setBusy(true);
    setMsgs((list) => list.filter((m) => m.kind !== 'chips'));
    const label: Record<Scenario, string> = {
      check: 'Check this place',
      fix: 'Fix the purchase bug',
      funnels: 'Set up funnels',
      abtest: 'Draft an A/B test',
      ask: 'How did last week’s update do?',
    };
    push({ kind: 'you', text: said ?? label[scenario] });
    if (!(await wait(450))) return;

    if (scenario === 'check') {
      if (!(await tool('lint_place', 'ServerScriptService · 14 scripts', 1300))) return;
      setCode('flagged');
      push({
        kind: 'findings',
        items: [
          {
            severity: 'HIGH',
            title: 'A purchase is granted before the item and the save finish',
            where: 'PurchaseHandler · line 8',
          },
          {
            severity: 'MEDIUM',
            title: 'BuyEgg remote has no rate limit',
            where: 'ShopRemotes · BuyEgg',
          },
        ],
      });
      if (!(await wait(300))) return;
      push({ kind: 'chips', items: [{ label: 'Fix the purchase bug', run: 'fix' }] });
    }

    if (scenario === 'fix') {
      setCode((c) => (c === 'after' ? c : 'flagged'));
      if (!(await tool('read_source', 'PurchaseHandler', 700))) return;
      if (!(await tool('propose_changes', 'PurchaseHandler · 1 change', 900))) return;
      push({
        kind: 'agent',
        text: 'This grants the item and saves first, and only then returns PurchaseGranted. If either fails, Roblox retries the receipt later.',
      });
      if (!(await wait(250))) return;
      push({ kind: 'change', state: 'waiting' });
    }

    if (scenario === 'funnels') {
      if (!(await tool('plan_funnel_setup', 'Found 4 steps in your scripts', 1200))) return;
      push({
        kind: 'funnel',
        added: false,
        steps: [
          { name: 'Joined', where: 'PlayerAdded', keep: true },
          { name: 'Bought a first boat', where: 'ShopServer · BuyBoat', keep: true },
          { name: 'Finished a delivery', where: 'Deliveries · Complete', keep: true },
          { name: 'Opened settings', where: 'SettingsUI · Open', keep: false },
        ],
      });
    }

    if (scenario === 'abtest') {
      if (!(await tool('find_in_place', 'starter boat price', 800))) return;
      if (!(await tool('draft_ab_test', 'Starter boat · 2 variants', 1000))) return;
      push({
        kind: 'agent',
        text: 'Drafted a test: half of new players get the starter boat at 50 coins instead of 120. At your traffic it needs about 9 days. It waits on the dashboard for an owner to start it.',
      });
    }

    if (scenario === 'ask') {
      if (!(await tool('get_release_impact', 'Update 41 · 7 days', 1100))) return;
      push({
        kind: 'agent',
        text: 'Day 1 retention went from 36.8% to 38.2% after Update 41, and Robux per daily player is up 11%. Crash rate held at 0.3%.',
      });
      if (!(await wait(300))) return;
      push({
        kind: 'chips',
        items: [
          { label: 'Set up funnels', run: 'funnels' },
          { label: 'Check this place', run: 'check' },
        ],
      });
    }

    if (alive()) setBusy(false);
  }, []);

  const decideChange = async (next: ChangeState) => {
    updateLast('change', (m) => (m.kind === 'change' ? { ...m, state: next } : m));
    if (next === 'applied') {
      setCode('after');
      push({
        kind: 'step',
        text: 'Applied. Press Ctrl+Z to undo, then test the place before you publish.',
        tone: 'ok',
      });
      await sleep(300);
      push({
        kind: 'chips',
        items: [
          { label: 'Set up funnels', run: 'funnels' },
          { label: 'Draft an A/B test', run: 'abtest' },
        ],
      });
    }
    if (next === 'skipped') {
      push({ kind: 'step', text: 'Skipped. Nothing changed.', tone: 'dim' });
    }
  };

  const toggleStep = (index: number) =>
    updateLast('funnel', (m) =>
      m.kind === 'funnel' && !m.added
        ? { ...m, steps: m.steps.map((s, i) => (i === index ? { ...s, keep: !s.keep } : s)) }
        : m,
    );

  const addFunnel = async () => {
    const id = run.current;
    updateLast('funnel', (m) => (m.kind === 'funnel' ? { ...m, added: true } : m));
    setBusy(true);
    push({
      kind: 'tool',
      name: 'apply_funnel_setup',
      note: 'TrackFunnelStep · 1 undo step',
      done: false,
    });
    await sleep(900);
    if (run.current !== id) return;
    updateLast('tool', (m) => (m.kind === 'tool' ? { ...m, done: true } : m));
    push({
      kind: 'step',
      text: 'Added. Test the place, then save the steps on the dashboard.',
      tone: 'ok',
    });
    setBusy(false);
  };

  const reset = () => {
    run.current += 1;
    setMsgs([]);
    setBusy(false);
    setInput('');
    setCode('before');
    setView('chat');
  };

  const slash = input.startsWith('/')
    ? COMMANDS.filter((c) => c.name.startsWith(input.trim().toLowerCase()))
    : [];

  const runCommand = (command: (typeof COMMANDS)[number]) => {
    setInput('');
    if (command.run === 'agents') setView('agents');
    else void play(command.run);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    if (slash[0]) return runCommand(slash[0]);
    setInput('');
    const lower = text.toLowerCase();
    const scenario: Scenario = /fix/.test(lower)
      ? 'fix'
      : /check|bug|risk|script/.test(lower)
        ? 'check'
        : /funnel|quit|drop/.test(lower)
          ? 'funnels'
          : /test|price|a\/b/.test(lower)
            ? 'abtest'
            : 'ask';
    void play(scenario, text);
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') setInput('');
  };

  const waiting = agents.filter((a) => !a.paused && a.doing.includes('waiting')).length;
  const working = agents.filter((a) => !a.paused).length;
  const paused = agents.length - working;
  const lines = code === 'after' ? CODE_AFTER : CODE_BEFORE;

  return (
    <div className="site-bezel min-w-0">
      <div className="site-bezel-inner overflow-hidden bg-[#1e1e1e]">
        {/* Studio title bar */}
        <div
          className="flex items-center gap-2 border-b border-black/60 bg-[#2b2b2b] px-3 py-2"
          aria-hidden
        >
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="ml-2 truncate text-2xs text-[#a8a8a8]">Roblox Studio · {GAME}</span>
        </div>

        <div className="grid h-[460px] grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          {/* Script editor */}
          <div className="hidden min-w-0 flex-col border-r border-black/60 md:flex" aria-hidden>
            <div className="flex border-b border-black/60 bg-[#252525] text-2xs">
              <span className="border-r border-black/60 bg-[#1e1e1e] px-3 py-1.5 text-[#d4d4d4]">
                PurchaseHandler
              </span>
            </div>
            <pre className="min-h-0 flex-1 overflow-hidden py-2 font-mono text-[10.5px] leading-[1.7] text-[#d4d4d4]">
              {lines.map((line, index) => {
                const flagged = code === 'flagged' && FLAGGED.has(index);
                const added = code === 'after' && ADDED.has(index);
                return (
                  <div
                    key={`${code}-${index}`}
                    className={cn(
                      'flex transition-colors duration-500',
                      flagged && 'bg-[#5a1d1d]/70',
                      added && 'bg-[#1d4a2b]/70',
                    )}
                  >
                    <span className="w-8 shrink-0 pr-2 text-right text-[#6e6e6e] select-none">
                      {index + 1}
                    </span>
                    <span className="pr-3 whitespace-pre">{line}</span>
                  </div>
                );
              })}
            </pre>
          </div>

          {/* shipLua panel */}
          <div className="flex min-h-0 min-w-0 flex-col bg-[#2e2e2e] text-[#cccccc]">
            <div className="border-b border-black/50 bg-[#353535] px-2 py-1 text-center text-2xs text-[#a8a8a8]">
              shipLua v0.13.0
            </div>
            <div className="flex items-center gap-1.5 px-2 pt-2">
              <PanelButton
                primary={view === 'agents'}
                onClick={() => setView(view === 'agents' ? 'chat' : 'agents')}
              >
                {waiting > 0 ? `Agents ${waiting}` : 'Agents'}
              </PanelButton>
              <span className="min-w-0 flex-1 truncate px-1 text-[13px] font-medium text-[#e6e6e6]">
                {view === 'agents' ? 'Agents' : msgs.length ? 'Chat' : 'New chat'}
              </span>
              <span className="px-1 text-[13px] text-[#a8a8a8]" aria-hidden>
                ⚙
              </span>
              <PanelButton primary onClick={reset}>
                New
              </PanelButton>
            </div>
            <p className="truncate px-3 pt-1.5 pb-2 text-2xs text-[#9a9a9a]">
              <span className="text-[#3fae7a]">●</span> {GAME} · Harbor Games · you
            </p>

            <div
              ref={scroller}
              className="min-h-0 flex-1 space-y-2.5 overflow-y-auto border-t border-black/40 px-3 py-3 text-[12.5px] leading-[1.55]"
              aria-live="polite"
            >
              {view === 'agents' ? (
                <AgentsList
                  agents={agents}
                  working={working}
                  paused={paused}
                  confirmStop={confirmStop}
                  onToggle={(name) =>
                    setAgents((list) =>
                      list.map((a) => (a.name === name ? { ...a, paused: !a.paused } : a)),
                    )
                  }
                  onStop={() => setConfirmStop(true)}
                  onConfirmStop={(yes) => {
                    setConfirmStop(false);
                    if (yes) setAgents((list) => list.map((a) => ({ ...a, paused: true })));
                  }}
                />
              ) : msgs.length === 0 ? (
                <div className="space-y-2.5">
                  <p className="text-[#e6e6e6]">
                    Hi. I can check this place, fix what I find, and set up funnels and A/B tests.
                    What should we do?
                  </p>
                  <Chips items={WELCOME_CHIPS} disabled={busy} onPick={(s) => void play(s)} />
                </div>
              ) : (
                msgs.map((msg, index) => (
                  <MsgView
                    key={index}
                    msg={msg}
                    busy={busy}
                    onPick={(s) => void play(s)}
                    onDecide={(s) => void decideChange(s)}
                    onToggleStep={toggleStep}
                    onAddFunnel={() => void addFunnel()}
                  />
                ))
              )}
              {busy && view === 'chat' ? (
                <p className="flex items-center gap-2 text-2xs text-[#9a9a9a]">
                  <span className="inline-block size-2 animate-pulse rounded-full bg-[#3b6cf6]" />
                  Working…
                </p>
              ) : null}
            </div>

            {/* Input bar */}
            <form onSubmit={submit} className="relative border-t border-black/40 p-2">
              {slash.length > 0 ? (
                <ul
                  className="absolute right-2 bottom-full left-2 mb-1 overflow-hidden rounded-md border border-black/60 bg-[#3a3a3a] py-1 shadow-lg"
                  role="listbox"
                  aria-label="Commands"
                >
                  {slash.map((command) => (
                    <li key={command.name}>
                      <button
                        type="button"
                        onClick={() => runCommand(command)}
                        className="flex w-full items-baseline gap-2 px-2.5 py-1 text-left hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
                      >
                        <span className="font-mono text-[12px] text-[#e6e6e6]">{command.name}</span>
                        <span className="truncate text-2xs text-[#9a9a9a]">{command.detail}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="rounded-md border border-black/50 bg-[#262626] px-2.5 py-1.5 focus-within:border-[#3b6cf6]">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onKey}
                  disabled={busy}
                  aria-label="Message the shipLua demo"
                  placeholder="Ask shipLua, or type / for commands"
                  className="w-full bg-transparent text-[12.5px] text-[#e6e6e6] placeholder:text-[#8a8a8a] focus:outline-none disabled:opacity-60"
                />
                <div className="mt-1 text-2xs whitespace-pre text-[#7a7a7a]">
                  shipLua · / for commands
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

function PanelButton({
  children,
  primary,
  onClick,
  disabled,
  danger,
}: {
  children: ReactNode;
  primary?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'shrink-0 rounded px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#3b6cf6] focus-visible:outline-none disabled:opacity-50',
        primary
          ? 'bg-[#3b6cf6] text-white hover:bg-[#4a78f7]'
          : danger
            ? 'border border-[#5a2a2a] bg-[#262626] text-[#e07070] hover:bg-[#332424]'
            : 'border border-black/50 bg-[#262626] text-[#e6e6e6] hover:bg-[#333]',
      )}
    >
      {children}
    </button>
  );
}

function Chips({
  items,
  disabled,
  onPick,
}: {
  items: { label: string; run: Scenario }[];
  disabled?: boolean;
  onPick: (s: Scenario) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          disabled={disabled}
          onClick={() => onPick(item.run)}
          className="rounded-full border border-[#3b6cf6]/50 bg-[#3b6cf6]/10 px-2.5 py-1 text-[12px] text-[#dfe7ff] transition-colors hover:bg-[#3b6cf6]/25 focus-visible:ring-2 focus-visible:ring-[#3b6cf6] focus-visible:outline-none disabled:opacity-50"
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function MsgView({
  msg,
  busy,
  onPick,
  onDecide,
  onToggleStep,
  onAddFunnel,
}: {
  msg: Msg;
  busy: boolean;
  onPick: (s: Scenario) => void;
  onDecide: (s: ChangeState) => void;
  onToggleStep: (index: number) => void;
  onAddFunnel: () => void;
}) {
  switch (msg.kind) {
    case 'you':
      return (
        <p className="ml-auto w-fit max-w-[88%] rounded-lg bg-[#3d3d3d] px-2.5 py-1.5 text-[#f0f0f0]">
          {msg.text}
        </p>
      );
    case 'agent':
      return <p className="text-[#d8d8d8]">{msg.text}</p>;
    case 'tool':
      return (
        <p className="flex flex-wrap items-center gap-1.5 text-2xs text-[#9a9a9a]">
          <span className={msg.done ? 'text-[#3fae7a]' : 'animate-pulse text-[#3b6cf6]'}>
            {msg.done ? '✓' : '●'}
          </span>
          <span className="rounded border border-black/50 bg-[#262626] px-1.5 py-0.5 font-mono text-[#d8d8d8]">
            {msg.name}
          </span>
          {msg.note}
        </p>
      );
    case 'findings':
      return (
        <div className="space-y-1.5">
          <p className="text-[#e6e6e6]">What to fix. Most serious first.</p>
          {msg.items.map((item) => (
            <div
              key={item.title}
              className="rounded-md border border-black/50 bg-[#262626] px-2.5 py-2"
            >
              <span
                className={cn(
                  'mr-1.5 rounded px-1 py-px text-[10px] font-semibold',
                  item.severity === 'HIGH'
                    ? 'bg-[#5a1d1d] text-[#ff9c9c]'
                    : 'bg-[#4a3d17] text-[#f2cf72]',
                )}
              >
                {item.severity}
              </span>
              <span className="text-[#e6e6e6]">{item.title}</span>
              <p className="mt-0.5 text-2xs text-[#9a9a9a]">{item.where}</p>
            </div>
          ))}
        </div>
      );
    case 'chips':
      return <Chips items={msg.items} disabled={busy} onPick={onPick} />;
    case 'change':
      return (
        <div className="rounded-md border border-[#3b6cf6]/50 bg-[#3b6cf6]/10 px-2.5 py-2">
          <p className="text-[#e6e6e6]">
            <span className="font-mono text-[12px]">PurchaseHandler</span> · 1 change{' '}
            <span className="text-[#3fae7a]">+5</span> <span className="text-[#e07070]">−2</span>
          </p>
          {msg.state === 'waiting' ? (
            <>
              <p className="mt-1 text-2xs text-[#a8a8a8]">Purchase code always waits for you.</p>
              <div className="mt-2 flex gap-1.5">
                <PanelButton primary onClick={() => onDecide('confirm')}>
                  Apply…
                </PanelButton>
                <PanelButton onClick={() => onDecide('skipped')}>Skip</PanelButton>
              </div>
            </>
          ) : msg.state === 'confirm' ? (
            <>
              <p className="mt-1 text-2xs text-[#a8a8a8]">
                Apply 1 change to PurchaseHandler? It is one undo step.
              </p>
              <div className="mt-2 flex gap-1.5">
                <PanelButton primary onClick={() => onDecide('applied')}>
                  Apply
                </PanelButton>
                <PanelButton onClick={() => onDecide('waiting')}>Cancel</PanelButton>
              </div>
            </>
          ) : (
            <p className="mt-1 text-2xs text-[#a8a8a8]">
              {msg.state === 'applied' ? 'Applied' : 'Skipped'}
            </p>
          )}
        </div>
      );
    case 'funnel':
      return (
        <div className="space-y-1.5">
          <p className="text-[#e6e6e6]">Do these steps look right?</p>
          <p className="text-2xs text-[#9a9a9a]">
            Skip or keep any step. shipLua found where each happens in your scripts.
          </p>
          {msg.steps.map((step, index) => (
            <div
              key={step.name}
              className={cn(
                'flex items-center gap-2 rounded-md border border-black/50 bg-[#262626] px-2.5 py-1.5',
                !step.keep && 'opacity-55',
              )}
            >
              <span className="w-4 text-2xs text-[#7a7a7a]">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[#e6e6e6]">{step.name}</span>
                <span className="block truncate font-mono text-[10.5px] text-[#9a9a9a]">
                  {step.where}
                </span>
              </span>
              {!msg.added ? (
                <PanelButton onClick={() => onToggleStep(index)}>
                  {step.keep ? 'Skip' : 'Keep'}
                </PanelButton>
              ) : null}
            </div>
          ))}
          {!msg.added ? (
            <PanelButton
              primary
              disabled={busy || !msg.steps.some((s) => s.keep)}
              onClick={onAddFunnel}
            >
              Add funnel tracking
            </PanelButton>
          ) : null}
        </div>
      );
    case 'step':
      return (
        <p className={cn('text-2xs', msg.tone === 'ok' ? 'text-[#7fd4a4]' : 'text-[#9a9a9a]')}>
          {msg.tone === 'ok' ? '✓ ' : ''}
          {msg.text}
        </p>
      );
  }
}

function AgentsList({
  agents,
  working,
  paused,
  confirmStop,
  onToggle,
  onStop,
  onConfirmStop,
}: {
  agents: AgentRow[];
  working: number;
  paused: number;
  confirmStop: boolean;
  onToggle: (name: string) => void;
  onStop: () => void;
  onConfirmStop: (yes: boolean) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="flex items-baseline gap-2">
        <span className="font-medium text-[#e6e6e6]">Your agents</span>
        <span className="text-2xs text-[#9a9a9a]">
          {working} working · {paused} paused
        </span>
      </p>
      {agents.map((agent) => (
        <div
          key={agent.name}
          className="flex items-center gap-2 rounded-md border border-black/50 bg-[#262626] px-2 py-2"
        >
          <span
            className={cn(
              'grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white',
              agent.paused ? 'bg-[#5a5a5a]' : agent.color,
            )}
            aria-hidden
          >
            {agent.name.slice(0, agent.name === 'QA' ? 2 : 1)}
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={cn('block truncate', agent.paused ? 'text-[#9a9a9a]' : 'text-[#e6e6e6]')}
            >
              {agent.name}
            </span>
            <span className="block truncate text-2xs text-[#9a9a9a]">
              {agent.paused ? (
                'Paused'
              ) : (
                <>
                  <span className="text-[#3fae7a]">●</span> {agent.doing}
                </>
              )}
            </span>
          </span>
          <PanelButton onClick={() => onToggle(agent.name)}>
            {agent.paused ? 'Resume' : 'Pause'}
          </PanelButton>
        </div>
      ))}
      {confirmStop ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#5a2a2a] bg-[#332424] px-2.5 py-2">
          <span className="mr-auto text-2xs text-[#e6c4c4]">Pause every agent now?</span>
          <PanelButton danger onClick={() => onConfirmStop(true)}>
            Stop all
          </PanelButton>
          <PanelButton onClick={() => onConfirmStop(false)}>Cancel</PanelButton>
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-1">
          <PanelButton danger disabled={working === 0} onClick={onStop}>
            Stop all
          </PanelButton>
          <span className="text-2xs text-[#9a9a9a]">
            Same agents as the Agents page on shipLua.
          </span>
        </div>
      )}
    </div>
  );
}
