import type {
  AiModeDto,
  CliAiStatusDto,
  CliChatBlock,
  CliChatRequest,
  CliChatResponseDto,
  CliFeaturesDto,
} from '@luaflow/contracts';
import type { CliConfig } from './config.js';
import { ToolError } from './mcp-stdio.js';
import { readEvents } from './sse.js';
import { CLI_VERSION } from './version.js';

/** What the site says is newest; served by /cli/version. */
export interface Versions {
  cli: { version: string; sha256: string; url: string };
  plugin: { version: string; download: string; windows: string; mac: string };
  sdk: { version: string; files: string };
}

type Fetch = typeof fetch;

/** A refusal from the shipLua API, with its error code (e.g. plan_limit_reached when out of credits). */
export class RemoteError extends ToolError {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** A tool on the member's shipLua MCP server, as tools/list describes it. */
export interface RemoteTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
}

/**
 * Calls to the shipLua site: public version and download files, and the member's own shipLua MCP
 * endpoint with their personal token (only for steps that read or save studio data).
 */
export class Remote {
  constructor(
    private readonly config: CliConfig,
    private readonly fetcher: Fetch = fetch,
  ) {}

  get hasToken(): boolean {
    return this.config.token !== null;
  }

  private async getJson<T>(path: string): Promise<T> {
    const response = await this.fetcher(`${this.config.site}${path}`, {
      headers: { accept: 'application/json', 'user-agent': `shiplua-cli/${CLI_VERSION}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok)
      throw new ToolError(`${this.config.site}${path} answered ${response.status}.`);
    return (await response.json()) as T;
  }

  versions(): Promise<Versions> {
    return this.getJson<Versions>('/cli/version');
  }

  sdkFiles(): Promise<{ version: string; files: Record<string, string> }> {
    return this.getJson('/sdk/shiplua-sdk.json');
  }

  /** Downloads a file from the shipLua site; `onProgress` hears how much has arrived. */
  async download(
    url: string,
    onProgress?: (received: number, total: number | null) => void,
  ): Promise<Buffer> {
    if (!url.startsWith(`${this.config.site}/`)) {
      throw new ToolError('Refusing to download from outside the shipLua site.');
    }
    const response = await this.fetcher(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new ToolError(`The download answered ${response.status}.`);
    const size = Number(response.headers.get('content-length'));
    const total = Number.isFinite(size) && size > 0 ? size : null;
    if (!onProgress || !response.body) {
      const file = Buffer.from(await response.arrayBuffer());
      onProgress?.(file.length, total ?? file.length);
      return file;
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    onProgress(0, total);
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      chunks.push(chunk.value);
      received += chunk.value.length;
      onProgress(received, total);
    }
    // The bar ends full even when the size wasn't known up front.
    if (total === null) onProgress(received, received);
    return Buffer.concat(chunks);
  }

  /** One tool on the member's shipLua MCP server; the token decides what it may do. */
  async callTool(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.config.token) {
      throw new ToolError(
        'This step needs you signed in. Run shiplua login (or set SHIPLUA_TOKEN).',
      );
    }
    const response = await this.fetcher(`${this.config.site}/v1/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.config.token}`,
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': `shiplua-cli/${CLI_VERSION}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (response.status === 401) {
      throw new ToolError(
        this.config.tokenSource === 'env'
          ? 'shipLua did not accept SHIPLUA_TOKEN. It may be revoked; create a new one.'
          : 'Your shipLua sign-in has ended. Run shiplua login.',
      );
    }
    if (!response.ok) throw new ToolError(`shipLua answered ${response.status}.`);
    const body = (await response.json()) as {
      result?: {
        isError?: boolean;
        content?: { text?: string }[];
        structuredContent?: Record<string, unknown>;
      };
      error?: { message?: string };
    };
    if (body.error) throw new ToolError(body.error.message ?? 'shipLua refused the call.');
    if (body.result?.isError) {
      throw new ToolError(body.result.content?.[0]?.text ?? 'shipLua refused the call.');
    }
    return body.result?.structuredContent ?? {};
  }

  private requireToken(): string {
    if (!this.config.token) {
      throw new ToolError('This needs you signed in. Run shiplua login (or set SHIPLUA_TOKEN).');
    }
    return this.config.token;
  }

  /** The `/v1/cli/*` routes: bearer token, JSON, the API's error code kept for the caller. */
  private async cli<T>(
    method: 'GET' | 'PUT' | 'POST',
    path: string,
    body?: unknown,
    cancel?: AbortSignal,
  ): Promise<T> {
    const response = await this.fetcher(`${this.config.site}/v1/cli/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.requireToken()}`,
        accept: 'application/json',
        'user-agent': `shiplua-cli/${CLI_VERSION}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: cancel
        ? AbortSignal.any([AbortSignal.timeout(120_000), cancel])
        : AbortSignal.timeout(120_000),
    });
    const json = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string };
    };
    if (!response.ok) {
      throw new RemoteError(
        response.status,
        json.error?.code ?? 'error',
        json.error?.message ?? `shipLua answered ${response.status}.`,
      );
    }
    return json as T;
  }

  aiStatus(): Promise<CliAiStatusDto> {
    return this.cli('GET', 'ai');
  }

  /** Every dashboard feature: open, locked (plan, two-step, role) or approved on the web. */
  features(): Promise<CliFeaturesDto> {
    return this.cli('GET', 'features');
  }

  setAiMode(mode: AiModeDto): Promise<CliAiStatusDto> {
    return this.cli('PUT', 'ai', { mode });
  }

  /** One model turn on shipLua credits; the server holds the AI keys. */
  chatTurn(
    messages: { role: 'user' | 'assistant'; content: CliChatBlock[] }[],
    tools: CliChatRequest['tools'],
    signal?: AbortSignal,
    continuation?: string | null,
  ): Promise<CliChatResponseDto> {
    return this.cli(
      'POST',
      'chat',
      { messages, tools, ...(continuation ? { continuation } : {}) },
      signal,
    );
  }

  /**
   * The same turn with the answer text streamed to `onText` as it is written. A server without
   * the streaming route (older deploys) gets the plain call; a turn without text comes back as
   * plain JSON too. Refusals keep their status and code, as with chatTurn.
   */
  async chatTurnStream(
    messages: { role: 'user' | 'assistant'; content: CliChatBlock[] }[],
    tools: CliChatRequest['tools'],
    onText: (text: string) => void,
    signal?: AbortSignal,
    continuation?: string | null,
  ): Promise<CliChatResponseDto> {
    if (this.streamMissing) return this.chatTurn(messages, tools, signal, continuation);
    const body = { messages, tools, ...(continuation ? { continuation } : {}) };
    const response = await this.fetcher(`${this.config.site}/v1/cli/chat/stream`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.requireToken()}`,
        accept: 'text/event-stream, application/json',
        'content-type': 'application/json',
        'user-agent': `shiplua-cli/${CLI_VERSION}`,
      },
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([AbortSignal.timeout(180_000), signal])
        : AbortSignal.timeout(180_000),
    });
    if (response.status === 404) {
      this.streamMissing = true;
      return this.chatTurn(messages, tools, signal, continuation);
    }
    const type = response.headers.get('content-type') ?? '';
    if (!type.includes('text/event-stream') || !response.body) {
      const json = (await response.json().catch(() => ({}))) as {
        error?: { code?: string; message?: string };
      };
      if (!response.ok) {
        throw new RemoteError(
          response.status,
          json.error?.code ?? 'error',
          json.error?.message ?? `shipLua answered ${response.status}.`,
        );
      }
      return json as CliChatResponseDto;
    }
    for await (const { event, data } of readEvents(response.body)) {
      const value = data as { text?: unknown; code?: unknown; message?: unknown };
      if (event === 'text' && typeof value.text === 'string') onText(value.text);
      else if (event === 'done') return data as CliChatResponseDto;
      else if (event === 'error') {
        throw new RemoteError(
          502,
          typeof value.code === 'string' ? value.code : 'error',
          typeof value.message === 'string' ? value.message : 'The reply stopped. Try again.',
        );
      }
    }
    throw new RemoteError(502, 'error', 'The reply stopped before it finished. Try again.');
  }

