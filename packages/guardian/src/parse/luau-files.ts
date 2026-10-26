import {
  LIMITS,
  sideFor,
  UnsupportedProjectError,
  type InstanceNode,
  type ProjectSnapshot,
  type ScriptClass,
  type SourceScript,
} from '../model.js';

/**
 * Reads a folder of Luau sources, as produced by Rojo or similar tools. Instance paths come from
 * `default.project.json` when it is included, otherwise from the common Rojo layout
 * (`src/server`, `src/client`, `src/shared`).
 */

export interface UploadedFile {
  /** Relative path with forward slashes, e.g. `src/server/Shop.server.luau`. */
  path: string;
  content: string;
}

interface Mapping {
  fsPath: string;
  instancePath: string;
}

const DEFAULT_MAPPINGS: Mapping[] = [
  { fsPath: 'src/server', instancePath: 'ServerScriptService' },
  { fsPath: 'src/client', instancePath: 'StarterPlayer.StarterPlayerScripts' },
  { fsPath: 'src/shared', instancePath: 'ReplicatedStorage.Shared' },
];

const SOURCE_EXTENSIONS = ['.luau', '.lua'];

export function normalizeUploadPath(raw: string): string | null {
  const path = raw.replace(/\\/g, '/').replace(/^\.?\/+/, '');
  if (path.length === 0 || path.length > 512) {
    return null;
  }
  const segments = path.split('/');
  if (segments.some((segment) => segment === '..' || segment === '' || segment.includes('\0'))) {
    return null;
  }
  return segments.join('/');
}

function readProjectMappings(json: string, baseDir: string): Mapping[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new UnsupportedProjectError('malformed', 'default.project.json is not valid JSON.');
  }
  const tree = (parsed as { tree?: unknown }).tree;
  const mappings: Mapping[] = [];
  const walk = (node: unknown, instancePath: string, depth: number) => {
    if (depth > 32 || typeof node !== 'object' || node === null) {
      return;
    }
    const record = node as Record<string, unknown>;
    const fsPath = record.$path;
    if (typeof fsPath === 'string' && instancePath) {
      const normalized = normalizeUploadPath(baseDir ? `${baseDir}/${fsPath}` : fsPath);
      if (normalized) {
        mappings.push({ fsPath: normalized.replace(/\/$/, ''), instancePath });
      }
    }
    for (const [key, child] of Object.entries(record)) {
      if (!key.startsWith('$')) {
        walk(child, instancePath ? `${instancePath}.${key}` : key, depth + 1);
      }
    }
  };
  walk(tree, '', 0);
  return mappings;
}

function classify(fileName: string): { className: ScriptClass; baseName: string } {
  const stem = SOURCE_EXTENSIONS.reduce(
    (name, ext) => (name.endsWith(ext) ? name.slice(0, -ext.length) : name),
    fileName,
  );
  if (stem.endsWith('.server')) {
    return { className: 'Script', baseName: stem.slice(0, -'.server'.length) };
  }
  if (stem.endsWith('.client')) {
    return { className: 'LocalScript', baseName: stem.slice(0, -'.client'.length) };
  }
  return { className: 'ModuleScript', baseName: stem };
}

export function parseLuauFiles(files: readonly UploadedFile[]): ProjectSnapshot {
  if (files.length === 0) {
    throw new UnsupportedProjectError('empty', 'No files were uploaded.');
  }
  if (files.length > LIMITS.maxFiles) {
    throw new UnsupportedProjectError(
      'too_many_instances',
      `At most ${LIMITS.maxFiles.toLocaleString('en-US')} files can be uploaded at once.`,
    );
  }
  const total = files.reduce((sum, file) => sum + Buffer.byteLength(file.content, 'utf8'), 0);
  if (total > LIMITS.maxInputBytes) {
    throw new UnsupportedProjectError('too_large', 'The upload is larger than the 50 MB limit.');
  }

  const warnings: string[] = [];
  const normalized: UploadedFile[] = [];
  for (const file of files) {
    const path = normalizeUploadPath(file.path);
    if (!path) {
      warnings.push('A file with an invalid path was skipped.');
      continue;
    }
    normalized.push({ path, content: file.content });
  }

  const projectFile = normalized.find(
    (file) => file.path === 'default.project.json' || file.path.endsWith('/default.project.json'),
  );
  let mappings = DEFAULT_MAPPINGS;
  if (projectFile) {
    const baseDir = projectFile.path.includes('/')
      ? projectFile.path.slice(0, projectFile.path.lastIndexOf('/'))
      : '';
    const fromProject = readProjectMappings(projectFile.content, baseDir);
    if (fromProject.length > 0) {
      mappings = fromProject;
    } else {
      warnings.push('default.project.json has no $path entries; using the default Rojo layout.');
    }
  }
  // Longest prefix first so nested mappings win.
  const ordered = [...mappings].sort((a, b) => b.fsPath.length - a.fsPath.length);

  const sources = normalized.filter((file) =>
    SOURCE_EXTENSIONS.some((ext) => file.path.toLowerCase().endsWith(ext)),
  );
  if (sources.length === 0) {
    throw new UnsupportedProjectError(
      'empty',
      'The upload does not contain any .lua or .luau files.',
    );
  }

  const scripts: SourceScript[] = [];
  const instances = new Map<string, InstanceNode>();
  const ensurePath = (path: string, className: string): InstanceNode => {
    const existing = instances.get(path);
    if (existing) {
      return existing;
    }
    const dot = path.lastIndexOf('.');
    const parent = dot === -1 ? null : ensurePath(path.slice(0, dot), 'Folder');
    const node: InstanceNode = {
      id: `path:${path}`,
      className,
      name: dot === -1 ? path : path.slice(dot + 1),
      path,
      parentId: parent?.id ?? null,
    };
    instances.set(path, node);
    return node;
  };

  for (const file of sources) {
    const mapping = ordered.find(
      (candidate) => file.path === candidate.fsPath || file.path.startsWith(`${candidate.fsPath}/`),
    );
    const relative = mapping
      ? file.path.slice(mapping.fsPath.length).replace(/^\//, '')
      : file.path;
    const segments = relative.split('/');
    const fileName = segments.pop() ?? relative;
    const { className, baseName } = classify(fileName);
    // `init.server.luau` etc. become the script for their folder.
    const isInit = baseName === 'init';
    const folderSegments = isInit ? segments : [...segments, baseName];
    const prefix = mapping ? mapping.instancePath : 'Files';
    let path = [prefix, ...folderSegments].filter(Boolean).join('.');
    if (isInit && folderSegments.length === 0 && mapping) {
      path = mapping.instancePath;
    }
    const tooBig = Buffer.byteLength(file.content, 'utf8') > LIMITS.maxScriptBytes;
    if (tooBig) {
      warnings.push(`${file.path} is larger than 2 MB and was not analyzed.`);
    }
    const node = ensurePath(path, className);
    node.className = className;
    scripts.push({
      id: node.id,
      className,
      name: node.name,
      path,
      side: sideFor(className, path),
      disabled: false,
      source: tooBig ? '' : file.content,
    });
  }

  return { format: 'luau-files', instances: [...instances.values()], scripts, warnings };
}
