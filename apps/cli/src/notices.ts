import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Remote } from './remote.js';
import { isNewer } from './update.js';
import { CLI_VERSION } from './version.js';

/**
 * Update notices: the latest CLI version, checked at most once a day, and the Studio plugin
 * version the bridge last saw (so `shiplua update` can tell whether the plugin is current).
 * Kept in `<home>/state.json`; a missing or broken file just means "not known yet".
 */

export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
/** A slow site must not hold up the command the person ran. */
const CHECK_TIMEOUT_MS = 3_000;

export interface CliState {
  /** When the site was last asked for versions (epoch ms). */
  checkedAt?: number;
  latestCli?: string;
  /** The plugin version the bridge last saw, e.g. "0.8.1". */
  pluginVersion?: string;
  /** A CLI version the person chose to skip in the agent's update prompt. */
  skippedCli?: string;
  /** "Don't ask again" in the agent's update prompt: it only mentions new versions after that. */
  neverAskCli?: boolean;
}

const file = (home: string) => join(home, 'state.json');

export function readState(home: string): CliState {
  try {
    const value = JSON.parse(readFileSync(file(home), 'utf8')) as unknown;
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

export function writeState(home: string, patch: CliState): void {
  try {
    mkdirSync(home, { recursive: true });
    const temp = `${file(home)}.tmp`;
    writeFileSync(temp, JSON.stringify({ ...readState(home), ...patch }));
    renameSync(temp, file(home));
  } catch {
    // A read-only home only means the check runs again next time.
  }
}

export function updateNotice(latest: string | undefined): string | null {
  return latest && isNewer(latest, CLI_VERSION)
    ? `shiplua ${latest} is out, run \`shiplua update\``
    : null;
}

/** The newest CLI version: from the site at most once a day, else from the last check. */
export async function latestCli(
  home: string,
  remote: Remote,
  now = Date.now(),
): Promise<string | undefined> {
  const state = readState(home);
  if (state.checkedAt && now - state.checkedAt < CHECK_EVERY_MS) return state.latestCli;
  try {
    const versions = await Promise.race([
      remote.versions(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS).unref(),
      ),
    ]);
    writeState(home, { checkedAt: now, latestCli: versions.cli.version });
    return versions.cli.version;
  } catch {
    // Offline: remember the attempt so every command doesn't wait on the network again today.
    writeState(home, { checkedAt: now });
    return state.latestCli;
  }
}

/** Saves the plugin version the bridge saw, only when it changed. */
export function rememberPluginVersion(home: string, version: string | null): void {
  if (version && /^\d+(\.\d+){0,3}$/.test(version) && readState(home).pluginVersion !== version) {
    writeState(home, { pluginVersion: version });
  }
}
