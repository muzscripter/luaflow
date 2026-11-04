import { describe, expect, it } from 'vitest';
import { TurnstileCheck, turnstileHostnames } from './turnstile.js';

function check(body: Record<string, unknown>, status = 200) {
  const sent: URLSearchParams[] = [];
  const fetchImpl = ((_url: string, init: RequestInit) => {
    sent.push(init.body as URLSearchParams);
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as typeof fetch;
  return { turnstile: new TurnstileCheck('secret', ['shiplua.com'], fetchImpl), sent };
}

describe('TurnstileCheck', () => {
  it('passes a login token solved on our host, and sends secret, token and IP', async () => {
    const { turnstile, sent } = check({ success: true, hostname: 'shiplua.com', action: 'login' });
    expect(await turnstile.verify('tok', '203.0.113.9')).toBe(true);
    expect(sent[0]?.get('secret')).toBe('secret');
    expect(sent[0]?.get('response')).toBe('tok');
    expect(sent[0]?.get('remoteip')).toBe('203.0.113.9');
  });

  it('refuses another host, another action, a failure or an error status', async () => {
    const cases = [
      { success: true, hostname: 'evil.example', action: 'login' },
      { success: true, hostname: 'shiplua.com', action: 'signup' },
      { success: true, hostname: 'shiplua.com' },
      { success: false, hostname: 'shiplua.com', action: 'login' },
    ];
    for (const body of cases) {
      expect(await check(body).turnstile.verify('tok', null)).toBe(false);
    }
    expect(
      await check(
        { success: true, hostname: 'shiplua.com', action: 'login' },
        500,
      ).turnstile.verify('tok', null),
    ).toBe(false);
  });

  it('builds hosts from the configured origins', () => {
    expect(turnstileHostnames(['http://localhost:3000'], 'https://app.example.com')).toEqual(
      expect.arrayContaining(['localhost', 'app.example.com', 'shiplua.com', 'www.shiplua.com']),
    );
  });
});
