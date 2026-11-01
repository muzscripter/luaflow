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

  async download(url: string): Promise<Buffer> {
    if (!url.startsWith(`${this.config.site}/`)) {
      throw new ToolError('Refusing to download from outside the shipLua site.');
    }
    const response = await this.fetcher(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new ToolError(`The download answered ${response.status}.`);
    return Buffer.from(await response.arrayBuffer());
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
    await throwIfPlanRefused(response);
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
  ): Promise<CliChatResponseDto> {
    return this.cli('POST', 'chat', { messages, tools }, signal);
  }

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
    await throwIfPlanRefused(response);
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

/** A 402 means this studio's plan does not include the CLI; the server says why in plain words. */
async function throwIfPlanRefused(response: Response): Promise<void> {
  if (response.status !== 402) return;
  const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
  throw new RemoteError(
    402,
    'plan_limit_reached',
    body.error?.message ??
      'The shipLua CLI is for beta testers and the Pro plan and up. Upgrade on the Billing page.',
  );
}
