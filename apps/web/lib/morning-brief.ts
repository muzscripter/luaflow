import type {
  AgentBoardDto,
  InsightMetricDto,
  InsightSignalDto,
  InsightsOverviewDto,
} from '@luaflow/contracts';

/*
 * The Morning brief on Home: up to three plain lines per game, from numbers shipLua already has
 * (Roblox's weekly players, update signals, the Agents' board and Brain's nightly plan), plus
 * one "Do this today" step. Pure, so what it says is tested without a page. Nothing invented:
 * a line only appears when its source has something to say.
 */

export type BriefTone = 'good' | 'watch' | 'fix' | 'neutral';

export interface BriefLine {
  id: string;
  tone: BriefTone;
  text: string;
}

export interface BriefTodo {
  text: string;
  /** Who planned it: an Agent's name, or "Brain". */
  by: string;
}

export interface GameBrief {
  projectId: string;
  name: string;
  lines: BriefLine[];
  today: BriefTodo | null;
  isMock: boolean;
}

export interface BriefInput {
  projectId: string;
  name: string;
  overview: InsightsOverviewDto | null;
  signals: readonly InsightSignalDto[];
  board: AgentBoardDto | null;
  now: number;
}

const DAY = 86_400_000;
/** Moves under this are "steady" and not worth a line. */
const STEADY = 0.03;
const MAX_TEXT = 140;

const clip = (text: string) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT - 1).trimEnd()}…` : flat;
};

const pct = (change: number) => `${Math.round(Math.abs(change) * 100)}%`;

function metric(overview: InsightsOverviewDto | null, id: string): InsightMetricDto | undefined {
  return overview?.metrics.find((m) => m.metric === id);
}

/** "Players a day up 12% on last week", toned by which way is good. */
function playersLine(overview: InsightsOverviewDto | null): BriefLine | null {
  const dau = metric(overview, 'DailyActiveUsers');
  if (!dau || dau.change === null || dau.recent === null) return null;
  if (Math.abs(dau.change) < STEADY) {
    return { id: 'players', tone: 'neutral', text: 'Players a day are steady on last week.' };
  }
  const up = dau.change > 0;
  const good = up === (dau.better === 'higher');
  return {
    id: 'players',
    tone: good ? 'good' : 'watch',
    text: `Players a day ${up ? 'up' : 'down'} ${pct(dau.change)} on last week${dau.tentative ? ' (Roblox may still revise this)' : ''}.`,
  };
}

/** The worst thing that moved after an update, in the signal's own plain sentence. */
function updateLine(signals: readonly InsightSignalDto[]): BriefLine | null {
  const signal =
    signals.find((s) => s.level === 'warning' && s.row.verdict === 'worse') ??
    signals.find((s) => s.row.verdict === 'better');
  if (!signal) return null;
  const worse = signal.row.verdict === 'worse';
  return {
    id: `update:${signal.id}`,
    tone: worse ? 'fix' : 'good',
    text: clip(`After “${signal.release.name}”: ${signal.row.statement}`),
  };
}

/** What the Agents wrote on the board in the last day, or Brain's plan summary. */
function agentsLine(board: AgentBoardDto | null, now: number): BriefLine | null {
  if (!board) return null;
  const recent = board.items.filter(
    (item) => item.kind === 'FINDING' && now - Date.parse(item.createdAt) < DAY,
  );
  const first = recent[0];
  if (first) {
    const more = recent.length > 1 ? ` (+${recent.length - 1} more on the board)` : '';
    return {
      id: `board:${first.id}`,
      tone: 'neutral',
      text: clip(`Overnight, ${first.author} found: ${first.text}`) + more,
    };
  }
  const summary = board.plan?.summary?.trim();
  if (summary) return { id: 'plan', tone: 'neutral', text: clip(summary) };
  return null;
}

/** The first step of Brain's plan for today, if the plan is for today. */
function todayStep(board: AgentBoardDto | null, now: number): BriefTodo | null {
  const plan = board?.plan;
  if (!plan) return null;
  // A plan from more than a day ago is stale: don't present it as today's work.
  const day = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - DAY).toISOString().slice(0, 10);
  if (plan.day !== day && plan.day !== yesterday) return null;
  // Brain writes the plan at the end of the day: "tomorrow" is what needs to change next.
  const step = plan.tomorrow.find((s) => !s.done) ?? plan.today.find((s) => !s.done);
  if (!step) return null;
  return { text: clip(step.step), by: step.agentName || 'Brain' };
}

export function gameBrief(input: BriefInput): GameBrief {
  const lines = [
    playersLine(input.overview),
    updateLine(input.signals.filter((s) => s.project.id === input.projectId)),
    agentsLine(input.board, input.now),
  ].filter((line): line is BriefLine => line !== null);
  return {
    projectId: input.projectId,
    name: input.name,
    lines,
    today: todayStep(input.board, input.now),
    isMock: input.overview?.isMock ?? false,
  };
}

/** The single "Do this today" for the whole studio: a fix first, then any planned step. */
export function pickToday(briefs: readonly GameBrief[]): (BriefTodo & { game: GameBrief }) | null {
  const withStep = briefs.filter((b) => b.today);
  const urgent = withStep.find((b) => b.lines.some((l) => l.tone === 'fix')) ?? withStep[0];
  return urgent?.today ? { ...urgent.today, game: urgent } : null;
}

/** The prompt "Do this today" sends to Brain. Plain text the member sees in the chat. */
export function todayPrompt(todo: BriefTodo & { game: GameBrief }): string {
  return `For ${todo.game.name}, today's plan says: "${todo.text}". Help me do this now: the first concrete step, then what to check after.`;
}

/** "Good morning" before noon, and so on, in the member's own time zone. */
export function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 5) return 'Late night brief';
  if (hour < 12) return 'Morning brief';
  if (hour < 18) return 'Afternoon brief';
  return 'Evening brief';
}
