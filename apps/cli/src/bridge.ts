import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';

/**
 * The local bridge between the shipLua Studio plugin and tools on this computer. Studio plugins
 * cannot listen for connections, so the plugin polls this server on 127.0.0.1 for requests and
 * posts the results back. Only the plugin that knows the bridge code is served, and any request
 * from a web page (it carries an Origin header) is refused, so a website cannot drive Studio.
 */

const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const POLL_WAIT_MS = 10_000;
const CONNECTED_WITHIN_MS = 30_000;
const MAX_BODY = 16 * 1024 * 1024;
const MAX_PER_POLL = 5;

export interface BridgeRequest {
  id: string;
  tool: string;
  args: Record<string, unknown>;
}

export interface PluginState {
  version: string | null;
  place: { name: string; placeId: number; gameId: number } | null;
  mode: string | null;
  signedIn: boolean;
  project: string | null;
  lastSeen: number;
}

export class BridgeError extends Error {
  constructor(
    readonly code: 'not_connected' | 'timeout' | 'plugin_error',
    message: string,
  ) {
    super(message);
  }
}

/** "ABCD-EFGH" from the alphabet Studio sign-in codes use: no vowels, no look-alikes. */
export function newBridgeCode(): string {
  const bytes = randomBytes(8);
  const letters = [...bytes].map((byte) => CODE_LETTERS[byte % CODE_LETTERS.length]).join('');
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

export function normalizeCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z]/g, '');
}

/** The bridge code is kept in ~/.shiplua so Studio stays paired across restarts. */
export function loadBridgeCode(home: string): string {
  const file = join(home, 'bridge.json');
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { code?: unknown };
    if (typeof saved.code === 'string' && normalizeCode(saved.code).length === 8) return saved.code;
  } catch {
    // First run, or the file is damaged: make a new code.
  }
  const code = newBridgeCode();
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(file, `${JSON.stringify({ code }, null, 2)}\n`, { mode: 0o600 });
  return code;
}

interface Pending {
  request: BridgeRequest;
  sent: boolean;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export interface BridgeOptions {
  clock?: () => number;
  pollWaitMs?: number;
  /** Extra fields for the plugin on every poll (CLI version, an update that is ready). */
  info?: () => Record<string, unknown>;
  /** Called on every poll with the plugin version it reported. */
  onPluginVersion?: (version: string | null) => void;
}

export class Bridge {
  private readonly pending = new Map<string, Pending>();
  private waiting: { res: ServerResponse; timer: NodeJS.Timeout } | null = null;
  private plugin: PluginState = {
    version: null,
    place: null,
    mode: null,
    signedIn: false,
    project: null,
    lastSeen: 0,
  };
  private readonly key: Buffer;
  private readonly clock: () => number;
  private lastActivity: number;

  constructor(
    code: string,
    private readonly options: BridgeOptions = {},
  ) {
    this.key = Buffer.from(normalizeCode(code));
    this.clock = options.clock ?? Date.now;
    this.lastActivity = this.clock();
  }

  get connected(): boolean {
    return this.clock() - this.plugin.lastSeen < CONNECTED_WITHIN_MS;
  }

  state(): PluginState & { connected: boolean } {
    return { ...this.plugin, connected: this.connected };
  }

  /** No tool call in flight and none for `ms`: safe to update the CLI. */
  idleFor(ms: number): boolean {
    return this.pending.size === 0 && this.clock() - this.lastActivity >= ms;
  }

