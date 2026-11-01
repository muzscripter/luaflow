'use client';

import { useEffect, useRef, useState } from 'react';

/*
 * Animated replay of `shiplua chat` 0.6.0 as the CLI draws it (apps/cli/src/tui.ts, render.ts,
 * screen.ts, slash.ts and chat-command.ts):
 * - the prompt box at the bottom (rule, "> " input, rule, status bar), with the "/" menu between
 *   the lower rule and the status bar and a "›" on the selected row;
 * - a sent message staying as a full-width grey bar;
 * - while a reply runs, a live area of a spinner line ("Working… (Ns · Ctrl+C stops)" or the
 *   running tool), the rule and the status bar;
 * - tool calls as "● name(args) · Source" with a "⎿  result" line under them;
 * - the agent's words after a white ●, diagnose_game's boxed "Number | Now | Bar | Gap" table,
 *   a Studio edit as a diff that waits for [a] apply / [s] skip;
 * - a blank line between blocks, and "✻ Worked for Ns · done … " after each reply.
 * Keep it in step with the CLI; don't show things it does not do. Game and numbers are examples.
 */

type Tone = 'dim' | 'accent' | 'brand' | 'strong' | 'ok' | 'danger' | 'warn' | 'user';
type Seg = { text: string; tone?: Tone };
type Line = Seg[];

type Source = 'Studio' | 'Plugin' | 'shipLua';
type Tool = { source: Source; name: string; detail: string; result: string };

type Step =
  | { kind: 'type'; text: string }
  | { kind: 'line'; line: Line; wait: number }
  | ({ kind: 'tool' } & Tool)
  | { kind: 'approve'; where: string }
  | { kind: 'done'; seconds: number; tail: string };

const BANNER: Line[] = [
  [
    { text: '▟▀▙', tone: 'brand' },
    { text: '  ' },
    { text: 'shipLua', tone: 'strong' },
    { text: ' ' },
    { text: 'v0.6.0', tone: 'dim' },
  ],
  [
    { text: '▜▄▛', tone: 'brand' },
    { text: '  ' },
    { text: 'Haiku 5.5 · Pro plan · 186 credits left', tone: 'accent' },
  ],
  [{ text: '     ~/games/harbor-tycoon', tone: 'dim' }],
  [],
  [{ text: '31 tools ready · / for commands · Ctrl+C stops a reply', tone: 'dim' }],
  [],
];

/** The "/" commands, as apps/cli/src/slash.ts lists them. */
const SLASH: { name: string; help: string }[] = [
  { name: '/model', help: 'Which model answers (by plan)' },
  { name: '/plan', help: 'Plan first, build after you OK it (on/off)' },
  { name: '/games', help: 'Your games, and pick the one to work on' },
  { name: '/features', help: 'What shipLua can do here, and what is locked' },
  { name: '/why', help: 'Ask why, like an analyst (with the numbers)' },
  { name: '/watch', help: 'What the status line watches' },
  { name: '/undo', help: 'Undo the last change you applied in Studio' },
  { name: '/resume', help: 'Pick up a past session' },
  { name: '/credits', help: 'Credits used and left this month' },
  { name: '/clear', help: 'Start a new conversation' },
  { name: '/help', help: 'All commands' },
  { name: '/exit', help: 'Leave shipLua' },
];
const MENU_ROWS = 8;

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

/** toolStart() in tui.ts: "● script_read(game.ServerScriptService.Coins) · Studio". */
const toolLine = (mark: Seg, tool: Tool): Line => [
  mark,
  { text: ' ' },
  { text: tool.name, tone: 'strong' },
  { text: `(${tool.detail}) · ${tool.source}`, tone: 'dim' },
];
/** toolEnd(): "  ⎿  1 local coins = 0". */
const toolResult = (text: string): Line => [{ text: `  ⎿  ${text}`, tone: 'dim' }];

const question = (where: string): Line => [
  { text: '  ' },
  { text: `Apply to ${where}?`, tone: 'strong' },
  { text: ' ' },
  { text: '[a]', tone: 'accent' },
  { text: ' apply  ' },
  { text: '[s] skip · /undo reverts it later', tone: 'dim' },
  { text: ' ' },
];

