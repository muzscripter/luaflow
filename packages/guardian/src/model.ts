/** Normalized view of an uploaded Roblox project, independent of the export format. */

export type ProjectFormat = 'rbxlx' | 'rbxmx' | 'luau-files' | 'studio';

export type ScriptClass = 'Script' | 'LocalScript' | 'ModuleScript';

/** Where code runs. Modules take the side of the container they live in. */
export type ScriptSide = 'server' | 'client' | 'shared';

export interface InstanceNode {
  id: string;
  className: string;
  name: string;
  /** Dot path from the root, e.g. `ServerScriptService.Shop.Receipts`. */
  path: string;
  parentId: string | null;
}

export interface SourceScript {
  id: string;
  className: ScriptClass;
  name: string;
  path: string;
  side: ScriptSide;
  disabled: boolean;
  source: string;
}

export interface ProjectSnapshot {
  format: ProjectFormat;
  instances: InstanceNode[];
  scripts: SourceScript[];
  /** Non-fatal problems found while reading the export, shown in the report. */
  warnings: string[];
}

export class UnsupportedProjectError extends Error {
  constructor(
    readonly code:
      | 'binary_place_file'
      | 'unrecognized_format'
      | 'too_large'
      | 'too_many_instances'
      | 'malformed'
      | 'empty',
    message: string,
  ) {
    super(message);
    this.name = 'UnsupportedProjectError';
  }
}

export const LIMITS = {
  /** Maximum size of one uploaded export. */
  maxInputBytes: 50 * 1024 * 1024,
  maxInstances: 250_000,
  maxScripts: 25_000,
  /** Scripts larger than this are listed but not analyzed. */
  maxScriptBytes: 2 * 1024 * 1024,
  maxFiles: 5_000,
} as const;

const SERVER_CONTAINERS = ['ServerScriptService', 'ServerStorage'];
const CLIENT_CONTAINERS = ['StarterPlayer', 'StarterGui', 'StarterPack', 'ReplicatedFirst'];

export function sideFor(className: ScriptClass, path: string, runContext?: number): ScriptSide {
  if (className === 'LocalScript') {
    return 'client';
  }
  if (className === 'Script') {
    // RunContext: 0 Legacy, 1 Server, 2 Client, 3 Plugin.
    return runContext === 2 ? 'client' : 'server';
  }
  const root = path.split('.')[0] ?? '';
  if (SERVER_CONTAINERS.includes(root)) {
    return 'server';
  }
  if (CLIENT_CONTAINERS.includes(root)) {
    return 'client';
  }
  return 'shared';
}
