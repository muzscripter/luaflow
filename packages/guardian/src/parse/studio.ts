import {
  LIMITS,
  sideFor,
  UnsupportedProjectError,
  type InstanceNode,
  type ProjectSnapshot,
  type ScriptClass,
  type SourceScript,
} from '../model.js';

export interface StudioScript {
  path: string;
  className: ScriptClass;
  source: string;
  disabled?: boolean;
  runContext?: number;
}

export interface StudioSnapshotInput {
  scripts: StudioScript[];
  instances: { path: string; className: string }[];
}

/** Builds a project from what the Studio plugin read out of the open place. */
export function parseStudioSnapshot(input: StudioSnapshotInput): ProjectSnapshot {
  if (input.scripts.length === 0) {
    throw new UnsupportedProjectError('empty', 'The place has no scripts to check.');
  }
  if (input.scripts.length > LIMITS.maxScripts) {
    throw new UnsupportedProjectError(
      'too_large',
      'The place has too many scripts to check at once.',
    );
  }
  const total = input.scripts.reduce((sum, s) => sum + Buffer.byteLength(s.source, 'utf8'), 0);
  if (total > LIMITS.maxInputBytes) {
    throw new UnsupportedProjectError(
      'too_large',
      'The scripts in this place add up to more than 50 MB.',
    );
  }
  const warnings: string[] = [];
  let oversized = 0;
  const scripts: SourceScript[] = input.scripts.map((s, index) => {
    const tooBig = Buffer.byteLength(s.source, 'utf8') > LIMITS.maxScriptBytes;
    if (tooBig) {
      oversized++;
    }
    return {
      id: `s${index}`,
      className: s.className,
      name: s.path.slice(s.path.lastIndexOf('.') + 1),
      path: s.path,
      side: sideFor(s.className, s.path, s.runContext),
      disabled: s.disabled ?? false,
      source: tooBig ? '' : s.source,
    };
  });
  if (oversized > 0) {
    warnings.push(`${oversized} script(s) over 2 MB were listed but not analyzed.`);
  }
  const instances: InstanceNode[] = [
    ...scripts.map((s) => ({
      id: s.id,
      className: s.className,
      name: s.name,
      path: s.path,
      parentId: null,
    })),
    ...input.instances.map((node, index) => ({
      id: `i${index}`,
      className: node.className,
      name: node.path.slice(node.path.lastIndexOf('.') + 1),
      path: node.path,
      parentId: null,
    })),
  ];
  return { format: 'studio', instances, scripts, warnings };
}
