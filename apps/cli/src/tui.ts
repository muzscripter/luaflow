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

/**
 * The prompt box: a rule, the input line, a rule, the status bar. `promptTop` draws the top rule
 * and keeps two free lines under the input line; once readline has written its prompt,
 * `promptBottom` draws the rule and status bar there and puts the cursor back. After Enter,
 * `clearBelow` wipes them so they don't stay in the scrollback.
 */
export function promptTop(width: number, paint: Paint): string {
  return `${rule(width, paint)}\n\n\n\x1b[2A\r`;
}
export function promptBottom(width: number, status: string, paint: Paint): string {
  return `\x1b7\n${rule(width, paint)}\n${status}\x1b8`;
}
export const clearBelow = '\x1b[J';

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