  /** Sends one request to the plugin and waits for its answer. */
  call(tool: string, args: Record<string, unknown>, timeoutMs = 30_000): Promise<unknown> {
    this.lastActivity = this.clock();
    if (!this.connected) {
      return Promise.reject(
        new BridgeError(
          'not_connected',
          'The shipLua plugin is not connected. In Roblox Studio open the shipLua panel, go to the Brain tab, press "Connect AI tools" and enter the bridge code that "shiplua bridge" shows.',
        ),
      );
    }
    const request: BridgeRequest = { id: randomUUID(), tool, args };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(request.id);
        reject(new BridgeError('timeout', `Studio did not answer ${tool} in time.`));
      }, timeoutMs);
      this.pending.set(request.id, { request, sent: false, resolve, reject, timer });
      this.flush();
    });
  }

  private unsent(): BridgeRequest[] {
    return [...this.pending.values()]
      .filter((entry) => !entry.sent)
      .slice(0, MAX_PER_POLL)
      .map((entry) => {
        entry.sent = true;
        return entry.request;
      });
  }

  private reply(res: ServerResponse, requests: BridgeRequest[]): void {
    send(res, 200, { requests, cli: this.options.info?.() ?? {} });
  }

  private flush(): void {
    if (!this.waiting) return;
    const requests = this.unsent();
    if (requests.length === 0) return;
    const { res, timer } = this.waiting;
    clearTimeout(timer);
    this.waiting = null;
    this.reply(res, requests);
  }

  private authorized(req: IncomingMessage): boolean {
    const header = req.headers['x-shiplua-bridge'];
    const given = Buffer.from(normalizeCode(typeof header === 'string' ? header : ''));
    return given.length === this.key.length && timingSafeEqual(given, this.key);
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Browsers always send Origin on cross-site requests; Studio never does.
    if (req.headers.origin !== undefined) return send(res, 403, { error: 'Not allowed.' });
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });
    if (!this.authorized(req)) {
      return send(res, 401, {
        error: 'The bridge code does not match. Copy it again from "shiplua bridge".',
      });
    }
    let body: Record<string, unknown>;
    try {
      body = await readJson(req);
    } catch {
      return send(res, 400, { error: 'The request body must be JSON.' });
    }
    if (req.url === '/bridge/poll') return this.poll(body, res);
    if (req.url === '/bridge/result') return this.result(body, res);
    return send(res, 404, { error: 'Not found.' });
  }

  private poll(body: Record<string, unknown>, res: ServerResponse): void {
    const place = body.place as Record<string, unknown> | undefined;
    this.plugin = {
      version: typeof body.version === 'string' ? body.version.slice(0, 20) : null,
      place:
        place && typeof place.name === 'string'
          ? {
              name: place.name.slice(0, 100),
              placeId: Number(place.placeId) || 0,
              gameId: Number(place.gameId) || 0,
            }
          : null,
      mode: typeof body.mode === 'string' ? body.mode.slice(0, 20) : null,
      signedIn: body.signedIn === true,
      project: typeof body.project === 'string' ? body.project.slice(0, 100) : null,
      lastSeen: this.clock(),
    };
    this.options.onPluginVersion?.(this.plugin.version);
    if (this.waiting) {
      // A newer poll replaces an older one (Studio restarted the loop).
      clearTimeout(this.waiting.timer);
      this.reply(this.waiting.res, []);
      this.waiting = null;
    }
    const requests = this.unsent();
    if (requests.length > 0) return this.reply(res, requests);
    const timer = setTimeout(() => {
      if (this.waiting?.res === res) this.waiting = null;
      this.reply(res, []);
    }, this.options.pollWaitMs ?? POLL_WAIT_MS);
    this.waiting = { res, timer };
  }

  private result(body: Record<string, unknown>, res: ServerResponse): void {
    const id = typeof body.id === 'string' ? body.id : '';
    const entry = this.pending.get(id);
    if (!entry) return send(res, 404, { error: 'Unknown or expired request.' });
    this.pending.delete(id);
    clearTimeout(entry.timer);
    this.lastActivity = this.clock();
    if (body.ok === true) entry.resolve(body.result ?? null);
    else {
      const message = typeof body.error === 'string' ? body.error.slice(0, 2000) : 'Studio failed.';
      entry.reject(new BridgeError('plugin_error', message));
    }
    send(res, 200, { ok: true });
  }

  listen(port: number): Promise<Server> {
    const server = createServer((req, res) => {
      this.handle(req, res).catch(() => send(res, 500, { error: 'The bridge failed.' }));
    });
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      // Loopback only: nothing outside this computer can reach the bridge.
      server.listen(port, '127.0.0.1', () => resolve(server));
    });
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded) return;
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          reject(new Error('not an object'));
          return;
        }
        resolve(value as Record<string, unknown>);
      } catch (error) {
        reject(error instanceof Error ? error : new Error('bad json'));
      }
    });
    req.on('error', reject);
  });
}
