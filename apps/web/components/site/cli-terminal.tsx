'use client';

import { useEffect, useRef, useState } from 'react';

/*
 * Animated replay of `shiplua chat` 0.5.0 as the CLI draws it (apps/cli/src/tui.ts, slash.ts and
 * chat-command.ts): the banner, the prompt between two rules, the status bar, tool lines that spin
 * and then tick with their source (Studio, Plugin or shipLua), a Studio edit shown as a diff that
 * waits for [a] apply / [s] skip, the "/" menu under the prompt, and the dim usage line after each
 * reply. Keep it in step with the CLI; don't show things it does not do. Game and numbers are
 * examples.
 */

type Tone = 'dim' | 'accent' | 'brand' | 'strong' | 'ok' | 'danger';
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
    { text: 'v0.5.0', tone: 'dim' },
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
  { text: '  ' },
  { text: `Apply to ${where}?`, tone: 'strong' },
  { text: ' ' },
  { text: '[a]', tone: 'accent' },
  { text: ' apply  ' },
  { text: '[s] skip · /undo reverts it later', tone: 'dim' },
  { text: ' ' },
];

const say = (text: string, wait = 500): Step => ({ kind: 'line', line: [{ text }], wait });
const dim = (text: string, wait = 250): Step => ({
  kind: 'line',
  line: [{ text, tone: 'dim' }],
  wait,
});
const add = (text: string): Step => ({ kind: 'line', line: [{ text, tone: 'ok' }], wait: 90 });
const del = (text: string): Step => ({ kind: 'line', line: [{ text, tone: 'danger' }], wait: 90 });
const blank: Step = { kind: 'line', line: [], wait: 120 };

const SCRIPT: Step[] = [
  { kind: 'type', text: 'How did last week’s update do?' },
  {
    kind: 'tool',
    source: 'shipLua',
    name: 'get_release_impact',
    detail: 'Update 41',
    result: '',
  },
  say(
    'Update 41 lifted day 1 retention from 36.8% to 38.2%. Robux per daily player is up 11%, and the crash rate held at 0.3%.',
    600,
  ),
  dim('Haiku 5.5 · 1,240 tokens · 12 credits used · 174 left this month'),
  blank,
  { kind: 'type', text: 'Some players lose coins when they leave. Can you fix it?' },
  {
    kind: 'tool',
    source: 'Studio',
    name: 'script_read',
    detail: 'game.ServerScriptService.Coins',
    result: '1 local coins = 0',
  },
  say('Coins only save when the server shuts down. I added a save when a player leaves.', 600),
  {
    kind: 'line',
    line: [
      { text: '●', tone: 'accent' },
      { text: ' ' },
      { text: 'Edit', tone: 'strong' },
      { text: ' game.ServerScriptService.Coins', tone: 'dim' },
    ],
    wait: 350,
  },
  dim('  Players.PlayerRemoving:Connect(function(player)', 90),
  del('-   sessions[player] = nil'),
  add('+   saveCoins(player)'),
  add('+   sessions[player] = nil'),
  dim('  end)', 90),
  { kind: 'approve', where: 'Studio' },
  {
    kind: 'line',
    line: [{ text: '  ' }, { text: '✓', tone: 'ok' }, { text: ' applying' }],
    wait: 450,
  },
  dim(
    'Haiku 5.5 · 2,860 tokens · 21 credits used · 153 left this month · /undo reverts the last change',
  ),
  blank,
  { kind: 'type', text: '/cr' },
  dim('153 credits left · 33 used this month · cap 5,000 · resets 2026-12-01 · Pro plan', 300),
  blank,
];

const TYPE_MS = 18;
const SPIN_MS = 80;
const SPIN_TURNS = 9;
const END_PAUSE_MS = 3500;

/** "/cr" runs /credits: the line the transcript keeps is the full command. */
const submitted = (text: string) =>
  text.startsWith('/') ? (SLASH.find((c) => c.name.startsWith(text))?.name ?? text) : text;

const promptLine = (text: string): Line => [{ text: '> ', tone: 'dim' }, { text: submitted(text) }];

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

