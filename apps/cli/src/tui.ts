/**
 * How the agent looks in a terminal: the banner, the prompt box between two rules, the status
 * bar under it, and the credit warning. Pure functions that return text, so tests can read them.
 * Colours follow DESIGN.md (cobalt and soft blue, green for done, coral for warnings, no yellow);
 * they are off when NO_COLOR is set or the output is not a terminal.
 */

export interface Paint {
  accent(text: string): string;
  brand(text: string): string;
  ok(text: string): string;
  warn(text: string): string;
  danger(text: string): string;
  dim(text: string): string;
  strong(text: string): string;
  /** The grey block a sent message sits in. */
  user(text: string): string;
}

const rgb = (hex: string) => {
  const n = Number.parseInt(hex, 16);
  return `\x1b[38;2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}m`;
};
const wrap = (open: string) => (text: string) => `${open}${text}\x1b[0m`;
const plain = (text: string) => text;

export function makePaint(enabled: boolean): Paint {
  if (!enabled) {
    return {
      accent: plain,
      brand: plain,
      ok: plain,
      warn: plain,
      danger: plain,
      dim: plain,
      strong: plain,
      user: plain,
    };
  }
  return {
    accent: wrap(rgb('93a4f4')),
    brand: wrap(`\x1b[1m${rgb('7f9bff')}`),
    ok: wrap(rgb('4cb782')),
    warn: wrap(rgb('eb9f86')),
    danger: wrap(rgb('e5625e')),
    dim: wrap(rgb('71717a')),
    strong: wrap('\x1b[1m'),
    user: wrap('\x1b[48;5;236m\x1b[38;5;252m'),
  };
}

export function colourWanted(
  stream: { isTTY?: boolean },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return stream.isTTY === true && !env.NO_COLOR && env.TERM !== 'dumb';
}

/** Visible width: escape codes take no room. */
// eslint-disable-next-line no-control-regex -- matching terminal colour codes is the point
export const visible = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, '').length;

/**
 * Cuts a line to `width` visible characters (with "…"), keeping colour codes, so it never wraps:
 * a wrapped line throws off the relative cursor moves the prompt box and live area rely on.
 */
