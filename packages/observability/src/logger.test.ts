import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.js';

function capture() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      lines.push(chunk.toString('utf8'));
      callback();
    },
  });
  return { lines, destination };
}

describe('createLogger', () => {
  it('redacts secrets in headers and payloads', () => {
    const { lines, destination } = capture();
    const logger = createLogger({ level: 'info', name: 'test', destination });
    logger.info(
      {
        req: {
          headers: {
            cookie: 'lf_session=abc',
            authorization: 'Bearer xyz',
            'x-csrf-token': 'csrf1',
          },
        },
        body: { email: 'a@example.com', password: 'hunter2hunter2' },
        refreshToken: 'rt-123',
        connection: { apiKey: 'key-123' },
        challengeToken: 'mfa-challenge-token',
        recoveryCodes: ['recovery-code-one'],
        deviceCode: 'device-code-secret',
      },
      'request',
    );
    const output = lines.join('');
    expect(output).not.toContain('a@example.com');
    for (const secret of [
      'lf_session=abc',
      'Bearer xyz',
      'csrf1',
      'hunter2hunter2',
      'rt-123',
      'key-123',
      'mfa-challenge-token',
      'recovery-code-one',
      'device-code-secret',
    ]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain('[redacted]');
  });

  it('omits query credentials, network addresses and raw errors from request logs', () => {
    const { lines, destination } = capture();
    const logger = createLogger({ level: 'info', name: 'test', destination });
    const error = Object.assign(
      new Error('Connection failed: postgres://user:password@db a@example.com'),
      {
        code: 'P2002',
        meta: { email: 'a@example.com' },
        cause: new Error('Bearer provider-secret'),
      },
    );
    logger.error(
      {
        err: error,
        req: {
          method: 'GET',
          url: '/v1/auth/oauth/roblox/callback?code=oauth-secret&state=state-secret',
          remoteAddress: '192.0.2.123',
          headers: { authorization: 'Bearer header-secret' },
        },
        email: 'a@example.com',
        ipAddress: '192.0.2.123',
        userAgent: 'identifying-user-agent',
      },
      'request failed',
    );
    const output = lines.join('');
    for (const value of [
      'password@db',
      'a@example.com',
      'provider-secret',
      'oauth-secret',
      'state-secret',
      '192.0.2.123',
      'header-secret',
      'identifying-user-agent',
    ]) {
      expect(output).not.toContain(value);
    }
    const entry = JSON.parse(output);
    expect(entry.err).toEqual({ type: 'Error', code: 'P2002' });
    expect(entry.req).toEqual({ method: 'GET', url: '/v1/auth/oauth/roblox/callback' });
  });
});
