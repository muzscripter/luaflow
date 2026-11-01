import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { Bridge } from './bridge.js';
import { choiceLines, menuKey, pickChoice } from './menu.js';
import { downloadLine, formatBytes, stepPrinter } from './progress.js';
import { LiveArea, Transcript } from './screen.js';
import { studioTools } from './studio-tools.js';
import {
  bannerDetail,
  belowPrompt,
  clip,
  makePaint,
  usageParts,
  visible,
  wrapText,
} from './tui.js';
import { UPDATE_CHOICES } from './update-prompt.js';

const plain = makePaint(false);
const colour = makePaint(true);

describe('lines never wrap', () => {
  it('clips to the width and keeps colour codes', () => {
    expect(clip('abcdef', 10)).toBe('abcdef');
    expect(clip('abcdef', 4)).toBe('abc…');
    const painted = clip(colour.accent('abcdefgh'), 5);
    expect(visible(painted)).toBe(5);
    expect(painted.endsWith('\x1b[0m')).toBe(true);
  });

  it('clips the live area and the lines under the prompt', () => {
    const written: string[] = [];
    const live = new LiveArea(
      { write: (text) => written.push(text) },
      () => ['─'.repeat(200), 'status'],
      () => 40,
    );
    live.start();
    live.setSpinner('x'.repeat(100));
    // eslint-disable-next-line no-control-regex -- reading terminal output
    const text = written.join('').replace(/\x1b\[\d*[AJ]/g, '');
    for (const line of text.split(/\n|\r/)) expect(visible(line)).toBeLessThanOrEqual(40);
    const below = belowPrompt(['─'.repeat(200), 'status'], 3, 40);
    expect(below).not.toContain('─'.repeat(41));
  });
});

describe('long lines keep the left margin', () => {
  it('wraps under the text, not at column 0', () => {
    const wrapped = wrapText('  ● one two three four five six seven', 20).split('\n');
    expect(wrapped).toEqual(['  ● one two three', '    four five six', '    seven']);
    for (const line of wrapped) expect(line.length).toBeLessThanOrEqual(20);
    expect(wrapText('short', 20)).toBe('short');
  });

  it('ignores colour codes when measuring', () => {
    const line = `  ${colour.dim('aaaa bbbb cccc dddd eeee')}`;
    for (const part of wrapText(line, 15).split('\n')) {
      expect(visible(part)).toBeLessThanOrEqual(15);
      expect(visible(part).valueOf()).toBeGreaterThan(0);
    }
  });
});

describe('repaint after a resize', () => {
  it('draws width-dependent entries at the new width', () => {
    const transcript = new Transcript(3);
    transcript.add('banner');
    transcript.add((width) => '='.repeat(width));
    expect(transcript.render(10)).toBe(`banner\n${'='.repeat(10)}\n`);
    expect(transcript.render(4)).toBe('banner\n====\n');
    transcript.add('a');
    transcript.add('b');
    expect(transcript.size).toBe(3);
    expect(transcript.render(2).startsWith('banner')).toBe(false);
  });

  it('draws the live area again on a cleared screen', () => {
    const written: string[] = [];
    const live = new LiveArea({ write: (text) => written.push(text) }, () => ['rule', 'status']);
    live.start();
    written.length = 0;
    live.redrawFresh();
    // No erase first: the screen was just cleared, so there is nothing to move up over.
    expect(written[0]).toBe('rule\nstatus');
  });
});

describe('status line wording', () => {
  it('says what a reply used and what is left', () => {
    expect(
      usageParts({ counted: true, creditsUsed: 2, creditsLeft: 198, messagesLeft: 28 }),
    ).toEqual(['used 2 credits · 198 left', '28 messages left this month']);
    expect(
      usageParts({ counted: true, creditsUsed: 0, creditsLeft: 200, messagesLeft: null }),
    ).toEqual(['used 0 credits · 200 left']);
  });

  it('shows staff as not counted, with no message count', () => {
    expect(
      usageParts({ counted: false, creditsUsed: 0, creditsLeft: 200, messagesLeft: 0 }),
    ).toEqual(['not counted']);
    expect(
      bannerDetail({
        mode: 'credits',
        model: 'Haiku 5.5',
        plan: 'Individual',
        creditsLeft: 200,
        counted: false,
      }),
    ).toBe('Haiku 5.5 · Staff · not counted');
    expect(
      bannerDetail({
        mode: 'credits',
        model: 'Haiku 5.5',
        plan: 'Pro',
        creditsLeft: 1200,
        counted: true,
      }),
    ).toBe('Haiku 5.5 · Pro plan · 1,200 credits left');
  });
});

describe('update menu', () => {
  it('numbers the choices and marks the highlighted one', () => {
    const lines = choiceLines(UPDATE_CHOICES, 0, plain);
    expect(lines[0]).toBe('  ❯ 1. Yes, update now');
    expect(lines[1]).toBe('    2. No  ask next time');
    expect(lines[2]).toBe('    3. Skip this version');
    expect(lines[3]).toContain("4. Don't ask again");
  });

  it('moves with arrows, picks with numbers or Enter, and Esc is no answer', () => {
    expect(menuKey({ name: 'down' }, 0, 4)).toEqual({ kind: 'move', selected: 1 });
    expect(menuKey({ name: 'up' }, 0, 4)).toEqual({ kind: 'move', selected: 3 });
    expect(menuKey({ sequence: '3', name: '3' }, 0, 4)).toEqual({ kind: 'pick', index: 2 });
    expect(menuKey({ sequence: '9', name: '9' }, 0, 4)).toEqual({ kind: 'ignore' });
    expect(menuKey({ name: 'return' }, 2, 4)).toEqual({ kind: 'pick', index: 2 });
    expect(menuKey({ name: 'escape' }, 2, 4)).toEqual({ kind: 'cancel' });
    expect(menuKey({ name: 'c', ctrl: true }, 2, 4)).toEqual({ kind: 'cancel' });
  });

  it('keeps the keys away from readline while open, and gives them back', async () => {
    const keys = new EventEmitter();
    const typed: string[] = [];
    const readline = (text: string) => typed.push(text);
    keys.on('keypress', readline);
    const written: string[] = [];
    const picked = pickChoice({
      keys,
      out: { write: (text) => written.push(text) },
      choices: UPDATE_CHOICES,
      paint: plain,
      width: () => 80,
    });
    keys.emit('keypress', undefined, { name: 'down' });
    keys.emit('keypress', undefined, { name: 'down' });
    keys.emit('keypress', '\r', { name: 'return' });
    expect(await picked).toBe(2);
    expect(typed).toEqual([]);
    expect(keys.listeners('keypress')).toEqual([readline]);
    expect(written.join('')).toContain('❯ 3. Skip this version');
  });
});

describe('update progress', () => {
  it('shows size, a bar and a percentage', () => {
    expect(formatBytes(1_258_291)).toBe('1.2 MB');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(downloadLine('0.6.4', 600, 1000)).toBe(
      'Downloading 0.6.4 (1000 B) ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░ 60%',
    );
    expect(downloadLine('0.6.4', 2048, null)).toBe('Downloading 0.6.4… 2 KB');
  });

  it('redraws the bar in place in a terminal and prints it once in a log', () => {
    const tty: string[] = [];
    const a = stepPrinter({
      out: { write: (t) => tty.push(t) },
      tty: true,
      paint: plain,
      version: '1',
    });
    a.progress(0, 10);
    a.progress(10, 10);
    a.step('Installing…');
    expect(tty.join('')).toContain(
      '\r\x1b[2KDownloading 1 (10 B) ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ 100%\nInstalling…\n',
    );
    const log: string[] = [];
    const b = stepPrinter({
      out: { write: (t) => log.push(t) },
      tty: false,
      paint: plain,
      version: '1',
    });
    b.progress(0, 10);
    b.progress(10, 10);
    b.finish();
    expect(log).toEqual(['Downloading 1 (10 B) ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ 100%\n']);
  });
});

describe('studio_status', () => {
  const status = async (mcp: { tools: number } | null) => {
    const tool = studioTools(
      new Bridge('BCDF-GHJK'),
      () => null,
      () => mcp,
    ).find((t) => t.name === 'studio_status');
    return (await tool!.run({})) as Record<string, unknown>;
  };

  it('counts a connected Roblox Studio MCP as Studio connected', async () => {
    const result = await status({ tools: 10 });
    expect(result.connected).toBe(true);
    expect(result.via).toEqual(['roblox_studio_mcp']);
    expect(result.pluginConnected).toBe(false);
    expect(String(result.note)).toContain('Do not tell the person Studio is disconnected');
  });

  it('says not connected when neither is there', async () => {
    const result = await status(null);
    expect(result.connected).toBe(false);
    expect(result.via).toEqual([]);
  });
});
