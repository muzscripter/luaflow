import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Cancelled, runAgent, type Backend, type Turn } from './chat.js';
import { readConfig } from './config.js';
import { readState } from './notices.js';
import type { Remote } from './remote.js';
import {
  banner,
  creditWarning,
  makePaint,
  modelName,
  statusBar,
  visible,
  watchingText,
} from './tui.js';
import { offerUpdate, updatePlan, wantsOffer } from './update-prompt.js';
import { watching } from './watch.js';

const plain = makePaint(false);

describe('tui', () => {
  it('names models the way people say them', () => {
    expect(modelName('claude-haiku-5-5')).toBe('Haiku 5.5');
    expect(modelName('claude-opus-5')).toBe('Opus 5');
    expect(modelName('gpt-x')).toBe('gpt-x');
    expect(modelName(null)).toBe('');
  });

  it('prints the banner with the folder shortened to ~', () => {
    const lines = banner(
      { version: '0.4.0', detail: 'Haiku 5.5 · Pro plan', cwd: '/home/a/game', home: '/home/a' },
      plain,
    );
    expect(lines[0]).toContain('shipLua v0.4.0');
    expect(lines[1]).toContain('Haiku 5.5 · Pro plan');
    expect(lines[2]).toContain('~/game');
  });

  it('puts the mode left and what it watches right, at the terminal width', () => {
    const watch = { studios: 1, games: 3, playing: 1284 };
    expect(watchingText(watch)).toBe('Watching 1 studio · 3 games · 1,284 playing');
    expect(watchingText({ studios: 2, games: 1, playing: null })).toBe(
      'Watching 2 studios · 1 game',
    );
    const line = statusBar('shipLua credits · Haiku 5.5', watch, 90, makePaint(true));
    expect(visible(line)).toBe(89);
    expect(statusBar('mode', null, 90, plain)).toBe(' ⏵⏵ mode');
  });

  it('turns colour off unless asked', () => {
    expect(plain.accent('x')).toBe('x');
    expect(makePaint(true).accent('x')).not.toBe('x');
  });

  it('warns when credits run low or the monthly cap is close', () => {
    expect(creditWarning({ available: 400, spentThisPeriod: 100, hardCap: null })).toBeNull();
    expect(creditWarning({ available: 12, spentThisPeriod: 0, hardCap: null })).toContain(
      'Running low: 12',
    );
    expect(creditWarning({ available: 40, spentThisPeriod: 500, hardCap: null })).toContain(
      'Running low',
    );
    expect(creditWarning({ available: 300, spentThisPeriod: 460, hardCap: 500 })).toContain(
      '460 of your 500',
    );
    expect(creditWarning({ available: 0, spentThisPeriod: 9, hardCap: null })).toContain(
      'out of shipLua credits',
    );
  });
});

describe('watching', () => {
  it('counts the games and the people playing them', async () => {
    const remote = {
      callTool: () =>
        Promise.resolve({
          experiences: [
            { robloxUniverseId: '111' },
            { robloxUniverseId: '222' },
            { robloxUniverseId: null },
          ],
        }),
    } as unknown as Remote;
    const fetcher = vi.fn((url: string) => {
      expect(url).toContain('universeIds=111,222');
      return Promise.resolve(
        new Response(JSON.stringify({ data: [{ playing: 1000 }, { playing: 284 }] })),
      );
    });
    expect(await watching(remote, fetcher as unknown as typeof fetch)).toEqual({
      studios: 1,
      games: 3,
      playing: 1284,
    });
  });

  it('leaves the players out when Roblox does not answer', async () => {
    const remote = {
      callTool: () => Promise.resolve({ experiences: [{ robloxUniverseId: '1' }] }),
    } as unknown as Remote;
    const fetcher = () => Promise.reject(new Error('offline'));
    expect(await watching(remote, fetcher as unknown as typeof fetch)).toEqual({
      studios: 1,
      games: 1,
      playing: null,
    });
  });
});