const line = (segs: Line, wait = 90): Step => ({ kind: 'line', line: segs, wait });
/** answerLines(): the agent's own words after a white dot. */
const answer = (segs: Line, wait = 500): Step =>
  line([{ text: '●', tone: 'strong' }, { text: ' ' }, ...segs], wait);
const blank: Step = line([], 60);

/** diagnose_game's table, laid out like tableLines() in render.ts, indented two columns. */
const W = [13, 5, 5, 13];
const border = (left: string, mid: string, right: string) =>
  line(
    [{ text: `  ${left}${W.map((w) => '─'.repeat(w + 2)).join(mid)}${right}`, tone: 'dim' }],
    60,
  );
const tableRow = (cells: [string, string, string, string], gapTone?: Tone): Step => {
  const head = gapTone === undefined;
  const sep: Seg = { text: ' │ ', tone: 'dim' };
  const cell = (i: number, right: boolean): Seg => {
    const text = cells[i] ?? '';
    const width = W[i] ?? 3;
    return {
      text: right ? text.padStart(width) : text.padEnd(width),
      ...(head ? { tone: 'strong' as const } : i === 3 ? { tone: gapTone } : {}),
    };
  };
  return line(
    [
      { text: '  ' },
      { text: '│ ', tone: 'dim' },
      cell(0, false),
      sep,
      cell(1, true),
      sep,
      cell(2, true),
      sep,
      cell(3, false),
      { text: ' │', tone: 'dim' },
    ],
    60,
  );
};

const SCRIPT: Step[] = [
  { kind: 'type', text: '/why players don’t come back after day 1' },
  {
    kind: 'tool',
    source: 'shipLua',
    name: 'diagnose_game',
    detail: 'players don’t come back after day 1',
    result: '',
  },
  border('┌', '┬', '┐'),
  tableRow(['Number', 'Now', 'Bar', 'Gap']),
  border('├', '┼', '┤'),
  tableRow(['D1 retention', '14.0%', '20.0%', '■■□□□ 30% off'], 'warn'),
  tableRow(['D7 retention', '6.5%', '8.0%', '■□□□□ 19% off'], 'warn'),
  tableRow(['Session (min)', '14.2', '12.0', 'meets it'], 'ok'),
  border('└', '┴', '┘'),
  blank,
  answer(
    [
      {
        text: 'Day 1 retention is 14.0% against a 20.0% bar: 6.0 points short, 30% below it. Sessions are long enough, so players are lost after their first visit, not during it.',
      },
    ],
    700,
  ),
  line(
    [
      { text: '  • ' },
      { text: 'Next:', tone: 'strong' },
      { text: ' an A/B test of a welcome-back gift, about ' },
      { text: '12 days', tone: 'strong' },
      { text: ' at your traffic.' },
    ],
    300,
  ),
  blank,
  { kind: 'done', seconds: 6, tail: '9 credits · 177 left' },
  { kind: 'type', text: 'fix the double coin reward' },
  answer([{ text: 'Fixing the double reward.' }], 500),
  blank,
  {
    kind: 'tool',
    source: 'Studio',
    name: 'script_read',
    detail: 'game.ServerScriptService.Coins',
    result: '1 local coins = 0',
  },
  line(
    [
      { text: '●', tone: 'accent' },
      { text: ' ' },
      { text: 'Edit', tone: 'strong' },
      { text: ' game.ServerScriptService.Coins', tone: 'dim' },
    ],
    350,
  ),
  line([{ text: '- coins += 2', tone: 'danger' }]),
  line([{ text: '+ coins += 1', tone: 'ok' }]),
  { kind: 'approve', where: 'Studio' },
  line([{ text: '  ' }, { text: '✓', tone: 'ok' }, { text: ' applying' }], 450),
  line(toolResult('Edited 1 script'), 350),
  blank,
  answer([
    { text: 'Done: coins now go up by ' },
    { text: '1', tone: 'strong' },
    { text: ' instead of 2.' },
  ]),
  blank,
  { kind: 'done', seconds: 4, tail: '5 credits · 172 left · /undo reverts the last change' },
];

const TYPE_MS = 18;
const MENU_KEY_MS = 420;
const SPIN_MS = 100;
const TOOL_SPIN_MS = 900;
const END_PAUSE_MS = 3500;

/** While the line is one word starting with "/", the CLI shows the command menu. */
const menuOpen = (typed: string) => typed.startsWith('/') && !typed.includes(' ');

