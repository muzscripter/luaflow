import type { LocalTool } from './mcp-stdio.js';
import type { Paint } from './tui.js';

/**
 * "@" in the prompt names a script in the open place: "@ServerScriptService.Coins". The list
 * comes from the shipLua plugin's list_instances (or Roblox Studio MCP's search, best effort),
 * read once when "@" is first typed, and the menu under the prompt narrows it as you type.
 */

const SERVICES = [
  'ServerScriptService',
  'ReplicatedStorage',
  'StarterPlayer',
  'StarterGui',
  'ServerStorage',
  'ReplicatedFirst',
  'Workspace',
];
const SCRIPT_CLASS = /Script$/;
const PATH_LIKE = new RegExp(`^(${SERVICES.join('|')}|game\\.)[\\w .-]*(\\.[\\w -]+)+$`);

interface Node {
  name?: unknown;
  className?: unknown;
  path?: unknown;
  children?: unknown;
}

/** Script paths in a list_instances answer. */
export function scriptsInTree(tree: unknown, prefix = ''): string[] {
  const node = tree as Node | null;
  if (!node || typeof node !== 'object') return [];
  const own =
    typeof node.path === 'string' && node.path !== 'game'
      ? node.path
      : typeof node.name === 'string'
        ? prefix
          ? `${prefix}.${node.name}`
          : node.name
        : prefix;
  const out: string[] = [];
  if (typeof node.className === 'string' && SCRIPT_CLASS.test(node.className) && own) out.push(own);
  if (Array.isArray(node.children)) {
    const base = node.path === 'game' ? '' : own;
    for (const child of node.children) out.push(...scriptsInTree(child, base));
  }
  return out;
}

/** Path-like strings anywhere in a tool answer (for Studio MCP, whose shapes vary). */
export function pathsIn(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    for (const piece of value.split(/[\s"',:()[\]{}]+/)) {
      const clean = piece.replace(/^game\./, '').replace(/[.:]+$/, '');
      if (PATH_LIKE.test(clean)) out.add(clean);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) pathsIn(item, out);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) pathsIn(item, out);
  }
  return out;
}

/** Reads the open place's script paths; empty when Studio is not connected. */
export async function loadScriptIndex(tools: LocalTool[]): Promise<string[]> {
  const found = new Set<string>();
  const list = tools.find((tool) => tool.name === 'list_instances');
  if (list) {
    try {
      for (const path of scriptsInTree(await list.run({ depth: 3 }))) found.add(path);
      for (const service of SERVICES) {
        try {
          for (const path of scriptsInTree(await list.run({ path: service, depth: 3 }))) {
            found.add(path);
          }
        } catch {
          // A service the place doesn't use.
        }
      }
    } catch {
      // The plugin is not connected; try Studio MCP.
    }
  }
  if (found.size === 0) {
    const search = tools.find((tool) => tool.name === 'roblox_script_search');
    if (search) {
      try {
        for (const path of pathsIn(await search.run({ query: '' }))) found.add(path);
      } catch {
        // Unknown arguments or Studio closed: "@" just shows no list.
      }
    }
  }
  return [...found].sort((a, b) => a.localeCompare(b));
}

/** The "@word" being typed at the end of `beforeCursor`, or null. */
export function mentionAt(beforeCursor: string): string | null {
  const match = /(?:^|\s)@([\w.-]*)$/.exec(beforeCursor);
  return match ? (match[1] ?? '') : null;
}

/** Paths matching what was typed: the last name part first, then anywhere in the path. */
export function matchMentions(paths: string[], typed: string, limit = 8): string[] {
  const q = typed.toLowerCase();
  if (!q) return paths.slice(0, limit);
  const last = paths.filter((p) => (p.split('.').at(-1) ?? '').toLowerCase().startsWith(q));
  const anywhere = paths.filter((p) => !last.includes(p) && p.toLowerCase().includes(q));
  return [...last, ...anywhere].slice(0, limit);
}

export function mentionLines(
  paths: string[] | null,
  typed: string,
  paint: Paint,
  margin: string,
): string[] {
  if (paths === null) return [`${margin}${paint.dim('Reading the scripts in Studio…')}`];
  if (paths.length === 0) {
    return [`${margin}${paint.dim('No scripts found: connect Studio (/doctor says how)')}`];
  }
  const found = matchMentions(paths, typed);
  if (found.length === 0) return [`${margin}${paint.dim(`No script matches "${typed}"`)}`];
  return found.map((path, index) =>
    index === 0
      ? `${margin}${paint.accent('›')} ${paint.accent(path)} ${paint.dim('Tab')}`
      : `${margin}  ${path}`,
  );
}

/** readline Tab completion for "@word". */
export function mentionComplete(line: string, paths: string[]): [string[], string] | null {
  const typed = mentionAt(line);
  if (typed === null) return null;
  const found = matchMentions(paths, typed);
  return [found.map((path) => `@${path} `), `@${typed}`];
}

/** The scripts named with "@" in a message. */
export function mentionsIn(text: string): string[] {
  return [
    ...new Set([...text.matchAll(/(?:^|\s)@([A-Za-z][\w.-]*\.[\w.-]+)/g)].map((m) => m[1] ?? '')),
  ]
    .filter(Boolean)
    .slice(0, 10);
}

/** What the model reads next to the message when it names scripts. */
export function mentionNote(paths: string[]): string {
  return `The person pointed at ${paths.length === 1 ? 'this script' : 'these scripts'} in the open place: ${paths.join(', ')}. Read ${paths.length === 1 ? 'it' : 'them'} first with the Studio tools before answering.`;
}
