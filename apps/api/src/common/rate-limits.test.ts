import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { perBearerKey, perIdentityKey } from './rate-limits.js';

function request(cookie?: string, bearer?: string): FastifyRequest {
  return {
    ip: '192.0.2.1',
    cookies: cookie ? { '__Host-lf_session': cookie } : {},
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
  } as FastifyRequest;
}

describe('credential rate-limit keys', () => {
  it('keeps the bearer budget when unrelated cookies are added or rotated', () => {
    const key = perBearerKey(request(undefined, 'sdk-key'));
    expect(perBearerKey(request('cookie-one', 'sdk-key'))).toBe(key);
    expect(perBearerKey(request('cookie-two', 'sdk-key'))).toBe(key);
    expect(perBearerKey(request('cookie-two', 'other-key'))).not.toBe(key);
    expect(key).not.toContain('sdk-key');
  });

  it('keeps anonymous bearer routes on the IP budget despite invented cookies', () => {
    expect(perBearerKey(request('invented'))).toBe('ip:192.0.2.1');
  });

  it('keeps session routes on their session or IP budget despite invented bearer tokens', () => {
    expect(perIdentityKey(request('session', 'one'))).toBe(
      perIdentityKey(request('session', 'two')),
    );
    expect(perIdentityKey(request(undefined, 'invented'))).toBe('ip:192.0.2.1');
    expect(perIdentityKey(request('other-session'))).not.toBe(perIdentityKey(request('session')));
  });
});
