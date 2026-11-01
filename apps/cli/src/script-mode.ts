import { RemoteError } from './remote.js';

/**
 * `shiplua -p "question"` (or `shiplua chat -p`): one answer for scripts and CI. The answer is
 * the only thing on stdout (or one JSON object with --json); progress and notes go to stderr.
 * Changes that need a person's OK are never applied here: the model is told so and says what it
 * would change. Exit codes are stable so a script can branch on them.
 */

export const EXIT = {
  ok: 0,
  /** Anything else went wrong (network, provider, bad input). */
  failed: 1,
  /** Usage: no question given. */
  usage: 2,
  /** Out of credits, over the plan's message limit, or the plan has no hosted chat. */
  limit: 3,
  /** Signed out, or the token was refused. */
  auth: 4,
  /** Ctrl+C. */
  cancelled: 130,
} as const;

export interface ScriptOptions {
  json: boolean;
}

/** `-p "q"`, `--print "q"`, `--json` out of the argument list; the rest stays for the command. */
export function scriptArgs(args: string[]): {
  question: string | null;
  json: boolean;
  rest: string[];
} {
  const rest: string[] = [];
  let question: string | null = null;
  let json = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--json') json = true;
    else if (arg === '-p' || arg === '--print') {
      question = (args[i + 1] ?? '').trim();
      i += 1;
    } else if (arg.startsWith('--print=')) question = arg.slice(8).trim();
    else rest.push(arg);
  }
  return { question, json, rest };
}

export function exitCodeFor(error: unknown): number {
  if (error instanceof RemoteError) {
    if (error.status === 401) return EXIT.auth;
    if (error.code === 'plan_limit_reached' || error.status === 402) return EXIT.limit;
  }
  return EXIT.failed;
}

export interface ScriptAnswer {
  ok: boolean;
  answer: string;
  model: string | null;
  tokens: number;
  creditsUsed: number | null;
  creditsLeft: number | null;
  toolsUsed: string[];
  /** Changes the model wanted that need a person in a terminal; none were applied. */
  changesNotApplied: number;
  error: { code: string; message: string } | null;
}

export function scriptOutput(result: ScriptAnswer, options: ScriptOptions): string {
  if (options.json) return `${JSON.stringify(result)}\n`;
  return result.answer ? `${result.answer.trim()}\n` : '';
}

export function errorAnswer(error: unknown): ScriptAnswer['error'] {
  if (error instanceof RemoteError) return { code: error.code, message: error.message };
  return { code: 'failed', message: error instanceof Error ? error.message : String(error) };
}
