import { describe, expect, it } from 'vitest';
import {
  flushErrorReporting,
  initErrorReporting,
  reportError,
  safeErrorCode,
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
      request: { method: 'POST', url: 'https://api.shiplua.com/v1/auth/login' },
    });
    expect(JSON.stringify(event)).not.toMatch(/SECRET|hunter2|lf_session|shiplua_x|example\.com/);
  });

  it('drops exception messages, chained causes and the event message, keeping types and frames', () => {
    const event = scrubEvent({
      message: 'login failed for a@example.com',
      exception: {
        values: [
          {
            type: 'Error',
            value: 'Bearer shiplua_secret rejected',
            stacktrace: {
              frames: [
                {
                  filename: 'cause.ts',
                  lineno: 3,
                  context_line: "const token = 'shiplua_secret';",
                  pre_context: ['// a@example.com'],
                  vars: { password: 'hunter2' },
                },
              ],
            },
          },
          {
            type: 'PrismaClientInitializationError',
            value: 'postgresql://app:hunter2@db/luaflow unreachable',
            stacktrace: { frames: [{ filename: 'db.ts', lineno: 9 }] },
          },
        ],
      },
      extra: { requestId: 'req-1', errorCode: 'P1001' },
    });
    expect(event).toEqual({
      exception: {
        values: [
          { type: 'Error', stacktrace: { frames: [{ filename: 'cause.ts', lineno: 3 }] } },
          {
            type: 'PrismaClientInitializationError',
            stacktrace: { frames: [{ filename: 'db.ts', lineno: 9 }] },
          },
        ],
      },
      extra: { requestId: 'req-1', errorCode: 'P1001' },
    });
    expect(JSON.stringify(event)).not.toMatch(/hunter2|shiplua_secret|example\.com/);
  });

  it('reports only fixed error codes', () => {
    expect(safeErrorCode({ code: 'P2002' })).toBe('P2002');
    expect(safeErrorCode({ code: 'plan_limit_reached' })).toBe('plan_limit_reached');
    expect(safeErrorCode({ code: 'user a@example.com not found' })).toBeUndefined();
    expect(safeErrorCode(new Error('x'))).toBeUndefined();
  });
});
