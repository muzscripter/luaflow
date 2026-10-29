import { creditUsageWarning } from '@luaflow/contracts/credit-usage';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import type { AiModeDto } from '@luaflow/contracts';
import {
  creditsBackend,
  ownBackend,
  remoteTools,
  runAgent,
  statusLine,
  type Backend,
  type Message,
} from './chat.js';
import type { CliConfig } from './config.js';
import type { LocalTool } from './mcp-stdio.js';
import { say, warn } from './output.js';
import { RemoteError, type Remote } from './remote.js';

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
  const warning = creditUsageWarning(
    status.credits.available,
    status.credits.spentThisPeriod,
    status.credits.monthlyIncluded ?? 0,
  );
  if (warning) warn(warning);
  say(
    `AI mode: ${status.mode} · plan ${status.plan.name} · ${status.hostedModelName ?? status.hostedModel ?? 'own key'}`,
  );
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

/**
 * `shiplua chat [question]`: a terminal agent for the member's game. Runs on shipLua credits or
 * on their own key / AI CLI (shiplua ai use own|credits), and prints a status line after each
 * run. Out of credits, it offers to switch to the member's own key.
 */
export async function chatCommand(
  config: CliConfig,
  remote: Remote,
  bridge: ChatBridge,
  question: string | undefined,
  interactive = process.stdin.isTTY === true,
): Promise<number> {
  const status = await remote.aiStatus();
  const warning = creditUsageWarning(
    status.credits.available,
    status.credits.spentThisPeriod,
    status.credits.monthlyIncluded ?? 0,
  );
  if (warning) warn(warning);
  if (!status.access.allowed) {
    warn(status.access.reason ?? 'shiplua chat is not available on this plan.');
    return 1;
  }
  const pick = (mode: AiModeDto) =>
    mode === 'credits' ? { backend: creditsBackend(remote) } : ownBackend(config);
  const first = pick(status.mode);
  if ('cli' in first) return runOwnCli(first.cli, bridge);
  if ('error' in first) {
    warn(first.error);
    return 1;
  }
  let backend: Backend = first.backend;
  const localTools = await bridge.tools();
  const tools = [...localTools];
  try {
    tools.push(...remoteTools(remote, await remote.listTools(), localTools));
  } catch {
    warn('Studio data tools are unavailable right now; SDK and funnel tools still work.');
  }
  const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  const messages: Message[] = [];
  say(`${status.plan.name} · ${status.hostedModelName ?? status.hostedModel ?? config.model}`);
  say(`shipLua chat · ${backend.label} · ${tools.length} tools. Type /exit to leave.`);
  let next = question;
  for (;;) {
    if (!next) {
      if (!rl) return 0;
      next = (await rl.question('› ')).trim();
      if (!next) continue;
    }
    if (next === '/exit' || next === '/quit') break;
    // Where this run started: a failed run rolls back to here, so a half-finished tool
    // exchange (tool_use without its results) never reaches the next turn.
    const boundary = messages.length;
    messages.push({ role: 'user', content: [{ type: 'text', text: next }] });
    next = undefined;
    try {
      const run = await runAgent(
        backend,
        tools,
        messages,
        (text) => say(text),
        (name) => say(`  · ${name}`),
      );
      say(
        statusLine({
          label: backend.label,
          model: run.model,
          tokens: run.tokens,
          creditsLeft: run.creditsLeft,
        }),
      );
    } catch (error) {
      messages.length = boundary;
      const outOfCredits =
        error instanceof RemoteError &&
        error.code === 'plan_limit_reached' &&
        backend.mode === 'credits';
      warn(error instanceof Error ? error.message : String(error));
      if (!outOfCredits) {
        if (!rl) return 1;
        continue;
      }
      const answer = rl
        ? (await rl.question('Out of shipLua credits. Switch to your own key? [y/N] ')).trim()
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
    }
    if (!rl) break;
  }
  rl?.close();
  return 0;
}
