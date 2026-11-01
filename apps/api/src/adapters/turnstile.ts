import type { HumanCheck } from '@luaflow/identity';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 5_000;

/** Cloudflare Turnstile server-side check. The secret key never leaves the API. */
export class TurnstileCheck implements HumanCheck {
  constructor(
    private readonly secretKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async verify(token: string, ipAddress: string | null): Promise<boolean> {
    const form = new URLSearchParams({ secret: this.secretKey, response: token });
    if (ipAddress) form.set('remoteip', ipAddress);
    const response = await this.fetchImpl(SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { success?: unknown };
    return body.success === true;
  }
}
