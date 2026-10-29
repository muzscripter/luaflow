import { describe, expect, it } from 'vitest';
import {
  flushErrorReporting,
  initErrorReporting,
  reportError,
  scrubEvent,
} from './error-reporting.js';

describe('error reporting', () => {
  it('is off and a no-op without a DSN', async () => {
    expect(await initErrorReporting({ dsn: undefined, service: 'api', environment: 'test' })).toBe(
      false,
    );
    expect(() => reportError(new Error('boom'), { requestId: 'r1' })).not.toThrow();
    expect(await flushErrorReporting(10)).toBe(true);
  });

  it('keeps only the method and path of a request and drops user data', () => {
    const event = scrubEvent({
      message: 'boom',
      user: { email: 'a@example.com', ip_address: '203.0.113.9' },
      breadcrumbs: [{ message: 'GET /v1/auth/me' }],
      request: {
        method: 'POST',
        url: 'https://api.shiplua.com/v1/auth/login?invite=INV-SECRET#token=t',
        headers: { cookie: '__Host-lf_session=abc', authorization: 'Bearer shiplua_x' },
        data: '{"password":"hunter2"}',
        query_string: 'invite=INV-SECRET',
        cookies: { a: 'b' },
      },
    });
    expect(event).toEqual({
      message: 'boom',
      request: { method: 'POST', url: 'https://api.shiplua.com/v1/auth/login' },
    });
    expect(JSON.stringify(event)).not.toMatch(/SECRET|hunter2|lf_session|shiplua_x|example\.com/);
  });
});
