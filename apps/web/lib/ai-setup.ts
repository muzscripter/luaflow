import { isTransient } from './retry-policy';

/** The tools the setup steps offer. `cli` links Studio through the shipLua CLI; the rest use MCP. */
export type SetupToolId = 'cli' | 'claude' | 'codex' | 'cursor';

export const SETUP_TOOLS: {
  id: SetupToolId;
  name: string;
  blurb: string;
  logo: string | null;
  /** The mark is white or near-white, so it is inverted on the light theme. */
  paleLogo?: boolean;
}[] = [
  { id: 'cli', name: 'shipLua CLI', blurb: 'Studio and terminal', logo: null },
  {
    id: 'claude',
    name: 'Claude Code',
    blurb: 'Anthropic’s terminal agent',
    logo: '/logos/claude.svg',
  },
  {
    id: 'codex',
    name: 'Codex',
    blurb: 'OpenAI’s coding agent',
    logo: '/logos/openai.svg',
    paleLogo: true,
  },
  {
    id: 'cursor',
    name: 'Cursor',
    blurb: 'The AI code editor',
    logo: '/logos/cursor.svg',
    paleLogo: true,
  },
];

/** Stop watching for a first call after this long; the person can press “Check again”. */
export const WATCH_MS = 5 * 60_000;
const POLL_MS = 5_000;
/** Back off to this when the API says it is busy (429/503). */
const BUSY_POLL_MS = 15_000;
/** A call this much before the tool was picked still counts (calls are stored once a minute). */
const SLACK_MS = 60_000;

export type SetupStatus =
  { kind: 'connected'; at: string } | { kind: 'waiting' } | { kind: 'timeout' };

/** Connected once a call is seen since the person picked the tool; Waiting until the watch ends. */
export function setupStatus(lastSeen: string | null, startedAt: number, now: number): SetupStatus {
  if (lastSeen && Date.parse(lastSeen) >= startedAt - SLACK_MS) {
    return { kind: 'connected', at: lastSeen };
  }
  return now - startedAt >= WATCH_MS ? { kind: 'timeout' } : { kind: 'waiting' };
}

/** React Query `refetchInterval`: every few seconds while waiting, none once done or timed out. */
export function pollInterval(status: SetupStatus, error: unknown): number | false {
  if (status.kind !== 'waiting') return false;
  return isTransient(error) ? BUSY_POLL_MS : POLL_MS;
}

/** The newest ISO time in the list, or null. */
export function latestSeen(values: readonly (string | null)[]): string | null {
  const times = values.filter((v): v is string => v !== null).sort();
  return times.at(-1) ?? null;
}
