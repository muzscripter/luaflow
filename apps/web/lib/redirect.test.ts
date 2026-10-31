import { describe, expect, it } from 'vitest';
import { safeNext } from './redirect';

describe('safeNext', () => {
  it('keeps in-app paths, including query and hash', () => {
    expect(safeNext('/app')).toBe('/app');
    expect(safeNext('/app/welcome')).toBe('/app/welcome');
    expect(safeNext('/app/my-studio/settings?tab=studio')).toBe(
      '/app/my-studio/settings?tab=studio',
    );
    expect(safeNext('/invite')).toBe('/invite');
    expect(safeNext('/join')).toBe('/join');
    expect(safeNext('/app/tasks?q=hello%20world')).toBe('/app/tasks?q=hello%20world');
  });

  it('returns a passkey or password sign-in to the CLI device-code approval page', () => {
    // The CLI prints /app/cli?code=…; the auth gate sends a signed-out visitor to
    // /login?next=<that path>, and every sign-in method (passkey included) lands back on it.
    expect(safeNext('/app/cli?code=ABCD-2345')).toBe('/app/cli?code=ABCD-2345');
  });

  it('falls back for off-site and lookalike paths', () => {
    for (const value of [
      null,
      undefined,
      '',
      'https://evil.test',
      '//evil.test',
      '/\\evil.test',
      '/apple',
      '/inviteevil',
      '/join/extra',
      '/app/../login',
      '/app\nevil.test',
      '/app\r\nSet-Cookie: a=b',
      '/app/%0aevil.test',
      '/app/%2f%2fevil.test',
      '/%5cevil.test',
    ]) {
      expect(safeNext(value), String(value)).toBe('/app');
    }
    expect(safeNext('/login', '/app/welcome')).toBe('/app/welcome');
  });
});
