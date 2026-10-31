import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { createInterface, type Interface } from 'node:readline/promises';
import type { AiModeDto, CliAiStatusDto } from '@luaflow/contracts';
import {
  creditsBackend,
  ownBackend,
  remoteTools,
  runAgent,
  messagesLeft,
  statusLine,
  Cancelled,
  type Backend,
  type Message,
} from './chat.js';
import type { CliConfig } from './config.js';
import type { LocalTool } from './mcp-stdio.js';
import { say, warn } from './output.js';
import { RemoteError, type Remote } from './remote.js';
import {
  banner,
  clearBelow,
  creditWarning,
  makePaint,
  modelName,
  promptBottom,
  promptTop,
  statusBar,
  type Paint,
  type Watching,
} from './tui.js';
import { offerUpdate } from './update-prompt.js';
import { CLI_VERSION } from './version.js';
import { watching } from './watch.js';

/** `shiplua ai`, `shiplua ai use own|credits`: the same setting as the dashboard toggle. */
export async function aiCommand(remote: Remote, sub?: string, arg?: string): Promise<number> {
  if (sub === 'use') {
    if (arg !== 'own' && arg !== 'credits') {
      warn('Use: shiplua ai use own | shiplua ai use credits');
      return 1;
    }
    const status = await remote.setAiMode(arg);
    say(`AI mode: ${status.mode === 'own' ? 'your own key or AI CLI' : 'shipLua credits'}.`);
    return 0;
  }
  const status = await remote.aiStatus();
  say(`AI mode: ${status.mode} · plan ${status.plan.name}`);
  say(
    `Credits: ${status.credits.available} left, ${status.credits.spentThisPeriod} spent this month${status.credits.hardCap === null ? '' : ` (cap ${status.credits.hardCap})`}, resets ${status.credits.periodEnd.slice(0, 10)}`,
  );
  say(status.access.allowed ? 'shiplua chat: available' : `shiplua chat: ${status.access.reason}`);
  return 0;
}

/** What chat needs from the Studio bridge: its tools, and to let go of the port. */
export interface ChatBridge {
  tools(): Promise<LocalTool[]>;
  release(): Promise<void>;
}

/** Hands the terminal to the member's own AI CLI, with shipLua tools offered over MCP. */
async function runOwnCli(cli: string, bridge: ChatBridge): Promise<number> {
  await bridge.release();
  say(`[own AI CLI · ${cli} · tokens counted by ${cli} · no credits used]`);
  say(`Add shipLua's tools there once: ${cli} mcp add shiplua -- shiplua mcp`);
  return new Promise((resolve) => {
    const child = spawn(cli, [], { stdio: 'inherit' });
    child.on('error', (error) => {
      warn(`${cli} could not start: ${error.message}`);
      resolve(1);
    });
    child.on('exit', (code) => resolve(code ?? 0));
  });
}

/** What the agent's terminal looks like; tests pass a plain one. */
export interface ChatView {
  /** Prompt box, status bar and colours: only in a real terminal. */
  fancy: boolean;
  /** Colours too (off with NO_COLOR). */
  colour?: boolean;
  width: () => number;
  /** The running CLI file, for the update prompt. */
  self?: string;
  /** The newest CLI version known, for the update prompt. */
  latest?: string;
}

const plainView: ChatView = { fancy: false, width: () => 80 };

/**
 * `shiplua chat [question]`: a terminal agent for the member's game. Runs on shipLua credits or
 * on their own key / AI CLI (shiplua ai use own|credits). In a terminal it shows a banner, a
 * prompt box with the mode and what shipLua watches under it, offers a new CLI version first,
 * and warns when credits run low. Ctrl+C stops a running reply; when idle it asks before
 * quitting. Out of credits, it offers to switch to the member's own key.
 */
export async function chatCommand(
  config: CliConfig,
  remote: Remote,
  bridge: ChatBridge,
  question: string | undefined,
  interactive = process.stdin.isTTY === true,
  view: ChatView = plainView,
): Promise<number> {
  const paint = makePaint(view.fancy && view.colour !== false);
  const status = await remote.aiStatus();
  const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  try {
    return await chatLoop({ config, remote, bridge, question, rl, view, paint, status });
  } finally {
    rl?.close();
  }
}