/** userLine(): the sent message stays as a grey bar. */
const sentLine = (text: string): Line => [{ text: `> ${text}`, tone: 'user' }];

const DONE_AT = ['3:08 AM', '3:09 AM'];
const doneLine = (step: Extract<Step, { kind: 'done' }>, index: number): Line => [
  {
    text: `✻ Worked for ${step.seconds}s · done ${DONE_AT[index] ?? '3:09 AM'} · Haiku 5.5 · ${step.tail}`,
    tone: 'dim',
  },
];

/** Every line the script writes, for reduced motion and screen readers. */
function finalLines(): Line[] {
  const lines = [...BANNER];
  let done = 0;
  for (const step of SCRIPT) {
    if (step.kind === 'type') lines.push(sentLine(step.text), []);
    else if (step.kind === 'line') lines.push(step.line);
    else if (step.kind === 'tool') {
      lines.push(toolLine({ text: '●', tone: 'ok' }, step));
      if (step.result) lines.push(toolResult(step.result));
      lines.push([]);
    } else if (step.kind === 'approve') lines.push([...question(step.where), { text: 'a' }]);
    else lines.push(doneLine(step, done++), []);
  }
  return lines;
}

/** What sits at the bottom: the prompt box, the live area while a reply runs, or the question. */
type Mode = 'prompt' | 'working' | 'asking';

export function CliTerminal() {
  const [lines, setLines] = useState<Line[]>(BANNER);
  const [tool, setTool] = useState<Tool | null>(null);
  const [asking, setAsking] = useState<Line | null>(null);
  const [typed, setTyped] = useState('');
  const [mode, setMode] = useState<Mode>('prompt');
  const [frame, setFrame] = useState(0);
  const figure = useRef<HTMLElement>(null);
  const screen = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setLines(finalLines());
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let started = false;
    let done = 0;
    const later = (ms: number, fn: () => void) => {
      timer = setTimeout(fn, ms);
    };
    const push = (...next: Line[]) => setLines((current) => [...current, ...next]);

    const run = (index: number) => {
      const step = SCRIPT[index];
      if (!step) {
        setMode('prompt');
        later(END_PAUSE_MS, () => {
          done = 0;
          setLines(BANNER);
          run(0);
        });
        return;
      }
      if (step.kind === 'line') {
        setMode('working');
        later(step.wait, () => {
          push(step.line);
          run(index + 1);
        });
        return;
      }
      if (step.kind === 'tool') {
        setMode('working');
        setTool(step);
        later(TOOL_SPIN_MS, () => {
          setTool(null);
          push(
            toolLine({ text: '●', tone: 'ok' }, step),
            ...(step.result ? [toolResult(step.result)] : []),
            [],
          );
          run(index + 1);
        });
        return;
      }
      if (step.kind === 'approve') {
        // The CLI stops the live area while the person decides.
        setMode('asking');
        setAsking(question(step.where));
        later(1200, () => {
          setAsking(null);
          push([...question(step.where), { text: 'a' }]);
          run(index + 1);
        });
        return;
      }
      if (step.kind === 'done') {
        later(300, () => {
          push(doneLine(step, done++), []);
          run(index + 1);
        });
        return;
      }
      setMode('prompt');
      let n = 0;
      const tick = () => {
        n += 1;
        const now = step.text.slice(0, n);
        setTyped(now);
        // The "/" menu gets a beat on each keystroke so it can be read narrowing.
        if (n < step.text.length) later(menuOpen(now) ? MENU_KEY_MS : TYPE_MS, tick);
        else
          later(300, () => {
            setTyped('');
            push(sentLine(step.text), []);
            setFrame(0);
            run(index + 1);
          });
      };
      later(450, tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !started) {
          started = true;
          run(0);
        }
      },
      { threshold: 0.3 },
    );
    if (figure.current) observer.observe(figure.current);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // One ticker for the live area, like the CLI's 100 ms spinner.
  useEffect(() => {
    if (mode !== 'working') return;
    const id = setInterval(() => setFrame((f) => f + 1), SPIN_MS);
    return () => clearInterval(id);
  }, [mode]);

  // Keep the newest line in view, like a terminal.
  useEffect(() => {
    const el = screen.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, tool, asking, typed, mode]);

  const mark: Seg = { text: SPINNER[frame % SPINNER.length] ?? '·', tone: 'accent' };
  const seconds = Math.floor((frame * SPIN_MS) / 1000);
  const liveLine: Line = tool
    ? toolLine(mark, tool)
    : [
        mark,
        { text: ' ' },
        { text: 'Working…', tone: 'warn' },
        { text: ` (${seconds}s · Ctrl+C stops)`, tone: 'dim' },
      ];

  return (
    <figure ref={figure} className="site-bezel mt-12 min-w-0">
      <div className="site-bezel-inner overflow-hidden">
        <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-2.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="ml-3 font-mono text-2xs text-fg-4">shipLua CLI</span>
        </div>
        <pre className="sr-only">{finalLines().map(lineText).join('\n')}</pre>
        <div
          ref={screen}
          aria-hidden
          className="h-[460px] overflow-hidden px-4 py-4 font-mono text-[12px] leading-[1.6] whitespace-pre-wrap text-fg sm:px-6 sm:text-[13px]"
        >
          {lines.map((item, index) => (
            <TermLine key={index} line={item} />
          ))}
          {mode === 'asking' && asking && <TermLine line={asking} />}
          {mode === 'working' && (
            <>
              <TermLine line={liveLine} />
              <Rule />
              <StatusBar />
            </>
          )}
          {mode === 'prompt' && <PromptBox typed={typed} />}
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-fg-3">
        Replay of <code className="font-mono">shiplua chat</code>. The game and numbers are
        examples.
      </figcaption>
    </figure>
  );
}

