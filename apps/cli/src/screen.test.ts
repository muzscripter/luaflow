import { describe, expect, it } from 'vitest';
import { Screen, type Bottom } from './screen.js';

function setup() {
  let written = '';
  const parts: Bottom = { spinner: null, menu: [], rule: '---', idle: '>', status: 'status' };
  const screen = new Screen(
    { write: (text: string) => (written += text) },
    () => ({ rows: 20, cols: 40 }),
    () => parts,
  );
  return {
    screen,
    parts,
    take: () => {
      const out = written;
      written = '';
      return out;
    },
  };
}

describe('pinned screen', () => {
  it('keeps the prompt box on the last four rows and scrolls the chat above it', () => {
    const { screen, take } = setup();
    screen.open();
    const opened = take();
    expect(opened).toContain('\x1b[1;16r');
    expect(opened).toContain('\x1b[17;1H\x1b[2K---');
    expect(opened).toContain('\x1b[18;1H\x1b[2K>');
    expect(opened).toContain('\x1b[20;1H\x1b[2Kstatus');
    screen.print('hello');
    expect(take()).toContain('\x1b[1;1Hhello\r\n');
    screen.print('x'.repeat(50));
    // 50 characters wrap onto two rows at 40 columns.
    screen.print('next');
    expect(take()).toContain('\x1b[4;1Hnext');
  });

  it('pushes the chat up when the menu opens over it, and clears freed rows when it closes', () => {
    const { screen, parts, take } = setup();
    screen.open();
    for (let i = 0; i < 14; i++) screen.print(`line ${i}`);
    take();
    parts.menu = ['/a', '/b', '/c'];
    screen.layout();
    const opened = take();
    // Content ended on row 14; the chat area shrinks to 13 rows, so it scrolls one row first.
    expect(opened).toContain('\x1b[1;16r\x1b[16;1H\n');
    expect(opened).toContain('\x1b[1;13r');
    expect(opened).toContain('\x1b[14;1H\x1b[2K/a');
    parts.menu = [];
    screen.layout();
    const closed = take();
    expect(closed).toContain('\x1b[1;16r');
    expect(closed).toContain('\x1b[14;1H\x1b[2K');
  });

  it('puts the terminal back on close', () => {
    const { screen, take } = setup();
    screen.open();
    take();
    screen.close();
    expect(take()).toBe('\x1b[r\x1b[20;1H\r\n');
  });
});
