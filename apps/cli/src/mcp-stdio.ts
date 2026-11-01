import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import type { Staged } from './staging.js';

/**
 * A small MCP server over stdio (newline-delimited JSON-RPC 2.0), enough for Claude Code, Codex
 * and Cursor: initialize, tools/list, tools/call and ping. Tool failures come back as tool
 * errors the agent can read; protocol problems as JSON-RPC errors.
 */

export interface LocalTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Changes nothing in Studio or on disk. */
  readOnly: boolean;
  run(args: Record<string, unknown>): Promise<unknown>;
  /**
   * In shiplua chat: prepares the change for the person to review in the terminal (diff, then
   * apply or skip) instead of running it straight away. MCP clients still call `run`.
   */
  stage?(args: Record<string, unknown>): Promise<Staged>;
  /** Never runs without the terminal review (nothing else would ask the person). */
  needsReview?: boolean;
}

/** A failure to show the agent as a tool error, with a message a person can act on. */
export class ToolError extends Error {}

export const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;

type Message = Record<string, unknown>;

export class StdioMcpServer {
  constructor(
    private readonly tools: LocalTool[],
    private readonly info: { name: string; title: string; version: string; instructions: string },
  ) {}

  async handle(message: unknown): Promise<Message | null> {
    if (typeof message !== 'object' || message === null || Array.isArray(message)) {
      return rpcError(null, -32600, 'Expected a JSON-RPC 2.0 message.');
    }
    const body = message as Message;
    const id = body.id;
    if (typeof body.method !== 'string' || id === undefined || id === null) return null;
    const params =
      typeof body.params === 'object' && body.params !== null ? (body.params as Message) : {};
    switch (body.method) {
      case 'initialize': {
        const requested = params.protocolVersion;
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: PROTOCOL_VERSIONS.find((v) => v === requested) ?? PROTOCOL_VERSIONS[0],
            capabilities: { tools: { listChanged: false } },
            serverInfo: {
              name: this.info.name,
              title: this.info.title,
              version: this.info.version,
            },
            instructions: this.info.instructions,
          },
        };
      }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: this.tools.map((tool) => ({
              name: tool.name,
              title: tool.title,
              description: tool.description,
              inputSchema: tool.inputSchema,
              annotations: {
                title: tool.title,
                readOnlyHint: tool.readOnly,
                destructiveHint: false,
                openWorldHint: false,
              },
            })),
          },
        };
      case 'tools/call':
        return { jsonrpc: '2.0', id, result: await this.call(params) };
      default:
        return rpcError(id, -32601, `Unknown method: ${body.method.slice(0, 64)}`);
    }
  }

  private async call(params: Message) {
    const name = typeof params.name === 'string' ? params.name : '';
    const tool = this.tools.find((candidate) => candidate.name === name);
    if (!tool) return toolError(`Unknown tool: ${name.slice(0, 64)}`);
    const args =
      typeof params.arguments === 'object' && params.arguments !== null
        ? (params.arguments as Record<string, unknown>)
        : {};
    try {
      const data = await tool.run(args);
      const structured = (Array.isArray(data) ? { items: data } : (data ?? { ok: true })) as Record<
        string,
        unknown
      >;
      return {
        content: [{ type: 'text', text: JSON.stringify(structured) }],
        structuredContent: structured,
      };
    } catch (error) {
      return toolError(error instanceof Error ? error.message : 'The tool failed.');
    }
  }

  /** Reads one JSON message per line and writes one answer per line. */
  start(input: Readable = process.stdin, output: Writable = process.stdout): Promise<void> {
    const lines = createInterface({ input, crlfDelay: Infinity });
    lines.on('line', (line) => {
      if (line.trim() === '') return;
      let message: unknown;
      try {
        message = JSON.parse(line);
      } catch {
        output.write(
          `${JSON.stringify(rpcError(null, -32700, 'The message is not valid JSON.'))}\n`,
        );
        return;
      }
      void this.handle(message).then((answer) => {
        if (answer) output.write(`${JSON.stringify(answer)}\n`);
      });
    });
    return new Promise((resolve) => lines.once('close', resolve));
  }
}

function rpcError(id: unknown, code: number, message: string): Message {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function toolError(message: string) {
  return { content: [{ type: 'text', text: message }], isError: true };
}

// ───────────── Argument helpers ─────────────

export function str(args: Record<string, unknown>, key: string, max = 2000): string {
  const value = args[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ToolError(`${key} is required (text).`);
  }
  if (value.length > max) throw new ToolError(`${key} is longer than ${max} characters.`);
  return value;
}

export function optStr(args: Record<string, unknown>, key: string, max = 2000): string | null {
  return args[key] === undefined || args[key] === null ? null : str(args, key, max);
}

export function optInt(
  args: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const value = args[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new ToolError(`${key} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}
