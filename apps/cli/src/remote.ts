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
        'This step needs your personal shipLua token. Create one in shipLua: Settings › Studio › AI tools, then set SHIPLUA_TOKEN.',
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
        'shipLua did not accept SHIPLUA_TOKEN. It may be revoked; create a new one.',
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
