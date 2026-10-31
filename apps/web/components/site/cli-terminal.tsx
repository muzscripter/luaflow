'use client';

import { useEffect, useRef, useState } from 'react';

/*
 * Animated replay of `shiplua chat` as the CLI draws it today (apps/cli/src/tui.ts and
 * chat-command.ts): the banner, the prompt between two rules, the status bar, "● tool" lines and
 * the dim usage line after each reply. Keep it in step with the CLI; don't show things it does not
 * do yet (diffs with apply/undo, the "/" menu, live tool spinners). Game and numbers are examples.
 */

type Tone = 'dim' | 'accent' | 'brand' | 'strong';
type Seg = { text: string; tone?: Tone };
type Line = Seg[];

type Step = { kind: 'type'; text: string } | { kind: 'line'; line: Line; wait: number };

const BANNER: Line[] = [
  [
    { text: '▟▀▙', tone: 'brand' },
    { text: '  ' },
    { text: 'shipLua', tone: 'strong' },
    { text: ' ' },
    { text: 'v0.4.0', tone: 'dim' },
  ],
  [
    { text: '▜▄▛', tone: 'brand' },
    { text: '  ' },
    { text: 'Haiku 5.5 · Pro plan · 186 credits left', tone: 'accent' },
  ],
  [{ text: '     ~/games/harbor-tycoon', tone: 'dim' }],
  [],
];

const tool = (name: string): Step => ({
  kind: 'line',
  line: [
    { text: '● ', tone: 'accent' },
    { text: name, tone: 'dim' },
  ],
  wait: 700,
});
const say = (text: string, wait = 900): Step => ({ kind: 'line', line: [{ text }], wait });
const usage = (text: string): Step => ({ kind: 'line', line: [{ text, tone: 'dim' }], wait: 500 });
const blank: Step = { kind: 'line', line: [], wait: 200 };

const SCRIPT: Step[] = [
  { kind: 'type', text: 'How did last week’s update do?' },
  tool('get_release_impact'),
  say(
    'Update 41 lifted day 1 retention from 36.8% to 38.2%. Robux per daily player is up 11%, and the crash rate held at 0.3%.',
    1100,
  ),
  usage('Haiku 5.5 · 1,240 tokens · 12 credits used · 174 left this month'),
  blank,
  { kind: 'type', text: 'When should we ship the Halloween update?' },
  tool('get_update_timing'),
  tool('draft_event_plan'),
  say(
    'Players peak on Saturdays, so ship on Friday afternoon. I drafted a Halloween plan with three tasks. It waits in shipLua for your OK.',
    1100,
  ),
  usage('Haiku 5.5 · 2,860 tokens · 21 credits used · 153 left this month'),
  blank,
];

const TYPE_MS = 38;
const END_PAUSE_MS = 5000;

/** Every line the script writes, for reduced motion and screen readers. */
function finalLines(): Line[] {
  const lines = [...BANNER];
  for (const step of SCRIPT) {
    lines.push(
      step.kind === 'type' ? [{ text: '> ', tone: 'dim' }, { text: step.text }] : step.line,
    );
  }
  return lines;
}

export function CliTerminal() {
  const [lines, setLines] = useState<Line[]>(BANNER);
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
          setLines((current) => [...current, step.line]);
          run(index + 1);
        });
        return;
      }
      setBusy(false);
      let n = 0;
      const tick = () => {
        n += 1;
        setTyped(step.text.slice(0, n));
        if (n < step.text.length) later(TYPE_MS, tick);
        else
          later(600, () => {
            setTyped('');
            setLines((current) => [...current, [{ text: '> ', tone: 'dim' }, { text: step.text }]]);
            run(index + 1);
          });
      };
      later(900, tick);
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
  }, [lines, typed, busy]);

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
          className="h-[400px] overflow-hidden px-4 py-4 font-mono text-[12px] leading-[1.6] whitespace-pre-wrap text-fg sm:px-6 sm:text-[13px]"
        >
          {lines.map((line, index) => (
            <TermLine key={index} line={line} />
          ))}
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
  return (
    <div>
      <div className="border-t border-fg-4/40" />
      <div className="py-0.5">
        <span className="text-fg-4">&gt; </span>
        {typed}
        <span className="ml-px inline-block h-[1.1em] w-[0.55em] translate-y-[0.2em] animate-pulse bg-fg/80" />
      </div>
      <div className="border-t border-fg-4/40" />
      <div className="flex flex-wrap justify-between gap-x-4 pt-0.5">
        <span className="text-accent">⏵⏵ shipLua credits · Haiku 5.5</span>
        <span className="text-fg-4">Watching 1 studio · 3 games · 1,284 playing</span>
      </div>
    </div>
  );
}
