import { describe, expect, it } from 'vitest';
import { robloxOAuthUsage } from './roblox-oauth-users.js';

describe('robloxOAuthUsage', () => {
  it('counts a Roblox user once across sign-in and studio connections', () => {
    const usage = robloxOAuthUsage(['1', '2'], [1n, 3n, null]);
    expect(usage).toMatchObject({ users: 3, limit: 10, warnAt: 8, level: 'ok' });
  });

  it('warns from 8 users and is full at 10', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
    expect(robloxOAuthUsage(ids(7), []).level).toBe('ok');
    expect(robloxOAuthUsage(ids(8), []).level).toBe('warn');
    expect(robloxOAuthUsage(ids(9), []).level).toBe('warn');
    expect(robloxOAuthUsage(ids(10), []).level).toBe('full');
    expect(robloxOAuthUsage(ids(12), []).level).toBe('full');
  });
});