  /** Set once the server answers 404 on the streaming route, so later turns skip the try. */
  private streamMissing = false;

  /** The tools on the member's shipLua MCP server (studio data, funnels, experiments). */
  async listTools(): Promise<RemoteTool[]> {
    const response = await this.fetcher(`${this.config.site}/v1/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.requireToken()}`,
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': `shiplua-cli/${CLI_VERSION}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new ToolError(`shipLua answered ${response.status}.`);
    const body = (await response.json()) as { result?: { tools?: RemoteTool[] } };
    return body.result?.tools ?? [];
  }

  /** The experience to use: SHIPLUA_PROJECT_ID, else the only one in the token's studio. */
  async projectId(given?: string | null): Promise<string> {
    const id = given ?? this.config.projectId;
    if (id) return id;
    const studio = await this.callTool('get_studio', {});
    const games = Array.isArray(studio.experiences)
      ? (studio.experiences as { id: string; name: string }[])
      : [];
    if (games.length === 1 && games[0]) return games[0].id;
    throw new ToolError(
      games.length === 0
        ? 'This studio has no experiences yet. Add the game in shipLua first.'
        : `Pick the experience: set SHIPLUA_PROJECT_ID to one of ${games.map((g) => `${g.name} (${g.id})`).join(', ')}.`,
    );
  }
}