export function clip(text: string, width: number): string {
  if (visible(text) <= width) return text;
  let out = '';
  let shown = 0;
  // eslint-disable-next-line no-control-regex -- splitting on terminal colour codes
  for (const part of text.split(/(\x1b\[[0-9;]*m)/)) {
    if (part.startsWith('\x1b[')) {
      out += part;
      continue;
    }
    const room = Math.max(0, width - 1 - shown);
    const piece = part.slice(0, room);
    out += piece;
    shown += piece.length;
  }
  return `${out}…${text.includes('\x1b[') ? '\x1b[0m' : ''}`;
}

/**
 * Word-wraps each line to `width` visible columns. Wrapped lines keep the line's indent (and
 * line up after a "● ", "• " or "✻ " mark), so a long answer never falls back to column 0 and
 * loses the left margin. Colour codes take no room. A word longer than the line stays whole.
 */
export function wrapText(text: string, width: number): string {
  if (width < 10) return text;
  return text
    .split('\n')
    .map((line) => {
      if (visible(line) <= width) return line;
      // eslint-disable-next-line no-control-regex -- leading colour codes take no room
      const plainLine = line.replace(/\x1b\[[0-9;]*m/g, '');
      const lead = /^(\s*)((?:[●•✻·⎿>]|\d+\.)\s+)?/.exec(plainLine);
      const indent = ' '.repeat(
        Math.min(width - 10, (lead?.[1]?.length ?? 0) + (lead?.[2]?.length ?? 0)),
      );
      const words = line.split(/(?<=\S)(?= )/);
      const out: string[] = [];
      let current = '';
      for (const word of words) {
        const next = current + word;
        if (visible(next) <= width || visible(current.trim()) === 0) {
          current = next;
          continue;
        }
        out.push(current.trimEnd());
        current = indent + word.replace(/^ +/, '');
      }
      out.push(current);
      return out.join('\n');
    })
    .join('\n');
}

/** "claude-haiku-5-5" → "Haiku 5.5"; anything else is shown as it is. */
export function modelName(id: string | null | undefined): string {
  if (!id) return '';
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id);
  if (!match?.[1] || !match[2]) return id;
  const family = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  return `${family} ${match[2]}${match[3] ? `.${match[3]}` : ''}`;
}

export interface BannerInput {
  version: string;
  /** "Haiku 5.5 · Pro plan · 186 credits left", or why the agent can't run. */
  detail: string;
  cwd: string;
  home?: string;
}

export function banner(input: BannerInput, paint: Paint): string[] {
  const cwd =
    input.home && input.cwd.startsWith(input.home)
      ? `~${input.cwd.slice(input.home.length)}`
      : input.cwd;
  return [
    `${paint.brand('▟▀▙')}  ${paint.strong('shipLua')} ${paint.dim(`v${input.version}`)}`,
    `${paint.brand('▜▄▛')}  ${paint.accent(input.detail)}`,
    `     ${paint.dim(cwd)}`,
    '',
  ];
}

/**
 * What a hosted reply cost, in words: "used 2 credits · 198 left · 28 messages left this month".
 * Staff studios are not counted, so they read "not counted" and nothing else.
 */
export function usageParts(input: {
  counted: boolean;
  creditsUsed: number | null;
  creditsLeft: number | null;
  messagesLeft: number | null;
}): string[] {
  if (!input.counted) return ['not counted'];
  const n = (value: number) => value.toLocaleString('en-US');
  const parts: string[] = [];
  if (input.creditsLeft !== null) {
    const used = input.creditsUsed ?? 0;
    parts.push(
      `used ${n(used)} ${used === 1 ? 'credit' : 'credits'} · ${n(input.creditsLeft)} left`,
    );
  }
  if (input.messagesLeft !== null) {
    parts.push(
      `${n(input.messagesLeft)} ${input.messagesLeft === 1 ? 'message' : 'messages'} left this month`,
    );
  }
  return parts;
}

/** The banner's second line: model, plan and credits, or "Staff · not counted". */
export function bannerDetail(input: {
  mode: 'credits' | 'own';
  model: string;
  plan: string;
  creditsLeft: number;
  counted: boolean;
}): string {
  const parts =
    input.mode === 'own'
      ? [input.model || 'your own key', `${input.plan} plan`, 'your key, no credits']
      : input.counted
        ? [
            input.model,
            `${input.plan} plan`,
            `${input.creditsLeft.toLocaleString('en-US')} credits left`,
          ]
        : [input.model, 'Staff · not counted'];
  return parts.filter(Boolean).join(' · ');
}

export interface Watching {
  studios: number;
  games: number;
  /** People in the studio's games right now; null when Roblox could not be asked. */
  playing: number | null;
}

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function watchingText(watch: Watching | null): string {
  if (!watch) return '';
  const parts = [count(watch.studios, 'studio', 'studios'), count(watch.games, 'game', 'games')];
  if (watch.playing !== null) parts.push(`${watch.playing.toLocaleString('en-US')} playing`);
  return `Watching ${parts.join(' · ')}`;
}

/** The line under the prompt: the mode on the left, what shipLua watches on the right. */
export function statusBar(
  mode: string,
  watch: Watching | null,
  width: number,
  paint: Paint,
): string {
  const left = `⏵⏵ ${mode}`;
  const right = watchingText(watch);
  const gap = width - left.length - right.length - 2;
  if (!right) return ` ${paint.accent(left)}`;
  if (gap < 2) return ` ${paint.accent(left)}  ${paint.dim(right)}`;
  return ` ${paint.accent(left)}${' '.repeat(gap)}${paint.dim(right)}`;
}

export const rule = (width: number, paint: Paint) => paint.dim('─'.repeat(Math.max(10, width)));

/** Lines of the agent's own words: a dot on the first, then indented like the rest. */
export function answerLines(lines: string[], paint: Paint): string[] {
  return lines.map((line, index) =>
    index === 0 ? `${paint.strong('●')} ${line}` : line ? `  ${line}` : '',
  );
}

/**
 * The prompt box: a rule, the input line, a rule, the status bar. `promptTop` draws the top rule
 * and keeps free lines under the input line; `belowPrompt` draws the rule and status bar (or the
 * "/" menu between them) there and puts the cursor back on the input line. Only relative cursor
 * moves are used: saved positions go stale when a Windows console scrolls. After Enter,
 * `clearBelow` wipes them so they don't stay in the scrollback.
 */
/** Free lines kept under the input line: rule, up to MENU_ROWS menu rows, status bar. */
export const BELOW_ROWS = 10;

export function promptTop(width: number, paint: Paint): string {
  return `${rule(width, paint)}\r\n${'\r\n'.repeat(BELOW_ROWS)}\x1b[${BELOW_ROWS}A\r`;
}
export const clearBelow = '\r\x1b[J';

/** Draws lines under the input line and puts the cursor back at `column` (0-based). */
export function belowPrompt(lines: string[], column: number, width?: number): string {
  const shown = lines
    .slice(0, BELOW_ROWS)
    .map((line) => (width === undefined ? line : clip(line, width)));
  return `\r\n\x1b[J${shown.join('\r\n')}\x1b[${shown.length}A\x1b[${column + 1}G`;
}

export interface CreditState {
  available: number;
  spentThisPeriod: number;
  hardCap: number | null;
}

/** Below this many credits, or a tenth of the month's credits, shipLua says so. */
export const LOW_CREDITS = 25;

/** A warning when credits are low or the monthly cap is close; null when all is fine. */
export function creditWarning(credits: CreditState): string | null {
  const { available, spentThisPeriod, hardCap } = credits;
  if (available <= 0) {
    return 'You are out of shipLua credits for this month. Use your own key: shiplua ai use own';
  }
  if (hardCap !== null && hardCap > 0 && spentThisPeriod >= hardCap * 0.9) {
    return `You have used ${spentThisPeriod.toLocaleString('en-US')} of your ${hardCap.toLocaleString('en-US')} credit monthly cap.`;
  }
  const month = available + spentThisPeriod;
  if (available < LOW_CREDITS || (month > 0 && available / month <= 0.1)) {
    return `Running low: ${available.toLocaleString('en-US')} shipLua credits left this month.`;
  }
  return null;
}

/** Where a tool runs, as the live tool view names it. */
export type ToolSource = 'Studio' | 'Plugin' | 'shipLua';

/** The argument worth showing next to a tool's name: a path, a query or a summary. */
export function toolDetail(args: Record<string, unknown>): string {
  for (const key of ['path', 'scriptPath', 'file_path', 'query', 'summary', 'name', 'action']) {
    const value = args[key];
    if (typeof value === 'string' && value) return value.replace(/\s+/g, ' ').slice(0, 60);
  }
  for (const value of Object.values(args)) {
    if (
      typeof value === 'string' &&
      value &&
      value.length <= 60 &&
      !/^[0-9a-f-]{20,}$/i.test(value)
    ) {
      return value;
    }
  }
  return '';
}

/** "● script_read(ServerScriptService.Coins) · Studio": the mark is painted by the caller. */
export function toolStart(
  source: ToolSource,
  name: string,
  detail: string,
  paint: Paint,
  mark = paint.accent('●'),
): string {
  const shown = source === 'Studio' && name.startsWith('roblox_') ? name.slice(7) : name;
  return `${mark} ${paint.strong(shown)}${paint.dim(`(${detail})`)} ${paint.dim(`· ${source}`)}`;
}

/** "  ⎿  120 lines" when it worked, the message in coral when it did not. */
export function toolEnd(ok: boolean, text: string, paint: Paint): string | null {
  if (ok && !text) return null;
  return ok
    ? `  ${paint.dim(`⎿  ${text}`)}`
    : `  ${paint.dim('⎿')}  ${paint.danger(text.slice(0, 200))}`;
}

/** A sent message as it stays in the scrollback: a grey block, like other agent CLIs. */
export function userLine(text: string, width: number, paint: Paint): string {
  const body = `> ${text.replace(/\s+/g, ' ')}`;
  const room = Math.max(10, width - 2);
  const shown = body.length > room ? `${body.slice(0, room - 1)}…` : body;
  return paint.user(` ${shown}${' '.repeat(Math.max(0, room - shown.length))} `);
}

export const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

const MAX_DIFF_LINES = 80;

/** A staged change: header, coloured diff (or raw arguments), and its notes. */
export function previewLines(
  preview: {
    title: string;
    target: string;
    source: string;
    diff: string[];
    raw: string[];
    note: string | null;
  },
  paint: Paint,
): string[] {
  const out = [`${paint.accent('●')} ${paint.strong(preview.title)} ${paint.dim(preview.target)}`];
  const body = preview.diff.length > 0 ? preview.diff : preview.raw;
  for (const line of body.slice(0, MAX_DIFF_LINES)) {
    if (preview.diff.length === 0) out.push(`  ${paint.dim(line)}`);
    else if (line.startsWith('+ ')) out.push(paint.ok(line));
    else if (line.startsWith('- ')) out.push(paint.danger(line));
    else out.push(paint.dim(line));
  }
  if (body.length > MAX_DIFF_LINES) {
    out.push(paint.dim(`  … ${body.length - MAX_DIFF_LINES} more lines`));
  }
  if (preview.note) out.push(`  ${paint.warn('●')} ${preview.note}`);
  return out;
}

/** The keys under a proposed change; printed as its own (wrapped) line above the question. */
export function approvalHint(paint: Paint, undoable = true, parts = 0): string {
  const later = undoable ? '/undo reverts it later' : 'only Ctrl+Z in Studio undoes it';
  return paint.dim(
    [
      '[a] apply',
      '[s] skip',
      parts > 1 ? `[r] one edit at a time (${parts})` : '',
      parts > 0 ? '[e] edit first' : '',
      later,
    ]
      .filter(Boolean)
      .join(' · '),
  );
}

export function approvalQuestion(source: string, paint: Paint): string {
  const where =
    source === 'Studio' ? 'Studio' : source === 'Plugin' ? 'Studio (shipLua plugin)' : source;
  return `  ${paint.strong(`Apply to ${where}?`)} ${paint.dim('(a/s)')} `;
}

export type ReviewAnswer = 'apply' | 'skip' | 'edit' | 'review';

/** a / apply / y / yes → apply; e → edit; r → one at a time; anything else (Enter) skips. */
export function readDecision(answer: string, parts = 0): ReviewAnswer {
  const text = answer.trim();
  if (/^(a|apply|y|yes)$/i.test(text)) return 'apply';
  if (parts > 0 && /^(e|edit)$/i.test(text)) return 'edit';
  if (parts > 1 && /^(r|review)$/i.test(text)) return 'review';
  return 'skip';
}

export function partHint(paint: Paint): string {
  return paint.dim('[a] keep · [s] drop · [e] edit first · [A] keep the rest · [S] drop the rest');
}

export function partQuestion(index: number, count: number, paint: Paint): string {
  return `  ${paint.strong(`Keep edit ${index + 1} of ${count}?`)} ${paint.dim('(a/s/e/A/S)')} `;
}

export type PartAnswer = 'keep' | 'drop' | 'edit' | 'keep-rest' | 'drop-rest';

/** Case matters: A and S answer for every edit left. Like the main question, Enter drops. */
export function readPart(answer: string): PartAnswer {
  const text = answer.trim();
  if (text === 'A') return 'keep-rest';
  if (text === 'S') return 'drop-rest';
  if (/^(a|apply|keep|k|y|yes)$/i.test(text)) return 'keep';
  if (/^(e|edit)$/i.test(text)) return 'edit';
  return 'drop';
}

/** Rows of a streaming answer shown while it is written: the newest ones, indented like answers. */
export const STREAM_ROWS = 8;

export function streamPreview(text: string, width: number, paint: Paint): string[] {
  const lines = wrapText(text.replace(/\s+$/, ''), Math.max(10, width)).split('\n');
  const shown = lines.slice(-STREAM_ROWS);
  return shown.map((line, index) =>
    index === 0 && lines.length <= STREAM_ROWS ? `  ${paint.accent('●')} ${line}` : `    ${line}`,
  );
}
