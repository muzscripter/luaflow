import { describe, expect, it } from 'vitest';
import { completer, matching, menuLines, resolveSlash } from './slash.js';
import { makePaint } from './tui.js';

const paint = makePaint(false);

describe('slash commands', () => {
  it('lists every command for "/" and narrows as you type', () => {
    expect(matching('/').length).toBeGreaterThan(8);
    expect(matching('/c').map((c) => c.name)).toEqual(
      expect.arrayContaining(['/credits', '/clear', '/cost']),
    );
    expect(matching('/cl').map((c) => c.name)).toEqual(['/clear']);
    expect(matching('hello')).toEqual([]);
  });

  it('runs a unique prefix, asks on an ambiguous one, and knows /quit', () => {
    expect(resolveSlash('/cr')).toEqual({ kind: 'command', name: '/credits', arg: '' });
    expect(resolveSlash('/games 2')).toEqual({ kind: 'command', name: '/games', arg: '2' });
    expect(resolveSlash('/c')).toMatchObject({
      kind: 'ambiguous',
      options: expect.arrayContaining(['/credits', '/clear']),
    });
    expect(resolveSlash('/quit')).toEqual({ kind: 'command', name: '/exit', arg: '' });
    expect(resolveSlash('/nope')).toEqual({ kind: 'unknown', typed: '/nope' });
    expect(resolveSlash('make coins double')).toBeNull();
  });

  it('completes with Tab and draws the menu with the first match first', () => {
    expect(completer('/un')).toEqual([['/undo '], '/un']);
    expect(completer('fix it')).toEqual([[], 'fix it']);
    const menu = menuLines('/', paint);
    expect(menu[0]).toContain('/model');
    expect(menu.length).toBe(8);
    expect(menuLines('/zz', paint)[0]).toContain('No command');
  });
});
