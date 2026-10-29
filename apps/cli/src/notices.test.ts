import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  CHECK_EVERY_MS,
  latestCli,
  readState,
  rememberPluginVersion,
  updateNotice,
} from './notices.js';
import type { Remote } from './remote.js';
import { CLI_VERSION } from './version.js';

const home = () => mkdtempSync(join(tmpdir(), 'shiplua-notices-'));
const remoteWith = (version: string) => {
  const versions = vi.fn(() => Promise.resolve({ cli: { version } }));
  return { remote: { versions } as unknown as Remote, versions };
};

describe('update notices', () => {
  it('asks the site at most once a day and remembers the answer', async () => {
    const dir = home();
    const { remote, versions } = remoteWith('9.0.0');
    expect(await latestCli(dir, remote, 1_000)).toBe('9.0.0');
    expect(await latestCli(dir, remote, 1_000 + CHECK_EVERY_MS - 1)).toBe('9.0.0');
    expect(versions).toHaveBeenCalledTimes(1);
    await latestCli(dir, remote, 1_000 + CHECK_EVERY_MS);
    expect(versions).toHaveBeenCalledTimes(2);
  });

  it('waits a day after a failed check and keeps the last known version', async () => {
    const dir = home();
    await latestCli(dir, remoteWith('9.0.0').remote, 0);
    const offline = vi.fn(() => Promise.reject(new Error('offline')));
    const remote = { versions: offline } as unknown as Remote;
    expect(await latestCli(dir, remote, CHECK_EVERY_MS)).toBe('9.0.0');
    expect(await latestCli(dir, remote, CHECK_EVERY_MS + 1)).toBe('9.0.0');
    expect(offline).toHaveBeenCalledTimes(1);
  });

  it('says how to update only when a newer version is out', () => {
    expect(updateNotice('999.0.0')).toBe('shiplua 999.0.0 is out, run `shiplua update`');
    expect(updateNotice(CLI_VERSION)).toBeNull();
    expect(updateNotice(undefined)).toBeNull();
  });

  it('keeps the plugin version the bridge saw, ignoring anything that is not a version', () => {
    const dir = home();
    rememberPluginVersion(dir, '0.8.1');
    rememberPluginVersion(dir, null);
    rememberPluginVersion(dir, '../../etc');
    expect(readState(dir).pluginVersion).toBe('0.8.1');
  });
});
