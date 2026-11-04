'use client';

import { Check, FlaskConical, RotateCcw, Star } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * Homepage demo of the Agents tab: Brain hands a goal to two teammates, they size and draft an A/B
 * test, a person accepts it, it runs, and the result comes back with a verdict. Tool names are the
 * real ones (message_agent, get_funnel, get_experiment_ideas, plan_experiment, propose_experiment,
 * get_experiment_results, draft_task). Results are frequentist (lift, 95% interval, p-value,
 * guardrails); the demo reads them at the planned end. Game and numbers are examples.
 */

type AgentId = 'brain' | 'analyst' | 'growth';

const AGENTS: { id: AgentId; name: string; role: string; tint: string }[] = [
  { id: 'brain', name: 'Brain', role: 'Plans goals, hands out work', tint: 'bg-brand/80' },
  { id: 'analyst', name: 'Analyst', role: 'Reads funnels and retention', tint: 'bg-ok/70' },
  { id: 'growth', name: 'Growth', role: 'Designs and sizes tests', tint: 'bg-accent/70' },
];

const STAGES = ['Goal', 'Found the drop', 'Sized a test', 'Approved', 'Running', 'Result'];

type Event =
  | { kind: 'you'; text: string; stage: number }
  | { kind: 'agent'; agent: AgentId; tools?: string[]; text: string; stage: number }
  | { kind: 'draft'; stage: number }
  | { kind: 'running'; stage: number }
  | { kind: 'result'; stage: number };

const SCRIPT: Event[] = [
  { kind: 'you', text: 'Get more new players to come back on day 2.', stage: 0 },
  {
    kind: 'agent',
    agent: 'brain',
    tools: ['message_agent → Analyst'],
    text: 'First I need to know where new players drop. Asking Analyst.',
    stage: 0,
  },
  {
    kind: 'agent',
    agent: 'analyst',
    tools: ['get_game_metrics', 'get_funnel'],
    text: 'Day 1 retention is 36.8%. 61% of new players never open the trading board, and the ones who do come back at twice the rate.',
    stage: 1,
  },
  {
    kind: 'agent',
    agent: 'brain',
    tools: ['message_agent → Growth'],
    text: 'Trading is the hook they miss. Growth, find a test for it.',
    stage: 1,
  },
  {
    kind: 'agent',
    agent: 'growth',
    tools: ['get_experiment_ideas', 'plan_experiment'],
    text: 'Best fit: prompt a first trade right after the first hatch. At about 4,100 new players a day, a 50/50 split needs 9 days to spot a 2-point lift.',
    stage: 2,
  },
  { kind: 'draft', stage: 2 },
  { kind: 'running', stage: 4 },
  { kind: 'result', stage: 5 },
  {
    kind: 'agent',
    agent: 'brain',
    tools: ['draft_task'],
    text: 'The prompt wins. I drafted a task to roll it out to everyone. It waits in Approvals.',
    stage: 5,
  },
];

const DRAFT_INDEX = SCRIPT.findIndex((e) => e.kind === 'draft');
const STEP_MS = 1300;
const RUN_DAYS = 9;