describe('runAgent and Ctrl+C', () => {
  it('stops before the next tool once cancelled', async () => {
    const controller = new AbortController();
    const ran = vi.fn(() => Promise.resolve({}));
    const turn: Turn = {
      content: [{ type: 'tool_use', id: 't1', name: 'edit', input: {} }],
      model: 'm',
      inputTokens: 1,
      outputTokens: 1,
      creditsLeft: null,
    };
    const backend: Backend = {
      label: 'x',
      mode: 'credits',
      turn: () => {
        controller.abort();
        return Promise.resolve(turn);
      },
    };
    const tools = [
      {
        name: 'edit',
        title: 'edit',
        description: 'edit',
        inputSchema: { type: 'object' as const, properties: {} },
        readOnly: false,
        run: ran,
      },
    ];
    await expect(
      runAgent(
        backend,
        tools,
        [],
        () => undefined,
        () => undefined,
        controller.signal,
      ),
    ).rejects.toBeInstanceOf(Cancelled);
    expect(ran).not.toHaveBeenCalled();
  });
});

describe('update prompt', () => {
  const setup = (answer: number | null) => {
    const home = mkdtempSync(join(tmpdir(), 'shiplua-update-'));
    const config = readConfig({ SHIPLUA_HOME: home });
    const said: string[] = [];
    const remote = { versions: vi.fn() } as unknown as Remote;
    const run = () =>
      offerUpdate({
        config,
        remote,
        latest: '99.0.0',
        self: join(home, 'bin', 'shiplua.mjs'),
        choose: () => Promise.resolve(answer),
        say: (text) => said.push(text),
        paint: plain,
      });
    return { home, config, said, remote, run };
  };

  it('says what it will run before asking', () => {
    const { config, home } = setup(1);
    const plan = updatePlan(config, join(home, 'bin', 'shiplua.mjs'), '99.0.0');
    expect(plan[0]).toBe('It runs: shiplua update');
    expect(plan.join('\n')).toContain('SHA-256');
    const manual = updatePlan(config, '/usr/local/lib/shiplua.mjs', '99.0.0');
    expect(manual.join('\n')).toContain('install');
  });

  it('downloads nothing on No and asks again next time', async () => {
    const { home, said, remote, run } = setup(1);
    expect(await run()).toBe('declined');
    expect(remote.versions).not.toHaveBeenCalled();
    expect(said.join('\n')).toContain('It will run: shiplua update');
    expect(wantsOffer(home, '99.0.0')).toBe(true);
  });

  it('stays quiet about a skipped version', async () => {
    const { home, remote, run } = setup(2);
    expect(await run()).toBe('skipped');
    expect(remote.versions).not.toHaveBeenCalled();
    expect(readState(home).skippedCli).toBe('99.0.0');
    expect(wantsOffer(home, '99.0.0')).toBe(false);
    expect(wantsOffer(home, '99.0.1')).toBe(true);
  });

  it("never asks again after Don't ask again, but still mentions new versions", async () => {
    const { home, said, run } = setup(3);
    expect(await run()).toBe('never');
    expect(readState(home).neverAskCli).toBe(true);
    expect(wantsOffer(home, '99.0.1')).toBe(false);
    said.length = 0;
    expect(await run()).toBe('none');
    expect(said.join('\n')).toContain('shiplua 99.0.0 is out · shiplua update installs it');
  });

  it('treats Esc as No', async () => {
    const { home, run } = setup(null);
    expect(await run()).toBe('declined');
    expect(wantsOffer(home, '99.0.0')).toBe(true);
  });

  it('downloads with progress after Yes and says Done', async () => {
    const home = mkdtempSync(join(tmpdir(), 'shiplua-update-'));
    const config = readConfig({ SHIPLUA_HOME: home });
    const file = Buffer.from('new cli');
    const sha256 = createHash('sha256').update(file).digest('hex');
    const bin = join(home, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'shiplua.mjs'), 'old');
    const remote = {
      versions: () =>
        Promise.resolve({ cli: { version: '99.0.0', url: `${config.site}/cli/x.mjs`, sha256 } }),
      download: (_url: string, onProgress?: (r: number, t: number | null) => void) => {
        onProgress?.(3, 7);
        onProgress?.(7, 7);
        return Promise.resolve(file);
      },
    } as unknown as Remote;
    const said: string[] = [];
    const result = await offerUpdate({
      config,
      remote,
      latest: '99.0.0',
      self: join(bin, 'shiplua.mjs'),
      choose: () => Promise.resolve(0),
      say: (text) => said.push(text),
      paint: plain,
    });
    expect(result).toBe('updated');
    const text = said.join('\n');
    expect(text).toContain('Downloading 99.0.0 (7 B) ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓ 100%');
    expect(text).toContain('Installing');
    expect(text).toMatch(/Done: [\d.]+ → 99\.0\.0/);
  });
});
