import { describe, expect, it } from 'vitest';
import { median, socialLinks, storedLinks, themeWords, visitMinutes } from './profile.js';

describe('socialLinks', () => {
  it('finds handles and rebuilds the URLs', () => {
    const links = socialLinks(
      'Join discord.gg/doorsgame! Follow twitter.com/LSPLASH and youtube.com/@lsplash. ' +
        'Also https://discord.com/invite/doorsgame again.',
      'game',
    );
    expect(links).toEqual([
      { kind: 'discord', url: 'https://discord.gg/doorsgame', from: 'game' },
      { kind: 'x', url: 'https://x.com/LSPLASH', from: 'game' },
      { kind: 'youtube', url: 'https://www.youtube.com/@lsplash', from: 'game' },
    ]);
  });

  it('ignores share links and empty text', () => {
    expect(socialLinks('x.com/intent/tweet', 'group')).toEqual([]);
    expect(socialLinks(null, 'game')).toEqual([]);
  });

  it('parses stored JSON defensively', () => {
    expect(
      storedLinks([
        { kind: 'discord', url: 'https://discord.gg/a', from: 'group' },
        { kind: 'evil', url: 'https://x' },
        { kind: 'x', url: 'javascript:alert(1)' },
        'nope',
      ]),
    ).toEqual([{ kind: 'discord', url: 'https://discord.gg/a', from: 'group' }]);
    expect(storedLinks(null)).toEqual([]);
  });
});

describe('visitMinutes', () => {
  it('applies Little’s law', () => {
    // 1,000 players on average, 72,000 visits a day: 20 minutes per visit.
    expect(visitMinutes(1000, 72_000)).toBe(20);
  });

  it('refuses thin or implausible inputs', () => {
    expect(visitMinutes(1000, 50)).toBeNull();
    expect(visitMinutes(2, 10_000)).toBeNull();
    expect(visitMinutes(10_000, 100)).toBeNull();
    expect(visitMinutes(null, 1000)).toBeNull();
  });
});

describe('themeWords', () => {
  it('pulls theme words from names', () => {
    expect(themeWords('[UPDATE 🚲] Bike Obby 2x Speed!')).toEqual(['bike', 'speed']);
    expect(themeWords('Horror Bikes Tycoon')).toEqual(['horror', 'bike']);
    expect(themeWords('Grow a Garden')).toEqual(['grow', 'garden']);
  });
});

describe('median', () => {
  it('handles odd, even and empty lists', () => {
    expect(median([300, 100, 200])).toBe(200);
    expect(median([100, 200])).toBe(150);
    expect(median([])).toBeNull();
  });
});
