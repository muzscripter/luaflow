import { createHash } from 'node:crypto';
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, parse, relative, resolve } from 'node:path';
import type { CliConfig } from './config.js';
import type { UpdateReport } from './progress.js';
import type { Remote, Versions } from './remote.js';
import { CLI_VERSION } from './version.js';

/**
 * `shiplua update`: the SDK in this project (wally.toml, or SDK files kept in the project) and
 * this CLI itself. Running it twice changes nothing the second time. The Studio plugin is only
 * reported: Studio loads plugins at start, so it is installed with the link and a restart.
 */

export function isNewer(latest: string, installed: string): boolean {
  const a = (latest.match(/\d+/g) ?? []).map(Number);
  const b = (installed.match(/\d+/g) ?? []).map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

export interface UpdateLine {
  component: 'cli' | 'sdk' | 'plugin';
  status: 'updated' | 'current' | 'not_found' | 'manual' | 'failed';
  message: string;
}

const WALLY_LINE = /^(\s*[A-Za-z_][\w-]*\s*=\s*")shiplua\/shiplua@([^"]+)(")/m;
const SKIP = new Set([
  'node_modules',
  '.git',
  'Packages',
  'ServerPackages',
  'DevPackages',
  '_Index',
  // Big system and app folders that never hold a game project. Without these, running in the
  // home folder walked all of AppData (and OneDrive) and looked stuck.
  'AppData',
  'Library',
  'Applications',
  'OneDrive',
  'Windows',
  'Program Files',
  'Program Files (x86)',
  'ProgramData',
  '$Recycle.Bin',
  'System Volume Information',
]);

/** Folders read at most per search, so a big folder answers in about a second, not minutes. */
export const SDK_SEARCH_LIMIT = 3000;

/**
 * Why this folder is not searched for SDK files, or null to search it: the home folder and a
 * drive root hold everything on the computer, not one game.
 */
export function sdkSearchSkipped(root: string, home = homedir()): string | null {
  const here = resolve(root);
  if (here === resolve(home)) return 'your home folder';
  if (parse(here).root === here || dirname(here) === here) return 'a drive root';
  return null;
}

/** Bumps shiplua/shiplua in wally.toml; `wally install` then fetches it. */
export function updateWally(root: string, latest: string): UpdateLine | null {
  const file = join(root, 'wally.toml');
  if (!existsSync(file)) return null;
  const text = readFileSync(file, 'utf8');
  const match = WALLY_LINE.exec(text);
  if (!match?.[2]) return null;
  const current = match[2].replace(/^[~^=]/, '');
  if (!isNewer(latest, current)) {
    return {
      component: 'sdk',
      status: 'current',
      message: `wally.toml already has shipLua SDK ${current}.`,
    };
  }
  writeFileSync(file, text.replace(WALLY_LINE, `$1shiplua/shiplua@${latest}$3`));
  return {
    component: 'sdk',
    status: 'updated',
    message: `wally.toml: shipLua SDK ${current} → ${latest}. Run "wally install" to fetch it.`,
  };
}

/** Folders named ShipLua whose Config.luau has SDK_VERSION: SDK files kept in the project. */
export function findSdkFolders(
  root: string,
  depth = 0,
  budget: { left: number } = { left: SDK_SEARCH_LIMIT },
): { dir: string; version: string }[] {
  if (depth > 8 || budget.left <= 0) return [];
  budget.left -= 1;
  const found: { dir: string; version: string }[] = [];
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return found;
  }
  for (const name of names) {
    if (SKIP.has(name) || name.startsWith('.')) continue;
    const full = join(root, name);
    try {
      if (!statSync(full).isDirectory()) continue;
    } catch {
      continue;
    }
    const config = ['Config.luau', 'Config.lua']
      .map((f) => join(full, f))
      .find((f) => existsSync(f));
    const version =
      config && name.toLowerCase() === 'shiplua'
        ? /SDK_VERSION\s*=\s*"([^"]+)"/.exec(readFileSync(config, 'utf8'))?.[1]
        : undefined;
    if (version) found.push({ dir: full, version });
    else found.push(...findSdkFolders(full, depth + 1, budget));
  }
  return found;
}

