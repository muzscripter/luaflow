'use client';

import { useEffect, useRef, useState } from 'react';

/*
 * Animated replay of `shiplua chat` 0.6.0 as the CLI draws it (apps/cli/src/tui.ts, render.ts,
 * slash.ts and chat-command.ts): the banner, the prompt between two rules with the status bar under
 * it, the "/" menu between the rule and the status bar, a live area at the bottom while a reply
 * runs ("Working…" or the running tool), tool lines that tick with their source, the agent's words
 * after a blue dot, diagnose_game's boxed "Number | Now | Bar | Gap" table, a Studio edit shown as a
 * diff that waits for [a] apply / [s] skip, and the dim usage line after each reply. Keep it in step
 * with the CLI; don't show things it does not do. Game and numbers are examples.
 */

type Tone = 'dim' | 'accent' | 'brand' | 'strong' | 'ok' | 'danger' | 'warn';
type Seg = { text: string; tone?: Tone };
type Line = Seg[];

type Source = 'Studio' | 'Plugin' | 'shipLua';

type Step =
  | { kind: 'type'; text: string }
  | { kind: 'line'; line: Line; wait: number }
  | { kind: 'tool'; source: Source; name: string; detail: string; result: string }
  | { kind: 'approve'; where: string };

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

const toolLine = (mark: Seg, step: Extract<Step, { kind: 'tool' }>, done: boolean): Line => [
  mark,
  { text: ' ' },
  { text: step.source, tone: 'strong' },
  { text: ` ${step.name} ${step.detail}`, tone: 'dim' },
  ...(done && step.result ? [{ text: `  ${step.result}`, tone: 'dim' as const }] : []),
];

const question = (where: string): Line => [
  { text: ' ' },
  { text: `Apply to ${where}?`, tone: 'strong' },
  { text: ' ' },
  { text: '[a]', tone: 'accent' },
  { text: ' apply  ' },
  { text: '[s] skip · /undo reverts it later', tone: 'dim' },
  { text: ' ' },
];

const line = (segs: Line, wait = 90): Step => ({ kind: 'line', line: segs, wait });
/** The agent's own words: a blue dot on the first line, the rest indented under it. */
const answer = (segs: Line, wait = 500): Step =>
  line([{ text: '●', tone: 'accent' }, { text: ' ' }, ...segs], wait);
const dim = (text: string, wait = 250): Step => line([{ text, tone: 'dim' }], wait);
const blank: Step = line([], 120);

/** A row of diagnose_game's table, padded like tableLines() in apps/cli/src/render.ts. */
const W = [14, 5, 5, 13];
const pad = (text: string, width: number, right = false) =>
  right ? text.padStart(width) : text.padEnd(width);
const rule = (left: string, mid: string, right: string) =>
  line(
    [{ text: `  ${left}${W.map((w) => '─'.repeat(w + 2)).join(mid)}${right}`, tone: 'dim' }],
    70,
  );
