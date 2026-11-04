import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { lineDiff } from './edits.js';
import { PROTOCOL_VERSIONS, ToolError, type LocalTool } from './mcp-stdio.js';
import { CLI_VERSION } from './version.js';
import type { PartChoice, Staged } from './staging.js';

/**
 * A client for Roblox's own Studio MCP server (built into Studio, stdio only, one local
 * process). When it is there, shipLua chat uses it for Studio reads and edits; the shipLua
 * plugin bridge is the fallback. Studio MCP has no approval step of its own, so its write tools
 * reach the model only through the terminal's apply/skip review, and tools that run code, insert
 * assets or drive input are never offered.
 *
 * In doc 06 (create.roblox.com/docs/studio/mcp): stdio transport, `mcp.bat` on Windows and
 * `StudioMCP` on macOS, the tool names, and that every call takes `studio_id`.
 * Unverified (from the Roblox page, not checked on a real install): the full paths
 * `%LOCALAPPDATA%\Roblox\mcp.bat` run with `cmd.exe /c` and
 * `/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP`, and the argument names of
 * `multi_edit`. So its diff and undo read the edit pairs from whatever keys look like old/new
 * text, and fall back to the raw arguments (and Ctrl+Z in Studio) when they can't be found, and
 * a text answer that reads like a failure counts as one.
 */

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/** Where Studio MCP lives on this computer, or null when it is not installed here. */
export function studioMcpCommand(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: (path: string) => boolean = existsSync,
): { command: string; args: string[] } | null {
  const custom = env.SHIPLUA_STUDIO_MCP?.trim();
  if (custom === 'off') return null;
  if (custom) return { command: custom, args: [] };
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA;
    if (!local) return null;
    const bat = join(local, 'Roblox', 'mcp.bat');
    return exists(bat) ? { command: 'cmd.exe', args: ['/c', bat] } : null;
  }
  if (platform === 'darwin') {
    const bin = '/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP';
    return exists(bin) ? { command: bin, args: [] } : null;
  }
  return null;
}

type Spawn = (command: string, args: string[]) => ChildProcessWithoutNullStreams;

