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
    expect(output).toContain('a@example.com');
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
});