export function AgentsDemo() {
  const [shown, setShown] = useState(1);
  const [accepted, setAccepted] = useState(false);
  const [day, setDay] = useState(0);
  const [started, setStarted] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);

  const last = SCRIPT[shown - 1]!;
  const waitingForYou = shown - 1 === DRAFT_INDEX && !accepted;
  const done = shown === SCRIPT.length;
  const stage = accepted && last.kind === 'draft' ? 3 : last.stage;

  // Start when the frame scrolls into view; reduced motion shows the whole run at once.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAccepted(true);
      setDay(RUN_DAYS);
      setShown(SCRIPT.length);
      // Replay still works: it steps through the run when the visitor asks for it.
      setStarted(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setStarted(true);
      },
      { threshold: 0.35 },
    );
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  // Walk the script; stop at the draft until a person accepts it, and let the test run its days.
  useEffect(() => {
    if (!started || done || waitingForYou) return;
    if (last.kind === 'running' && day < RUN_DAYS) {
      const t = setTimeout(() => setDay((d) => d + 1), 380);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown((n) => n + 1), last.kind === 'draft' ? 700 : STEP_MS);
    return () => clearTimeout(t);
  }, [started, done, waitingForYou, last, day]);

  useEffect(() => {
    const el = feed.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [shown, accepted, day]);

  const replay = () => {
    setAccepted(false);
    setDay(0);
    setShown(1);
  };

  const working = new Set<AgentId>();
  const next = SCRIPT[shown];
  if (!done && !waitingForYou && next?.kind === 'agent') working.add(next.agent);

  return (
    <div ref={frame} className="site-bezel min-w-0">
      <div className="site-bezel-inner grid overflow-hidden md:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="hidden border-r border-white/10 p-3 md:block" aria-label="Agents">
          <p className="px-2 pb-2 text-2xs font-medium tracking-wide text-fg-4 uppercase">Agents</p>
          <ul className="space-y-1">
            {AGENTS.map((agent) => (
              <li
                key={agent.id}
                className={cn(
                  'rounded-lg px-2 py-2',
                  agent.id === 'brain' ? 'bg-white/[0.06]' : undefined,
                )}
              >
                <div className="flex items-center gap-2">
                  <Avatar agent={agent.id} />
                  <span className="text-[13px] text-fg">{agent.name}</span>
                  {agent.id === 'brain' ? (
                    <Star className="size-3 fill-current text-fg-3" aria-label="Starred" />
                  ) : null}
                  <span
                    className={cn(
                      'ml-auto size-1.5 rounded-full',
                      working.has(agent.id) ? 'animate-pulse bg-ok' : 'bg-white/15',
                    )}
                    aria-hidden
                  />
                </div>
                <p className="mt-1 truncate pl-7 text-2xs text-fg-4">{agent.role}</p>
              </li>
            ))}
          </ul>
        </aside>

        <div className="min-w-0">
          <ol
            className="flex gap-1 overflow-x-auto border-b border-white/10 px-4 py-3"
            aria-label="Progress"
          >
            {STAGES.map((label, index) => (
              <li
                key={label}
                aria-current={index === stage ? 'step' : undefined}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-2xs transition-colors',
                  index < stage && 'text-fg-2',
                  index === stage && 'bg-brand/15 text-fg',
                  index > stage && 'text-fg-4',
                )}
              >
                {index < stage ? (
                  <Check className="size-3 text-ok" aria-hidden />
                ) : (
                  <span className="tabular-nums">{index + 1}</span>
                )}
                {label}
              </li>
            ))}
          </ol>

          <div
            ref={feed}
            className="h-[460px] space-y-4 overflow-y-auto px-4 py-4 text-sm leading-6 sm:px-5"
            aria-live="polite"
          >
            {SCRIPT.slice(0, shown).map((event, index) => (
              <EventView
                key={index}
                event={event}
                accepted={accepted}
                onAccept={() => setAccepted(true)}
                day={day}
              />
            ))}
            {!done && !waitingForYou && next?.kind === 'agent' ? (
              <p className="flex items-center gap-2 text-xs text-fg-4">
                <Avatar agent={next.agent} />
                {AGENTS.find((a) => a.id === next.agent)?.name} is working…
              </p>
            ) : null}
            {done ? (
              <button
                type="button"
                onClick={replay}
                className="mx-auto flex min-h-9 items-center gap-1.5 rounded-md px-3 text-xs text-fg-3 hover:text-fg focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Replay
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function Avatar({ agent }: { agent: AgentId }) {
  const a = AGENTS.find((x) => x.id === agent)!;
  return (
    <span
      className={cn(
        'grid size-5 shrink-0 place-items-center rounded-md text-[10px] font-semibold text-white',
        a.tint,
      )}
      aria-hidden
    >
      {a.name[0]}
    </span>
  );
}

function ToolChip({ name }: { name: string }) {
  return (
    <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 font-mono text-2xs text-fg-2">
      {name}
    </span>
  );
}

function EventView({
  event,
  accepted,
  onAccept,
  day,
}: {
  event: Event;
  accepted: boolean;
  onAccept: () => void;
  day: number;
}) {
  switch (event.kind) {
    case 'you':
      return (
        <p className="ml-auto w-fit max-w-[85%] rounded-xl bg-white/[0.06] px-3 py-2 text-fg motion-safe:animate-fade-up">
          {event.text}
        </p>
      );
    case 'agent': {
      const agent = AGENTS.find((a) => a.id === event.agent)!;
      return (
        <div className="motion-safe:animate-fade-up">
          <p className="flex items-center gap-2 text-xs text-fg-3">
            <Avatar agent={event.agent} />
            <span className="text-fg-2">{agent.name}</span>
          </p>
          {event.tools?.length ? (
            <p className="mt-1.5 flex flex-wrap gap-1.5 pl-7">
              {event.tools.map((t) => (
                <ToolChip key={t} name={t} />
              ))}
            </p>
          ) : null}
          <p className="mt-1.5 max-w-[60ch] pl-7 text-fg-2">{event.text}</p>
        </div>
      );
    }
    case 'draft':
      return (
        <Card title="A/B test draft" tool="propose_experiment">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
            <Fact label="Change" value="Trade prompt after first hatch" wide />
            <Fact label="Split" value="50 / 50, new players" />
            <Fact label="Run time" value="9 days" />
            <Fact label="Goal" value="Day 1 retention" />
            <Fact label="Guardrails" value="Crash rate, session length" wide />
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {accepted ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-ok">
                <Check className="size-3.5" aria-hidden />
                You accepted the draft, then started it from Experiments. Agents can’t do either.
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onAccept}
                  className="min-h-9 rounded-md bg-brand px-3 text-xs font-medium text-white shadow-[0_0_0_4px_rgb(47_91_255/0.18)] hover:bg-brand-hover focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none motion-safe:animate-pulse"
                >
                  Accept draft
                </button>
                <span className="min-h-9 rounded-md px-3 text-xs leading-9 text-fg-4">Dismiss</span>
                <span className="text-2xs text-fg-4">Your turn: agents only draft.</span>
              </>
            )}
          </div>
        </Card>
      );
    case 'running': {
      const enrolled = Math.round((36_900 * day) / RUN_DAYS);
      return (
        <Card title="Running" tool="Experiments">
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-fg-2">
              Day <span className="tabular-nums text-fg">{day}</span> of {RUN_DAYS}
            </span>
            <span className="tabular-nums text-fg-3">
              {enrolled.toLocaleString('en-US')} players in the test
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-300"
              style={{ width: `${(day / RUN_DAYS) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-2xs text-fg-4">
            Decide at the planned end: stopping on an early win makes false wins likely.
          </p>
        </Card>
      );
    }
    case 'result':
      return (
        <Card title="Result" tool="get_experiment_results">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <Variant name="Control" value="36.9%" players="18,420" />
            <Variant name="Trade prompt" value="39.0%" players="18,480" best />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
            <Fact label="Lift" value="+2.1 pts" />
            <Fact label="95% interval" value="+1.2 to +3.0" />
            <Fact label="p-value" value="<0.001" />
            <Fact label="Guardrails" value="Both held" />
          </dl>
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-ok/10 px-2 py-1 text-xs text-ok">
            <Check className="size-3.5" aria-hidden />
            Verdict: Variant better
          </p>
        </Card>
      );
  }
}

function Card({ title, tool, children }: { title: string; tool: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 motion-safe:animate-fade-up">
      <p className="mb-2.5 flex items-center gap-2 text-xs">
        <FlaskConical className="size-3.5 text-accent" aria-hidden />
        <span className="font-medium text-fg">{title}</span>
        <span className="ml-auto font-mono text-2xs text-fg-4">{tool}</span>
      </p>
      {children}
    </div>
  );
}

function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={cn(wide && 'col-span-2')}>
      <dt className="text-fg-4">{label}</dt>
      <dd className="text-fg-2">{value}</dd>
    </div>
  );
}

function Variant({
  name,
  value,
  players,
  best,
}: {
  name: string;
  value: string;
  players: string;
  best?: boolean;
}) {
  return (
    <div className={cn('rounded-lg p-2.5', best ? 'bg-ok/10' : 'bg-white/[0.03]')}>
      <p className="text-fg-3">{name}</p>
      <p className={cn('mt-0.5 text-lg font-semibold tabular-nums', best ? 'text-ok' : 'text-fg')}>
        {value}
      </p>
      <p className="text-2xs text-fg-4">{players} players · day 1 retention</p>
    </div>
  );
}
