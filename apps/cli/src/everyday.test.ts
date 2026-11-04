import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LONG_REPLY_MS, makeAlerts } from './alerts.js';
import { timeAgo } from './chat-command.js';
import { doctorText, runDoctor, type DoctorDeps } from './doctor.js';
import { addHistory, fromInput, readHistory, searchHistory } from './history.js';
import { addNote, findNotes, notesPrompt, MAX_NOTES } from './project-notes.js';
import { restartSelf } from './restart.js';
import { SessionCost } from './session-cost.js';
import { sessionTitle } from './sessions.js';
import { makePaint } from './tui.js';
import { localSdk } from './update.js';
import { CLI_VERSION } from './version.js';

const plain = makePaint(false);
const temp = () => mkdtempSync(join(tmpdir(), 'shiplua-everyday-'));

describe('restart after an update', () => {
  it('starts the new file with the same arguments and passes its exit code on', async () => {
    const calls: unknown[][] = [];
    const run = ((...args: unknown[]) => {
      calls.push(args);
      const child = new EventEmitter();
      setImmediate(() => child.emit('exit', 3));
      return child;
    }) as never;
    expect(await restartSelf('/home/a/.shiplua/bin/shiplua.mjs', ['chat'], run)).toBe(3);
    expect(calls[0]?.[0]).toBe(process.execPath);
    expect(calls[0]?.[1]).toEqual(['/home/a/.shiplua/bin/shiplua.mjs', 'chat']);
    expect((calls[0]?.[2] as { stdio: string }).stdio).toBe('inherit');
  });
});

describe('SHIPLUA.md', () => {
  it('is found in the folder or a parent, and capped', () => {
    const root = temp();
    const deep = join(root, 'src', 'server');
    mkdirSync(deep, { recursive: true });
    expect(findNotes(deep)).toBeNull();
    writeFileSync(
      join(root, 'SHIPLUA.md'),
      `Simulator game.\nNever rename DataStore keys.\n${'x'.repeat(MAX_NOTES)}`,
    );
    const notes = findNotes(deep);
    expect(notes?.path).toBe(join(root, 'SHIPLUA.md'));
    expect(notes?.truncated).toBe(true);
    expect(notes?.text.length).toBeLessThanOrEqual(MAX_NOTES);
    expect(notesPrompt(notes!)).toContain('Never rename DataStore keys');
  });

  it('/memory add starts the file, then appends', () => {
    const root = temp();
    const path = addNote(root, 'never  touch   the shop prices', null);
    addNote(root, 'tycoon genre', findNotes(root));
    const text = readFileSync(path, 'utf8');
    expect(text).toContain('# SHIPLUA.md');
    expect(text).toContain('- never touch the shop prices\n- tycoon genre\n');
  });

  it('never names a session after the notes', () => {
    expect(
      sessionTitle([
        {
          role: 'user',
          content: [
            { type: 'text', text: "The person's notes for this game, from SHIPLUA.md: …" },
            { type: 'text', text: 'why do players leave?' },
          ],
        },
      ]),
    ).toBe('why do players leave?');
  });
});

describe('prompt history', () => {
  it('keeps the newest first, without duplicates or keys, across sessions', () => {
    const home = temp();
    let history = readHistory(home);
    history = addHistory(home, history, 'why do players leave?');
    history = addHistory(home, history, '/credits');
    history = addHistory(home, history, 'why do players leave?');
    history = addHistory(home, history, 'use sk-ant-abcdefghijklmnop');
    expect(readHistory(home)).toEqual(['why do players leave?', '/credits']);
    expect(searchHistory(history, 'PLAYERS')).toEqual(['why do players leave?']);
  });

  it('turns pasted line breaks back into real ones', () => {
    expect(fromInput('first line ↵ second line')).toBe('first line\nsecond line');
  });
});

describe('alerts', () => {
  it('names the state in the window title and rings only when it matters', () => {
    const written: string[] = [];
    const alerts = makeAlerts({ write: (text) => written.push(text) });
    alerts.set('working');
    alerts.set('done', 1_000);
    alerts.set('done', LONG_REPLY_MS);
    alerts.set('waiting');
    expect(written[0]).toBe('\x1b]0;shipLua · working…\x07');
    expect(written[1]?.endsWith('\x07\x07')).toBe(false);
    expect(written[2]?.endsWith('\x07\x07')).toBe(true);
    expect(written[3]).toContain('waiting for you');
    alerts.enabled = false;
    alerts.set('waiting');
    expect(written[4]?.endsWith('\x07\x07')).toBe(false);
  });
});

describe('/cost', () => {
  it('adds up the session', () => {
    const cost = new SessionCost();
    cost.add({ tokens: 1200, creditsUsed: 3, ms: 4000, counted: true });
    cost.add({ tokens: 800, creditsUsed: 1, ms: 2000, counted: true });
    expect(cost.lines()[0]).toBe('This session: 2 replies · 2,000 tokens · 4 credits used');
    cost.add({ tokens: 1, creditsUsed: 0, ms: 1, counted: false });
    expect(cost.lines()[0]).toContain('not counted (staff)');
    expect(timeAgo(5 * 60_000)).toBe('5 min ago');
    expect(timeAgo(3 * 60 * 60_000)).toBe('3 h ago');
  });
});

describe('/doctor', () => {
  const deps = (over: Partial<DoctorDeps> = {}): DoctorDeps => ({
    signedIn: () => Promise.resolve({ plan: 'Pro', allowed: true, reason: null }),
    latest: () => Promise.resolve(CLI_VERSION),
    bridge: () => ({ listening: true, port: 47615, pluginConnected: true, code: 'BCDF-GHJK' }),
    studioMcp: () => 10,
    sdk: () => ({ found: true, detail: '0.4.0 in wally.toml' }),
    nodeVersion: '22.1.0',
    ...over,
  });

  it('says nothing is broken when all is well', async () => {
    const lines = await runDoctor(deps());
    expect(lines.every((line) => line.ok === true)).toBe(true);
    expect(doctorText(lines, plain).at(-1)).toBe('Nothing is broken.');
  });

  it('gives the fix for each problem, and never crashes on one', async () => {
    const lines = await runDoctor(
      deps({
        nodeVersion: '18.0.0',
        latest: () => Promise.resolve('999.0.0'),
        signedIn: () => Promise.reject(new Error('signed out · run shiplua login')),
        bridge: () => ({ listening: false, port: 47615, pluginConnected: false, code: 'X' }),
        studioMcp: () => null,
      }),
    );
    const text = doctorText(lines, plain).join('\n');
    expect(text).toContain('✗ Node.js');
    expect(text).toContain('→ shiplua update');
    expect(text).toContain('signed out · run shiplua login');
    expect(text).toContain('port 47615 is in use');
    expect(text).toContain('· Roblox Studio MCP');
    expect(text).toContain('4 things need fixing.');
  });

  it('reads the SDK version in this folder', () => {
    const root = temp();
    expect(localSdk(root).found).toBe(false);
    writeFileSync(join(root, 'wally.toml'), '[dependencies]\nShipLua = "shiplua/shiplua@0.3.0"\n');
    expect(localSdk(root, '0.4.0')).toEqual({
      found: true,
      detail: '0.3.0 in wally.toml, 0.4.0 is out: shiplua update',
    });
  });
});
