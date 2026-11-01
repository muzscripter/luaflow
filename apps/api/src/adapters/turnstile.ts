import type { HumanCheck } from '@luaflow/identity';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 5_000;
/** The action the login page passes to the widget; a token minted for anything else fails. */
export const TURNSTILE_LOGIN_ACTION = 'login';

interface SiteverifyBody {
  success?: unknown;
  hostname?: unknown;
  action?: unknown;
}

/**
 * Cloudflare Turnstile server-side check. The secret key never leaves the API. A token only
 * passes when Cloudflare says so, it was solved on one of our own web hosts, and it was minted
 * for the login action (so a token farmed on another page or site cannot be replayed here).
 */
export class TurnstileCheck implements HumanCheck {
  private readonly hostnames: ReadonlySet<string>;

  constructor(
    private readonly secretKey: string,
    hostnames: Iterable<string>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.hostnames = new Set([...hostnames].map((host) => host.toLowerCase()));
  }

  async verify(token: string, ipAddress: string | null): Promise<boolean> {
    const form = new URLSearchParams({ secret: this.secretKey, response: token });
    if (ipAddress) form.set('remoteip', ipAddress);
    const response = await this.fetchImpl(SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const body = (await response.json()) as SiteverifyBody;
    return (
      body.success === true &&
      typeof body.hostname === 'string' &&
      this.hostnames.has(body.hostname.toLowerCase()) &&
      body.action === TURNSTILE_LOGIN_ACTION
    );
  }
}

/** The web hosts a login widget can be solved on: the configured origins plus shiplua.com. */
export function turnstileHostnames(webOrigins: readonly string[], appUrl: string): string[] {
  const hosts = new Set(['shiplua.com', 'www.shiplua.com', 'luaflow-web.onrender.com']);
  for (const origin of [...webOrigins, appUrl]) {
    try {
      hosts.add(new URL(origin).hostname);
    } catch {
      // Config already validated these; skip anything odd rather than fail closed for everyone.
    }
  }
  return [...hosts];
}
