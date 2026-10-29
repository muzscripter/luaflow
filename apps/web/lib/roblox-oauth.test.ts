import { describe, expect, it } from 'vitest';
import { robloxOAuthStartBody } from './roblox-oauth';

describe('Roblox OAuth start body', () => {
  it('never sends a prompt, for a first connect or a reconnect', () => {
    const personal = robloxOAuthStartBody({ returnTo: '/app/boss/experiences' });
    const game = robloxOAuthStartBody({ returnTo: '/app/boss/x/integration', projectId: 'p1' });
    expect(personal).toEqual({ returnTo: '/app/boss/experiences' });
    expect(game).toEqual({ returnTo: '/app/boss/x/integration', projectId: 'p1' });
    expect('prompt' in personal).toBe(false);
    expect('prompt' in game).toBe(false);
  });
});