const lineText = (item: Line) => item.map((seg) => seg.text).join('');

const TONES: Record<Tone, string> = {
  dim: 'text-fg-4',
  accent: 'text-accent',
  brand: 'font-bold text-[#7f9bff]',
  strong: 'font-bold',
  ok: 'text-ok',
  danger: 'text-danger',
  warn: 'text-warn',
  user: '',
};

function TermLine({ line: item }: { line: Line }) {
  if (item.length === 0) return <div>&nbsp;</div>;
  // A sent message: a grey bar across the whole terminal, like userLine().
  if (item[0]?.tone === 'user') {
    return (
      <div className="-mx-4 bg-[#303030] px-[calc(1rem+1ch)] text-[#d0d0d0] sm:-mx-6 sm:px-[calc(1.5rem+1ch)]">
        {item[0].text}
      </div>
    );
  }
  return (
    <div className="pl-[1ch]">
      {item.map((seg, index) => (
        <span key={index} className={seg.tone ? TONES[seg.tone] : undefined}>
          {seg.text}
        </span>
      ))}
    </div>
  );
}

/** Rules run the full width of the terminal; text keeps its one-column margin. */
const Rule = () => <div className="-mx-4 my-[0.3em] border-t border-fg-4/40 sm:-mx-6" />;

function StatusBar() {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 pl-[1ch]">
      <span className="text-accent">⏵⏵ shipLua credits · Haiku 5.5</span>
      <span className="text-fg-4">Watching 1 studio · 3 games · 1,284 playing</span>
    </div>
  );
}

function PromptBox({ typed }: { typed: string }) {
  // menuLines(): between the lower rule and the status bar, "›" on the first match.
  const found = menuOpen(typed) ? SLASH.filter((command) => command.name.startsWith(typed)) : [];
  const more = found.length > MENU_ROWS ? found.length - MENU_ROWS + 1 : 0;
  const menu = found.slice(0, more ? MENU_ROWS - 1 : MENU_ROWS);
  return (
    <div>
      <Rule />
      <div className="pl-[1ch]">
        <span className="text-fg-4">&gt; </span>
        {typed}
        <span className="ml-px inline-block h-[1.1em] w-[0.55em] translate-y-[0.2em] animate-pulse bg-fg/80" />
      </div>
      <Rule />
      {menu.map((command, index) =>
        index === 0 ? (
          <div key={command.name}>
            <span className="text-accent">› {command.name.padEnd(11)}</span> {command.help}
          </div>
        ) : (
          <div key={command.name}>
            {'  '}
            {command.name.padEnd(11)} <span className="text-fg-4">{command.help}</span>
          </div>
        ),
      )}
      {more > 0 && <div className="text-fg-4">{`  … ${more} more, keep typing`}</div>}
      <StatusBar />
    </div>
  );
}