/** Newline-delimited JSON-RPC 2.0 over a child process's stdin/stdout. */
export class StdioMcpClient {
  private child: ChildProcessWithoutNullStreams | null = null;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }
  >();

  constructor(
    private readonly command: string,
    private readonly args: string[],
    private readonly spawner: Spawn = (command, args) =>
      spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }),
  ) {}

  async start(timeoutMs = 15_000): Promise<void> {
    const child = this.spawner(this.command, this.args);
    this.child = child;
    child.on('error', (error) => this.failAll(new ToolError(`Studio MCP: ${error.message}`)));
    child.on('exit', () => this.failAll(new ToolError('Studio MCP stopped.')));
    child.stderr.resume();
    createInterface({ input: child.stdout }).on('line', (line) => this.onLine(line));
    await this.request(
      'initialize',
      {
        protocolVersion: PROTOCOL_VERSIONS[0],
        capabilities: {},
        clientInfo: { name: 'shiplua-cli', version: CLI_VERSION },
      },
      timeoutMs,
    );
    this.notify('notifications/initialized');
  }

  /** Whether the Studio MCP process is still running. */
  get running(): boolean {
    return this.child !== null;
  }

  private onLine(line: string): void {
    let message: { id?: unknown; result?: unknown; error?: { message?: string } };
    try {
      message = JSON.parse(line) as typeof message;
    } catch {
      return;
    }
    if (typeof message.id !== 'number') return;
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new ToolError(message.error.message ?? 'Studio MCP failed.'));
    else entry.resolve(message.result);
  }

  private failAll(error: Error): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(error);
      this.pending.delete(id);
    }
    this.child = null;
  }

  private write(message: Record<string, unknown>): void {
    if (!this.child) throw new ToolError('Studio MCP is not running. Open Roblox Studio.');
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  private notify(method: string): void {
    this.write({ method });
  }

  request(method: string, params: Record<string, unknown>, timeoutMs = 60_000): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new ToolError(`Studio MCP did not answer ${method} in time.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.write({ id, method, params });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new ToolError(String(error)));
      }
    });
  }

  async listTools(): Promise<McpToolInfo[]> {
    const result = (await this.request('tools/list', {})) as { tools?: McpToolInfo[] };
    return Array.isArray(result?.tools) ? result.tools : [];
  }

  /** A tool's text output; a tool error becomes a ToolError the model reads. */
  async call(name: string, args: Record<string, unknown>): Promise<string> {
    const result = (await this.request('tools/call', { name, arguments: args }, 120_000)) as {
      isError?: boolean;
      content?: { type?: string; text?: string }[];
      structuredContent?: unknown;
    };
    const text = (result?.content ?? [])
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n');
    if (result?.isError) throw new ToolError(text || `Studio MCP refused ${name}.`);
    if (text) return text;
    return result?.structuredContent === undefined ? '' : JSON.stringify(result.structuredContent);
  }

  close(): void {
    this.child?.kill();
    this.child = null;
  }
}

/** Read tools passed straight through. */
const READ_TOOLS = new Set([
  'list_roblox_studios',
  'get_studio_state',
  'script_read',
  'script_search',
  'script_grep',
  'search_game_tree',
  'inspect_instance',
  'get_console_output',
]);
/** Write tools offered only behind the terminal review. Everything else is never offered. */
const REVIEWED_TOOLS = new Set(['multi_edit', 'start_stop_play']);

export const STUDIO_MCP_PREFIX = 'roblox_';

export interface EditPair {
  old: string;
  new: string;
}

const OLD_KEY = /^(old|find|search|original|from)/i;
const NEW_KEY = /^(new|replace|to|updated)/i;

/** The script a multi_edit names, from the first path-like argument. */
export function editTarget(args: Record<string, unknown>): string {
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === 'string' && /path|script|target|instance/i.test(key)) return value;
  }
  return 'a script';
}

/** The old/new text pairs of a multi_edit, or null when its shape is not recognised. */
export function editPairs(
  args: Record<string, unknown>,
): { key: string; pairs: EditPair[]; oldKey: string; newKey: string } | null {
  for (const [key, value] of Object.entries(args)) {
    if (!Array.isArray(value) || value.length === 0) continue;
    const first = value[0] as Record<string, unknown> | undefined;
    if (typeof first !== 'object' || first === null) continue;
    const keys = Object.keys(first);
    const oldKey = keys.find((k) => OLD_KEY.test(k));
    const newKey = keys.find((k) => NEW_KEY.test(k));
    if (!oldKey || !newKey) continue;
    const pairs: EditPair[] = [];
    for (const item of value as Record<string, unknown>[]) {
      const before = item?.[oldKey];
      const after = item?.[newKey];
      if (typeof before !== 'string' || typeof after !== 'string') return null;
      pairs.push({ old: before, new: after });
    }
    return { key, pairs, oldKey, newKey };
  }
  return null;
}

/** The same multi_edit run backwards: pairs swapped, last edit first. */
export function invertEdit(args: Record<string, unknown>): Record<string, unknown> | null {
  const found = editPairs(args);
  if (!found) return null;
  // Empty text on either side has no safe inverse: an empty "old" can mean "create the script",
  // and finding "" to put deleted text back would match anywhere.
  if (found.pairs.some((pair) => pair.old === '' || pair.new === '')) return null;
  const original = args[found.key] as Record<string, unknown>[];
  const reversed = [...original].reverse().map((item) => ({
    ...item,
    [found.oldKey]: item[found.newKey],
    [found.newKey]: item[found.oldKey],
  }));
  return { ...args, [found.key]: reversed };
}

/** Studio MCP may answer a failed edit with plain text instead of isError. */
const FAILED = /\b(no match(es)?|not found|did not match|could not find|couldn't find|failed)\b/i;

async function checkedEdit(client: StdioMcpClient, args: Record<string, unknown>): Promise<string> {
  const text = await client.call('multi_edit', args);
  if (FAILED.test(text))
    throw new ToolError(`Studio MCP did not make the edit: ${text.slice(0, 300)}`);
  return text;
}

function stageEdit(client: StdioMcpClient, args: Record<string, unknown>): Staged {
  const target = editTarget(args);
  const found = editPairs(args);
  const diff = found
    ? found.pairs.flatMap((pair) => lineDiff(pair.old, pair.new).split('\n'))
    : JSON.stringify(args, null, 2).split('\n').slice(0, 60);
  const inverse = invertEdit(args);
  return {
    preview: {
      title: 'Edit',
      target,
      source: 'Studio',
      diff: found ? diff : [],
      raw: found ? [] : diff,
      note: found ? null : 'shipLua could not read this edit as a diff; check the raw arguments.',
      ...(found
        ? {
            parts: found.pairs.map((pair) => ({
              diff: lineDiff(pair.old, pair.new).split('\n'),
              text: pair.new,
            })),
          }
        : {}),
    },
    ...(found ? { restage: (choices: PartChoice[]) => restageEdit(client, args, choices) } : {}),
    apply: () => checkedEdit(client, args),
    undo: inverse
      ? { label: `Undo edit of ${target}`, run: () => checkedEdit(client, inverse) }
      : null,
  };
}

/** The edit with only the parts the person kept, their own new text in place; null if none. */
export function chosenEdit(
  args: Record<string, unknown>,
  choices: PartChoice[],
): Record<string, unknown> | null {
  const found = editPairs(args);
  if (!found) return null;
  const items = args[found.key] as Record<string, unknown>[];
  const kept = items.flatMap((item, index) => {
    const choice = choices[index];
    if (!choice?.keep) return [];
    return [choice.text === undefined ? item : { ...item, [found.newKey]: choice.text }];
  });
  return kept.length === 0 ? null : { ...args, [found.key]: kept };
}

function restageEdit(
  client: StdioMcpClient,
  args: Record<string, unknown>,
  choices: PartChoice[],
): Staged | null {
  const chosen = chosenEdit(args, choices);
  return chosen ? stageEdit(client, chosen) : null;
}

/** Studio MCP's tools as local tools: reads pass through, two writes are reviewed, the rest hidden. */
export function studioMcpTools(client: StdioMcpClient, list: McpToolInfo[]): LocalTool[] {
  const out: LocalTool[] = [];
  for (const info of list) {
    const read = READ_TOOLS.has(info.name);
    if (!read && !REVIEWED_TOOLS.has(info.name)) continue;
    const name = `${STUDIO_MCP_PREFIX}${info.name}`.slice(0, 64);
    const tool: LocalTool = {
      name,
      title: `Roblox Studio ${info.name}`,
      description: `Roblox Studio MCP: ${info.description ?? info.name}${read ? '' : ' The person reviews this in the terminal before it runs.'}`,
      inputSchema: info.inputSchema ?? { type: 'object', properties: {} },
      readOnly: read,
      needsReview: !read,
      run: (args) => client.call(info.name, args),
    };
    if (info.name === 'multi_edit') tool.stage = (args) => Promise.resolve(stageEdit(client, args));
    if (info.name === 'start_stop_play') {
      tool.stage = (args) =>
        Promise.resolve({
          preview: {
            title: 'Playtest',
            target: JSON.stringify(args).slice(0, 120),
            source: 'Studio',
            diff: [],
            raw: [],
            note: 'Starts or stops a playtest in Studio.',
          },
          apply: () => client.call(info.name, args),
          undo: null,
        });
    }
    out.push(tool);
  }
  return out;
}

/** Starts Studio MCP when it is installed and Studio answers; null otherwise (plugin fallback). */
export async function connectStudioMcp(
  command = studioMcpCommand(),
): Promise<{ client: StdioMcpClient; tools: LocalTool[] } | null> {
  if (!command) return null;
  const client = new StdioMcpClient(command.command, command.args);
  try {
    await client.start(8_000);
    const tools = studioMcpTools(client, await client.listTools());
    if (tools.length === 0) {
      client.close();
      return null;
    }
    return { client, tools };
  } catch {
    client.close();
    return null;
  }
}