const row = (cells: [string, string, string, string], gapTone?: Tone, head = false): Step => {
  const bar: Seg = { text: ' │ ', tone: 'dim' };
  const cell = (text: string, i: number, right: boolean): Seg => ({
    text: pad(text, W[i] ?? 3, right),
    ...(head ? { tone: 'strong' as const } : {}),
  });
  return line(
    [
      { text: '  ' },
      { text: '│ ', tone: 'dim' },
      cell(cells[0], 0, false),
      bar,
      cell(cells[1], 1, true),
      bar,
      cell(cells[2], 2, true),
      bar,
      head ? cell(cells[3], 3, false) : { text: pad(cells[3], W[3] ?? 3), tone: gapTone ?? 'dim' },
      { text: ' │', tone: 'dim' },
    ],
    70,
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
  rule('┌', '┬', '┐'),
  row(['Number', 'Now', 'Bar', 'Gap'], undefined, true),
  rule('├', '┼', '┤'),
  row(['D1 retention', '14.0%', '20.0%', '■■□□□ 30% off'], 'warn'),
  row(['D7 retention', '6.5%', '8.0%', '■□□□□ 19% off'], 'warn'),
  row(['Session (min)', '14.2', '12.0', 'meets it'], 'ok'),
  rule('└', '┴', '┘'),
  answer(
    [
      {
        text: 'Day 1 retention is 14.0% against a 20.0% bar: 6.0 points short, 30% below it. Sessions are long enough, so new players are lost after their first visit, not during it.',
      },
    ],
    600,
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
  dim(' Haiku 5.5 · 3,120 tokens · 9 credits used · 177 left this month'),
  blank,
  { kind: 'type', text: 'fix the double coin reward' },
  answer([{ text: 'Fixing the double reward.' }], 450),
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
  line([{ text: '   ⎿ Edited 1 script', tone: 'dim' }], 350),
  answer([
    { text: 'Done: coins now go up by ' },
    { text: '1', tone: 'strong' },
    { text: ' instead of 2.' },
  ]),
  dim(
    ' Haiku 5.5 · 2,940 tokens · 5 credits used · 172 left this month · /undo reverts the last change',
  ),
  blank,
];

const TYPE_MS = 18;
const MENU_KEY_MS = 420;
const SPIN_MS = 90;
const TOOL_SPIN_MS = 900;
const END_PAUSE_MS = 3500;

/** While the line is one word starting with "/", the CLI shows the command menu. */
const menuOpen = (typed: string) => typed.startsWith('/') && !typed.includes(' ');

const promptLine = (text: string): Line => [{ text: '> ', tone: 'dim' }, { text }];

/** Every line the script writes, for reduced motion and screen readers. */
function finalLines(): Line[] {
  const lines = [...BANNER];
  for (const step of SCRIPT) {
    if (step.kind === 'type') lines.push(promptLine(step.text));
    else if (step.kind === 'line') lines.push(step.line);
    else if (step.kind === 'tool') lines.push(toolLine({ text: '✓', tone: 'ok' }, step, true));
    else lines.push([...question(step.where), { text: 'a' }]);
  }
  return lines;
}

/** What sits at the bottom: the prompt box, the live area while a reply runs, or nothing. */
type Mode = 'prompt' | 'working' | 'asking';

export function CliTerminal() {
  const [lines, setLines] = useState<Line[]>(BANNER);
  const [tool, setTool] = useState<Extract<Step, { kind: 'tool' }> | null>(null);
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
    const later = (ms: number, fn: () => void) => {
      timer = setTimeout(fn, ms);
    };
    const push = (next: Line) => setLines((current) => [...current, next]);

    const run = (index: number) => {
      const step = SCRIPT[index];
      if (!step) {
        setMode('prompt');
        later(END_PAUSE_MS, () => {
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
          push(toolLine({ text: '✓', tone: 'ok' }, step, true));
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
            push(promptLine(step.text));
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

  // One spinner for the live area, like the CLI's ticker.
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
  const liveLine: Line = tool
    ? toolLine(mark, tool, false)
    : [mark, { text: ' ' }, { text: 'Working…  Ctrl+C stops', tone: 'dim' }];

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
};

function TermLine({ line: item }: { line: Line }) {
  if (item.length === 0) return <div>&nbsp;</div>;
  return (
    <div>
      {item.map((seg, index) => (
        <span key={index} className={seg.tone ? TONES[seg.tone] : undefined}>
          {seg.text}
        </span>
      ))}
    </div>
  );
}

const Rule = () => <div className="-mx-4 my-[0.3em] border-t border-fg-4/40 sm:-mx-6" />;

function StatusBar() {
  return (
    <div className="flex flex-wrap justify-between gap-x-4">
      <span className="text-accent">⏵⏵ shipLua credits · Haiku 5.5</span>
      <span className="text-fg-4">Watching 1 studio · 3 games · 1,284 playing</span>
    </div>
  );
}

function PromptBox({ typed }: { typed: string }) {
  // The "/" menu sits between the lower rule and the status bar, so the bar stays visible.
  const found = menuOpen(typed) ? SLASH.filter((command) => command.name.startsWith(typed)) : [];
  // Like the CLI: past MENU_ROWS, the last row says how many more there are.
  const more = found.length > MENU_ROWS ? found.length - MENU_ROWS + 1 : 0;
  const menu = found.slice(0, more ? MENU_ROWS - 1 : MENU_ROWS);
  return (
    <div>
      <Rule />
      <div>
        <span className="text-fg-4">&gt; </span>
        {typed}
        <span className="ml-px inline-block h-[1.1em] w-[0.55em] translate-y-[0.2em] animate-pulse bg-fg/80" />
      </div>
      <Rule />
      {menu.map((command, index) => (
        <div key={command.name}>
          {' '}
          <span className={index === 0 ? 'text-accent' : 'font-bold'}>
            {command.name.padEnd(11)}
          </span>{' '}
          <span className={index === 0 ? undefined : 'text-fg-4'}>{command.help}</span>
        </div>
      ))}
      {more > 0 && <div className="text-fg-4">{` … ${more} more, keep typing`}</div>}
      <StatusBar />
    </div>
  );
}
