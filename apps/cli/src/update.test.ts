import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { CliConfig } from './config.js';
import type { Remote, Versions } from './remote.js';
import {
  findSdkFolders,
  pluginLine,
  sdkSearchSkipped,
  updateCli,
  updateSdk,
  updateWally,
} from './update.js';
import { CLI_VERSION } from './version.js';

const versions: Versions = {
  cli: { version: '9.0.0', sha256: 'x', url: 'https://shiplua.com/cli/shiplua.mjs' },
  plugin: {
    version: '0.8.0',
    download: 'https://shiplua.com/studio/ShipLua.rbxmx',
    windows:
      'irm https://shiplua.com/studio/install.ps1 -OutFile $env:TEMP\\shiplua-plugin-install.ps1\npowershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-plugin-install.ps1',
    mac: 'curl -fsSL https://shiplua.com/studio/install.sh | sh',
  },
  sdk: { version: '0.3.0', files: 'https://shiplua.com/sdk/shiplua-sdk.json' },
};

const remote = {
  sdkFiles: vi.fn(() =>
    Promise.resolve({
      version: '0.3.0',
      files: {
        'ShipLua/init.luau': 'return {}',
        'ShipLua/Config.luau': 'local SDK_VERSION = "0.3.0"',
        '../escape.luau': 'nope',
      },
    }),
  ),
} as unknown as Remote;

describe('shiplua update', () => {
  it('bumps wally.toml once, then reports it as current', () => {
    const root = mkdtempSync(join(tmpdir(), 'shiplua-wally-'));
    writeFileSync(join(root, 'wally.toml'), '[dependencies]\nShipLua = "shiplua/shiplua@0.2.0"\n');
    expect(updateWally(root, '0.3.0')?.status).toBe('updated');
    expect(readFileSync(join(root, 'wally.toml'), 'utf8')).toContain('shiplua/shiplua@0.3.0');
    expect(updateWally(root, '0.3.0')?.status).toBe('current');
  });

  it('updates SDK files kept in the project and is idempotent', async () => {
    const root = mkdtempSync(join(tmpdir(), 'shiplua-sdk-'));
    const dir = join(root, 'src', 'server', 'ShipLua');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'Config.luau'), 'local SDK_VERSION = "0.2.0"');
    expect(findSdkFolders(root)).toEqual([{ dir, version: '0.2.0' }]);
    const first = await updateSdk(root, remote, versions);
    expect(first).toEqual([expect.objectContaining({ status: 'updated' })]);
    expect(readFileSync(join(dir, 'Config.luau'), 'utf8')).toContain('0.3.0');
    expect(readFileSync(join(dir, 'init.luau'), 'utf8')).toBe('return {}');
    const second = await updateSdk(root, remote, versions);
    expect(second).toEqual([expect.objectContaining({ status: 'current' })]);
  });

  it('says where the SDK comes from when there is none', async () => {
    const root = mkdtempSync(join(tmpdir(), 'shiplua-none-'));
    const lines = await updateSdk(root, remote, versions);
    expect(lines).toEqual([expect.objectContaining({ status: 'not_found' })]);
  });

  it('does not search the home folder or a drive root, and stops a big search early', () => {
    const home = mkdtempSync(join(tmpdir(), 'shiplua-homedir-'));
    expect(sdkSearchSkipped(home, home)).toBe('your home folder');
    expect(sdkSearchSkipped('/', home)).toBe('a drive root');
    expect(sdkSearchSkipped(join(home, 'MyGame'), home)).toBeNull();

    const root = mkdtempSync(join(tmpdir(), 'shiplua-big-'));
    for (let i = 0; i < 20; i += 1) mkdirSync(join(root, `folder${i}`));
    const late = join(root, 'folder19', 'ShipLua');
    mkdirSync(late);
    writeFileSync(join(late, 'Config.luau'), 'local SDK_VERSION = "0.2.0"');
    expect(findSdkFolders(root, 0, { left: 5 })).toEqual([]);
    expect(findSdkFolders(root)).toHaveLength(1);
    // AppData is never walked.
    const appData = join(root, 'AppData', 'ShipLua');
    mkdirSync(appData, { recursive: true });
    writeFileSync(join(appData, 'Config.luau'), 'local SDK_VERSION = "0.2.0"');
    expect(findSdkFolders(root)).toHaveLength(1);
  });

  it('only replaces the installed CLI copy, and reports the plugin with its link', async () => {
    const home = mkdtempSync(join(tmpdir(), 'shiplua-home-'));
    const config: CliConfig = {
      site: 'https://shiplua.com',
      token: null,
      tokenSource: null,
      projectId: null,
      bridgePort: 47615,
      anthropicKey: null,
      aiCli: null,
      model: 'claude-opus-5-5',
      home,
    };
    const current = await updateCli(
      config,
      remote,
      { ...versions, cli: { ...versions.cli, version: CLI_VERSION } },
      '/x',
    );
    expect(current.status).toBe('current');
    const elsewhere = await updateCli(config, remote, versions, '/usr/local/lib/shiplua.mjs');
    expect(elsewhere.status).toBe('manual');
    expect(elsewhere.message).toContain('https://shiplua.com/cli/install');

    const download = vi.fn(() => Promise.resolve(Buffer.from('tampered')));
    const installed = join(home, 'bin', 'shiplua.mjs');
    mkdirSync(join(home, 'bin'), { recursive: true });
    writeFileSync(installed, 'old');
    const failed = await updateCli(config, { download } as unknown as Remote, versions, installed);
    expect(failed.status).toBe('failed');
    expect(readFileSync(installed, 'utf8')).toBe('old');

    expect(pluginLine(versions, '0.7.0').message).toContain('restart Roblox Studio');
    expect(pluginLine(versions, '0.8.0').status).toBe('current');
    // Unknown version (Studio never connected): no "reinstall", just how to compare.
    expect(pluginLine(versions, null).message).toContain("shipLua panel's title");
  });
});
