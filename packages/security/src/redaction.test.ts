import { describe, expect, it } from 'vitest';
import { REDACTED, redactDeep, scrubString } from './redaction.js';

describe('redactDeep', () => {
  it('redacts sensitive keys at any depth', () => {
    const result = redactDeep({
      email: 'a@example.com',
      password: 'hunter2hunter2',
      challengeToken: 'mfa-challenge-token',
      nested: { refresh_token: 'abc', apiKey: 'xyz', list: [{ clientSecret: 's' }] },
    }) as {
      email: string;
      password: string;
      challengeToken: string;
      nested: { refresh_token: string; apiKey: string; list: { clientSecret: string }[] };
    };
    expect(result.email).toBe('a@example.com');
    expect(result.password).toBe(REDACTED);
    expect(result.challengeToken).toBe(REDACTED);
    expect(result.nested.refresh_token).toBe(REDACTED);
    expect(result.nested.apiKey).toBe(REDACTED);
    expect(result.nested.list[0]?.clientSecret).toBe(REDACTED);
  });

  it('handles cycles and buffers', () => {
    const a: Record<string, unknown> = { buf: Buffer.from('secret') };
    a.self = a;
    const result = redactDeep(a) as Record<string, unknown>;
    expect(result.buf).toBe(REDACTED);
    expect(result.self).toBe('[circular]');
  });
});

describe('scrubString', () => {
  it('removes JWTs, long tokens and Roblox cookies but keeps url paths of ids', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
    expect(scrubString(`token ${jwt} end`)).toBe(`token ${REDACTED} end`);
    expect(scrubString('key=' + 'A'.repeat(48))).toBe(`key=${REDACTED}`);
    expect(scrubString('_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow|_ABC')).toBe(
      REDACTED,
    );
    const path =
      '/v1/orgs/0192f0c4-1c2d-7a3b-8c4d-123456789abc/members/0192f0c4-1c2d-7a3b-8c4d-123456789abd';
    expect(scrubString(path)).toBe(path);
  });
});
