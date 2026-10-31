import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * Maps a Rojo-style project (default.project.json, also used by Argon) between Studio instance
 * paths and files, so funnel setup can read and patch the files instead of Studio: in a
 * file-synced project, an edit made in Studio is overwritten on the next sync.
 */

export interface ProjectScript {
  /** Full name in Studio, e.g. ServerScriptService.Combat. */
  path: string;
  className: 'Script' | 'LocalScript' | 'ModuleScript';
  file: string;
}

export interface Project {
  root: string;
  file: string;
  scripts: ProjectScript[];
  /** Instance path → directory, for every node mapped to a folder. */
  folders: Map<string, string>;
}

export interface ProjectSignals {
  fileSync: 'none' | 'rojo' | 'argon' | 'other';
  wally: boolean;
  projectFile: string | null;
}

const SKIP_DIRS = new Set([
  'Packages',
  'ServerPackages',
  'DevPackages',
  '_Index',
  'node_modules',
  '.git',
]);
const SCRIPT_FILE = /^(.*?)(\.server|\.client)?\.(luau|lua)$/;

export function detectProject(root: string): ProjectSignals {
  const projectFile =
    ['default.project.json', ...safeList(root).filter((n) => n.endsWith('.project.json'))]
      .map((name) => join(root, name))
      .find((file) => existsSync(file)) ?? null;
  const argon = existsSync(join(root, '.argon')) || existsSync(join(root, 'argon.toml'));
  return {
    fileSync: projectFile ? (argon ? 'argon' : 'rojo') : 'none',
    wally: existsSync(join(root, 'wally.toml')),
    projectFile,
  };
}

function safeList(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function classFor(suffix: string | undefined): ProjectScript['className'] {
  return suffix === '.server' ? 'Script' : suffix === '.client' ? 'LocalScript' : 'ModuleScript';
}

function walk(
  dir: string,
  instancePath: string,
  out: ProjectScript[],
  folders: Map<string, string>,
  depth = 0,
): void {
  if (depth > 20) return;
  folders.set(instancePath, dir);
  for (const name of safeList(dir).sort()) {
    const full = join(dir, name);
    let isDir: boolean;
    try {
      isDir = statSync(full).isDirectory();
    } catch {
      continue;
    }
    if (isDir) {
      if (SKIP_DIRS.has(name) || name.startsWith('.')) continue;
      const init = safeList(full).find((child) =>
        /^init(\.server|\.client)?\.(luau|lua)$/.test(child),
      );
      if (init) {
        const match = SCRIPT_FILE.exec(init);
        out.push({
          path: `${instancePath}.${name}`,
          className: classFor(match?.[2]),
          file: join(full, init),
        });
      }
      walk(full, `${instancePath}.${name}`, out, folders, depth + 1);
      continue;
    }
    const match = SCRIPT_FILE.exec(name);
    if (!match?.[1] || match[1] === 'init') continue;
    out.push({ path: `${instancePath}.${match[1]}`, className: classFor(match[2]), file: full });
  }
}

/** Reads the project tree; only nodes with a $path that exists are mapped. */
export function loadProject(root: string, projectFile: string): Project {
  const json = JSON.parse(readFileSync(projectFile, 'utf8')) as { tree?: Record<string, unknown> };
  const scripts: ProjectScript[] = [];
  const folders = new Map<string, string>();
  const visit = (node: Record<string, unknown>, path: string[]) => {
    const target = typeof node.$path === 'string' ? resolve(root, node.$path) : null;
    if (target && path.length > 0 && existsSync(target)) {
      const instancePath = path.join('.');
      if (statSync(target).isDirectory()) {
        const init = safeList(target).find((child) =>
          /^init(\.server|\.client)?\.(luau|lua)$/.test(child),
        );
        if (init) {
          scripts.push({
            path: instancePath,
            className: classFor(SCRIPT_FILE.exec(init)?.[2]),
            file: join(target, init),
          });
        }
        walk(target, instancePath, scripts, folders);
      } else {
        const match = SCRIPT_FILE.exec(target);
        if (match)
          scripts.push({ path: instancePath, className: classFor(match[2]), file: target });
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith('$') || typeof child !== 'object' || child === null) continue;
      visit(child as Record<string, unknown>, [...path, key]);
    }
  };
  visit(json.tree ?? {}, []);
  return { root, file: projectFile, scripts, folders };
}

export interface FileScript {
  path: string;
  className: ProjectScript['className'];
  source: string;
}

/** Server scripts only (no LocalScripts), what funnel setup plans from; fits shipLua's 1 MB request limit. */
export function serverScripts(project: Project, maxBytes = 650_000): FileScript[] {
  const out: FileScript[] = [];
  let total = 0;
  for (const script of project.scripts) {
    if (script.className === 'LocalScript') continue;
    if (
      script.className === 'ModuleScript' &&
      !/^(ServerScriptService|ServerStorage)\./.test(script.path)
    )
      continue;
    const source = readFileSync(script.file, 'utf8');
    if (total + source.length > maxBytes) break;
    total += source.length;
    out.push({ path: script.path, className: script.className, source });
  }
  return out;
}

/** Where a new script under `parentPath` goes, or null when that folder is not file-mapped. */
export function fileForNewScript(
  project: Project,
  parentPath: string,
  name: string,
  className: 'Script' | 'ModuleScript',
): string | null {
  const dir = project.folders.get(parentPath);
  if (!dir || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return null;
  return join(dir, `${name}${className === 'Script' ? '.server' : ''}.luau`);
}

export function displayPath(project: Project, file: string): string {
  return relative(project.root, file) || file;
}
