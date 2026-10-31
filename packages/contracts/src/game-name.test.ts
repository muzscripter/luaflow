import { describe, expect, it } from 'vitest';
import { gameDisplayName, isPlaceholderGameName } from './projects.js';

describe('game names', () => {
  it('spots stand-in names', () => {
    expect(isPlaceholderGameName('Experience', '42')).toBe(true);
    expect(isPlaceholderGameName('Universe 42', '42')).toBe(true);
    expect(isPlaceholderGameName('Universe 42', '43')).toBe(false);
    expect(isPlaceholderGameName('Harbor Tycoon', '42')).toBe(false);
  });

  it('shows Roblox’s name instead of a stand-in, and "Experience" without one', () => {
    const legacy = { name: 'Universe 42', robloxUniverseId: '42' };
    expect(gameDisplayName(legacy, 'Harbor Tycoon')).toBe('Harbor Tycoon');
    expect(gameDisplayName(legacy, null)).toBe('Experience');
    expect(gameDisplayName(legacy, '  ')).toBe('Experience');
    expect(gameDisplayName({ name: 'Experience', robloxUniverseId: '42' }, 'Jungle')).toBe(
      'Jungle',
    );
    expect(gameDisplayName({ name: 'My name', robloxUniverseId: '42' }, 'Roblox name')).toBe(
      'My name',
    );
  });
});