/** Writes the SDK files into `dir` (a ShipLua folder), each through a temporary file. */
export function writeSdk(dir: string, files: Record<string, string>): number {
  let written = 0;
  for (const [name, source] of Object.entries(files)) {
    const relativeName = name.replace(/^ShipLua\//, '');
    if (!/^[A-Za-z]+\.luau$/.test(relativeName)) continue;
    const target = join(dir, relativeName);
    writeFileSync(`${target}.shiplua-tmp`, source);
    renameSync(`${target}.shiplua-tmp`, target);
    written += 1;
  }
  return written;
}

export async function updateSdk(
  root: string,
  remote: Remote,
  versions: Versions,
): Promise<UpdateLine[]> {
  const lines: UpdateLine[] = [];
  const wally = updateWally(root, versions.sdk.version);
  if (wally) lines.push(wally);
  const skipped = sdkSearchSkipped(root);
  if (skipped) {
    if (lines.length === 0) {
      lines.push({
        component: 'sdk',
        status: 'not_found',
        message: `SDK: not checked in ${skipped}. Run shiplua update inside a game's project folder to update its SDK.`,
      });
    }
    return lines;
  }
  const folders = findSdkFolders(root);
  const stale = folders.filter((folder) => isNewer(versions.sdk.version, folder.version));
  for (const folder of folders.filter((f) => !stale.includes(f))) {
    lines.push({
      component: 'sdk',
      status: 'current',
      message: `${relative(root, folder.dir)} already has shipLua SDK ${folder.version}.`,
    });
  }
  if (stale.length > 0) {
    const sdk = await remote.sdkFiles();
    for (const folder of stale) {
      const count = writeSdk(folder.dir, sdk.files);
      lines.push({
        component: 'sdk',
        status: 'updated',
        message: `${relative(root, folder.dir)}: shipLua SDK ${folder.version} → ${sdk.version} (${count} files).`,
      });
    }
  }
  if (lines.length === 0) {
    lines.push({
      component: 'sdk',
      status: 'not_found',
      message: 'SDK: none in this folder. In Studio, the shipLua plugin installs and updates it.',
    });
  }
  return lines;
}

/** The commands that reinstall shiplua by hand, for this computer. */
export function manualInstall(site: string): string[] {
  return process.platform === 'win32'
    ? [
        `irm ${site}/cli/install.ps1 -OutFile $env:TEMP\\shiplua-install.ps1`,
        `powershell -ExecutionPolicy Bypass -File $env:TEMP\\shiplua-install.ps1`,
      ]
    : [`curl -fsSL ${site}/cli/install.sh | sh`];
}

/** Replaces the installed CLI file after checking its SHA-256. Only the installed copy updates. */
export async function updateCli(
  config: CliConfig,
  remote: Remote,
  versions: Versions,
  self: string,
  /** Says what is happening while it downloads, checks and installs. */
  report: UpdateReport = {},
): Promise<UpdateLine> {
  if (!isNewer(versions.cli.version, CLI_VERSION)) {
    return {
      component: 'cli',
      status: 'current',
      message: `shiplua ${CLI_VERSION} is the latest.`,
    };
  }
  const installed = resolve(self);
  if (!installed.startsWith(resolve(config.home))) {
    return {
      component: 'cli',
      status: 'manual',
      message: `shiplua ${versions.cli.version} is out. This copy was not installed by the shipLua installer; reinstall with:\n${manualInstall(config.site).join('\n')}`,
    };
  }
  report.step?.(`Updating shiplua ${CLI_VERSION} → ${versions.cli.version}`);
  const file = await remote.download(
    versions.cli.url,
    report.progress ? (received, total) => report.progress?.(received, total) : undefined,
  );
  report.step?.('Checking the download’s SHA-256…');
  const sha = createHash('sha256').update(file).digest('hex');
  if (sha !== versions.cli.sha256) {
    return {
      component: 'cli',
      status: 'failed',
      message: `The downloaded CLI did not match its checksum, so nothing was changed. Try again, or reinstall by hand:\n${manualInstall(config.site).join('\n')}`,
    };
  }
  report.step?.('Installing…');
  const temp = join(dirname(installed), `.shiplua-${versions.cli.version}.mjs`);
  writeFileSync(temp, file, { mode: 0o755 });
  renameSync(temp, installed);
  return {
    component: 'cli',
    status: 'updated',
    message: `Done: shiplua ${CLI_VERSION} → ${versions.cli.version}. Restart shiplua (and your AI tool, if it runs "shiplua mcp") to use it.`,
  };
}

export function pluginLine(versions: Versions, installed: string | null): UpdateLine {
  if (installed && !isNewer(versions.plugin.version, installed)) {
    return {
      component: 'plugin',
      status: 'current',
      message: `Studio plugin ${installed} is the latest.`,
    };
  }
  if (!installed) {
    return {
      component: 'plugin',
      status: 'manual',
      message: `Studio plugin: the latest is ${versions.plugin.version}. Yours shows in the shipLua panel's title (shipLua v…). If it is older, install it from ${versions.plugin.download}, then restart Roblox Studio.`,
    };
  }
  return {
    component: 'plugin',
    status: 'manual',
    message: `Studio plugin ${installed} → ${versions.plugin.version}: install it from ${versions.plugin.download} (or run ${process.platform === 'win32' ? versions.plugin.windows : versions.plugin.mac}), then restart Roblox Studio.`,
  };
}

/** For /doctor: whether this folder has the shipLua SDK (wally.toml entry or a ShipLua folder). */
export function localSdk(root: string, latest?: string): { found: boolean; detail: string } {
  try {
    const wally = existsSync(join(root, 'wally.toml'))
      ? WALLY_LINE.exec(readFileSync(join(root, 'wally.toml'), 'utf8'))?.[2]?.replace(/^[~^=]/, '')
      : undefined;
    const folder = sdkSearchSkipped(root) ? undefined : findSdkFolders(root)[0];
    const version = wally ?? folder?.version;
    if (!version) {
      return {
        found: false,
        detail: 'none here (fine for place files; the plugin installs it in Studio)',
      };
    }
    const where = wally ? 'wally.toml' : relative(root, folder?.dir ?? root) || '.';
    const stale = latest && isNewer(latest, version) ? `, ${latest} is out: shiplua update` : '';
    return { found: true, detail: `${version} in ${where}${stale}` };
  } catch {
    return { found: false, detail: 'could not read this folder' };
  }
}