async function chatLoop(input: {
  config: CliConfig;
  remote: Remote;
  bridge: ChatBridge;
  question: string | undefined;
  rl: Interface | null;
  view: ChatView;
  paint: Paint;
  status: CliAiStatusDto;
}): Promise<number> {
  const { config, remote, bridge, rl, view, paint, status } = input;
  // Ctrl+C: stops the running reply; when idle, ends the open question (a plain question
  // then counts as "no"; at the prompt shipLua asks before quitting).
  let running: AbortController | null = null;
  let waiting: AbortController | null = null;
  rl?.on('SIGINT', () => {
    if (running) running.abort();
    else if (waiting) waiting.abort();
  });
  const ask = async (prompt: string, signal?: AbortSignal): Promise<string> => {
    if (!rl) return '';
    if (signal) return rl.question(prompt, { signal });
    waiting = new AbortController();
    try {
      return await rl.question(prompt, { signal: waiting.signal });
    } catch {
      say('');
      return '';
    } finally {
      waiting = null;
    }
  };
  const hostedModel = modelName(status.hostedModel);
  if (view.fancy) {
    const detail =
      status.mode === 'credits'
        ? [
            hostedModel,
            `${status.plan.name} plan`,
            `${status.credits.available.toLocaleString('en-US')} credits left`,
          ]
        : [
            modelName(config.model) || 'your own key',
            `${status.plan.name} plan`,
            'your key, no credits',
          ];
    for (const line of banner(
      {
        version: CLI_VERSION,
        detail: detail.filter(Boolean).join(' · '),
        cwd: process.cwd(),
        home: homedir(),
      },
      paint,
    )) {
      say(line);
    }
    if (rl && view.latest && view.self) {
      await offerUpdate({
        config,
        remote,
        latest: view.latest,
        self: view.self,
        ask: (q) => ask(q),
        say,
        paint,
      });
    }
  }
  if (!status.access.allowed) {
    warn(status.access.reason ?? 'shiplua chat is not available on this plan.');
    return 1;
  }
  const pick = (mode: AiModeDto) =>
    mode === 'credits' ? { backend: creditsBackend(remote) } : ownBackend(config);
  const first = pick(status.mode);
  if ('cli' in first) {
    rl?.close();
    return runOwnCli(first.cli, bridge);
  }
  if ('error' in first) {
    warn(first.error);
    return 1;
  }
  let backend: Backend = first.backend;
  // Credits left at the start and spent before this session, to tell when they run low.
  const credits = { ...status.credits };
  let warnedCredits = false;
  const checkCredits = (available: number | null) => {
    if (backend.mode !== 'credits' || available === null) return;
    credits.spentThisPeriod += Math.max(0, credits.available - available);
    credits.available = available;
    if (warnedCredits) return;
    const text = creditWarning(credits);
    if (!text) return;
    warnedCredits = true;
    say(`${paint.warn('●')} ${text}`);
  };
  checkCredits(credits.available);
  const localTools = await bridge.tools();
  const tools = [...localTools];
  try {
    tools.push(...remoteTools(remote, await remote.listTools(), localTools));
  } catch {
    warn('Studio data tools are unavailable right now; SDK and funnel tools still work.');
  }
  let watch: Watching | null = null;
  if (view.fancy) {
    void watching(remote).then((value) => {
      watch = value;
    });
    say(paint.dim(`${tools.length} tools ready · /exit to leave · Ctrl+C stops a reply\n`));
  } else {
    say(`shipLua chat · ${backend.label} · ${tools.length} tools. Type /exit to leave.`);
  }

  const modeText = () =>
    [
      backend.mode === 'credits' ? 'shipLua credits' : backend.label,
      backend.mode === 'credits' ? hostedModel : modelName(config.model),
    ]
      .filter(Boolean)
      .join(' · ');
  const readQuestion = async (): Promise<string | null> => {
    const width = view.width();
    if (view.fancy) process.stdout.write(promptTop(width, paint));
    waiting = new AbortController();
    try {
      const pending = ask(view.fancy ? `${paint.dim('>')} ` : '› ', waiting.signal);
      if (view.fancy) {
        process.stdout.write(
          promptBottom(width, statusBar(modeText(), watch, width, paint), paint),
        );
      }
      const text = await pending;
      if (view.fancy) process.stdout.write(clearBelow);
      return text;
    } catch {
      if (view.fancy) process.stdout.write(`\r${clearBelow}`);
      return null;
    } finally {
      waiting = null;
    }
  };

  const messages: Message[] = [];
  let next = input.question;
  for (;;) {
    if (!next) {
      if (!rl) return 0;
      const text = await readQuestion();
      if (text === null) {
        // Ctrl+C at the prompt: ask first, a second Ctrl+C quits.
        waiting = new AbortController();
        let answer: string;
        try {
          answer = await ask(`${paint.warn('^C')} Quit shipLua? (y/N) `, waiting.signal);
        } catch {
          answer = 'y';
          say('');
        } finally {
          waiting = null;
        }
        if (/^y(es)?$/i.test(answer.trim())) break;
        continue;
      }
      next = text.trim();
      if (!next) continue;
    }
    if (next === '/exit' || next === '/quit') break;
    // A question given on the command line was never typed at the prompt: show it once.
    if (view.fancy && next === input.question) say(`${paint.dim('>')} ${next}`);
    // Where this run started: a failed run rolls back to here, so a half-finished tool
    // exchange (tool_use without its results) never reaches the next turn.
    const boundary = messages.length;
    messages.push({ role: 'user', content: [{ type: 'text', text: next }] });
    next = undefined;
    running = new AbortController();
    const signal = running.signal;
    try {
      const run = await runAgent(
        backend,
        tools,
        messages,
        (text) => say(text),
        (name) => say(view.fancy ? `${paint.accent('●')} ${paint.dim(name)}` : `  · ${name}`),
        signal,
      );
      if (view.fancy) {
        const used =
          run.creditsLeft === null ? null : Math.max(0, credits.available - run.creditsLeft);
        say(
          paint.dim(
            [
              run.tierLabel ?? modelName(run.model),
              `${run.tokens.toLocaleString('en-US')} tokens`,
              ...(run.messagesLeft === null ? [] : [messagesLeft(run.messagesLeft)]),
              used === null || run.creditsLeft === null
                ? 'no credits used'
                : `${used.toLocaleString('en-US')} credits used · ${run.creditsLeft.toLocaleString('en-US')} left this month`,
            ].join(' · '),
          ),
        );
      } else {
        say(
          statusLine({
            label: backend.label,
            model: run.tierLabel ?? run.model,
            tokens: run.tokens,
            creditsLeft: run.creditsLeft,
            messagesLeft: run.messagesLeft,
          }),
        );
      }
      checkCredits(run.creditsLeft);
      if (view.fancy) say('');
    } catch (error) {
      messages.length = boundary;
      if (signal.aborted || error instanceof Cancelled) {
        say(
          `${paint.danger('^C')} Cancelled, nothing more runs. ${paint.dim('Anything it proposed still waits for your OK.')}`,
        );
        if (!rl) return 130;
        continue;
      }
      const outOfCredits =
        error instanceof RemoteError &&
        error.code === 'plan_limit_reached' &&
        backend.mode === 'credits';
      warn(error instanceof Error ? error.message : String(error));
      if (!outOfCredits) {
        if (!rl) return 1;
        continue;
      }
      running = null;
      const answer = rl
        ? (await ask('Out of shipLua credits. Switch to your own key? [y/N] ')).trim()
        : '';
      if (!/^y(es)?$/i.test(answer)) {
        say('Your own key works any time: shiplua ai use own');
        if (!rl) return 1;
        continue;
      }
      await remote.setAiMode('own');
      const own = pick('own');
      if (!('backend' in own)) {
        rl?.close();
        if ('cli' in own) return runOwnCli(own.cli, bridge);
        warn(own.error);
        return 1;
      }
      backend = own.backend;
      say('Switched to your own key. Ask again.');
    } finally {
      running = null;
    }
    if (!rl) break;
  }
  return 0;
}
