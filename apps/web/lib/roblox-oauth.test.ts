import { describe, expect, it } from 'vitest';
import { connectionErrorMessage, gameConnectStatus, robloxOAuthStartBody } from './roblox-oauth';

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

describe('game connect status', () => {
  const granted = (id: string) => ({ scope: 'oauth:granted-universe', universeId: id });
  const analytics = { scope: 'universe.analytics:read', universeId: null };

  it('is connected when the game was picked and analytics was granted', () => {
    expect(gameConnectStatus({ scopes: [granted('1'), analytics] }, '1')).toBe('connected');
  });

  it('asks to reconnect when analytics is missing', () => {
    expect(gameConnectStatus({ scopes: [granted('1')] }, '1')).toBe('missing_analytics');
  });

  it('says not selected when Roblox lists other games only', () => {
    expect(gameConnectStatus({ scopes: [granted('2'), analytics] }, '1')).toBe('not_selected');
    expect(gameConnectStatus({ scopes: [analytics] }, null)).toBe('not_selected');
  });

  it('has a clear message for each connect error code', () => {
    expect(connectionErrorMessage('no_universes')).toMatch(/tick your games/);
    expect(connectionErrorMessage('denied')).toMatch(/cancelled/);
    expect(connectionErrorMessage('weird')).toMatch(/Try again/);
    expect(connectionErrorMessage(null)).toBeNull();
  });
});