export function CliTerminal() {
  const [lines, setLines] = useState<Line[]>(BANNER);
  const [live, setLive] = useState<Line | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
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
    const push = (line: Line) => setLines((current) => [...current, line]);

    const run = (index: number) => {
      const step = SCRIPT[index];
      if (!step) {
        setBusy(false);
        later(END_PAUSE_MS, () => {
          setLines(BANNER);
          run(0);
        });
        return;
      }
      if (step.kind === 'line') {
        setBusy(true);
        later(step.wait, () => {
          push(step.line);
          run(index + 1);
        });
        return;
      }
      if (step.kind === 'tool') {
        setBusy(true);
        let turn = 0;
        const spin = () => {
          if (turn < SPIN_TURNS) {
            setLive(
              toolLine(
                { text: SPINNER[turn % SPINNER.length] ?? '●', tone: 'accent' },
                step,
                false,
              ),
            );
            turn += 1;
            later(SPIN_MS, spin);
            return;
          }
          setLive(null);
          push(toolLine({ text: '✓', tone: 'ok' }, step, true));
          run(index + 1);
        };
        later(200, spin);
        return;
      }
      if (step.kind === 'approve') {
        setBusy(true);
        setLive(question(step.where));
        later(1100, () => {
          setLive(null);
          push([...question(step.where), { text: 'a' }]);
          run(index + 1);
        });
        return;
      }
      setBusy(false);
      let n = 0;
      const tick = () => {
        n += 1;
        setTyped(step.text.slice(0, n));
        // The "/" menu gets a beat on each keystroke so it can be read narrowing.
        const pause = step.text.startsWith('/') ? 420 : TYPE_MS;
        if (n < step.text.length) later(pause, tick);
        else
          later(step.text.startsWith('/') ? 700 : 300, () => {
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
    if (frame.current) observer.observe(frame.current);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Keep the newest line in view, like a terminal.
  useEffect(() => {
    const el = screen.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, live, typed, busy]);

  return (
    <figure ref={frame} className="site-bezel mt-12 min-w-0">
      <div className="site-bezel-inner overflow-hidden">
        <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-2.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="size-2.5 rounded-full bg-white/15" />
          <span className="ml-3 font-mono text-2xs text-fg-4">shiplua chat</span>
        </div>
        <pre className="sr-only">{finalLines().map(lineText).join('\n')}</pre>
        <div
          ref={screen}
          aria-hidden
          className="h-[440px] overflow-hidden px-4 py-4 font-mono text-[12px] leading-[1.6] whitespace-pre-wrap text-fg sm:px-6 sm:text-[13px]"
        >
          {lines.map((line, index) => (
            <TermLine key={index} line={line} />
          ))}
          {live && <TermLine line={live} />}
          {!busy && <PromptBox typed={typed} />}
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-fg-3">
        Replay of <code className="font-mono">shiplua chat</code>. The game and numbers are
        examples.
      </figcaption>
    </figure>
  );
}

const lineText = (line: Line) => line.map((seg) => seg.text).join('');

const TONES: Record<Tone, string> = {
  dim: 'text-fg-4',
  accent: 'text-accent',
  brand: 'font-bold text-[#7f9bff]',
  strong: 'font-bold',
  ok: 'text-ok',
  danger: 'text-danger',
};

function TermLine({ line }: { line: Line }) {
  if (line.length === 0) return <div>&nbsp;</div>;
  return (
    <div>
      {line.map((seg, index) => (
        <span key={index} className={seg.tone ? TONES[seg.tone] : undefined}>
          {seg.text}
        </span>
      ))}
    </div>
  );
}

function PromptBox({ typed }: { typed: string }) {
  // While the line starts with "/", the CLI draws the command menu where the status bar was.
  const found = typed.startsWith('/')
    ? SLASH.filter((command) => command.name.startsWith(typed))
    : null;
  // Like the CLI: past MENU_ROWS, the last row says how many more there are.
  const more = found && found.length > MENU_ROWS ? found.length - MENU_ROWS + 1 : 0;
  const menu = found ? found.slice(0, more ? MENU_ROWS - 1 : MENU_ROWS) : null;
  return (
    <div>
      <div className="border-t border-fg-4/40" />
      <div className="py-0.5">
        <span className="text-fg-4">&gt; </span>
        {typed}
        <span className="ml-px inline-block h-[1.1em] w-[0.55em] translate-y-[0.2em] animate-pulse bg-fg/80" />
      </div>
      {menu ? (
        <div>
          {menu.map((command, index) => (
            <div key={command.name}>
              {'  '}
              <span className={index === 0 ? 'text-accent' : 'font-bold'}>
                {command.name.padEnd(11)}
              </span>{' '}
              <span className={index === 0 ? undefined : 'text-fg-4'}>{command.help}</span>
            </div>
          ))}
          {more > 0 && <div className="text-fg-4">{`  … ${more} more, keep typing`}</div>}
        </div>
      ) : (
        <>
          <div className="border-t border-fg-4/40" />
          <div className="flex flex-wrap justify-between gap-x-4 pt-0.5">
            <span className="text-accent">⏵⏵ shipLua credits · Haiku 5.5</span>
            <span className="text-fg-4">Watching 1 studio · 3 games · 1,284 playing</span>
          </div>
        </>
      )}
    </div>
  );
}
