import type { CitedSource } from './runner.js';

const MAX_DEPTH = 5;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown) => (typeof value === 'string' ? value : null);

/** One record, recognised by its shape. Shapes come from shipLua's own DTOs, never from model text. */
function recognise(node: Record<string, unknown>): CitedSource | null {
  const id = str(node.id);
  const name = str(node.name);
  const title = str(node.title);
  if (str(node.ref)?.startsWith('metric:') && str(node.label) && isRecord(node.target)) {
    const target: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(node.target)) {
      if (typeof value === 'string' || typeof value === 'number') target[key] = value;
    }
    return { ref: node.ref as string, kind: 'metric', label: node.label as string, target };
  }
  const ref = str(node.ref);
  const topic = str(node.topic);
  if (ref?.startsWith('playbook:') && title && topic) {
    return {
      ref,
      kind: 'playbook',
      label: title,
      target: { type: 'playbook', topic, id: ref.slice('playbook:'.length) },
    };
  }
  if (
    typeof node.number === 'number' &&
    Number.isInteger(node.number) &&
    title &&
    'status' in node
  ) {
    return {
      ref: `task:${node.number}`,
      kind: 'task',
      label: title,
      target: { type: 'task', number: node.number },
    };
  }
  if (id && name && 'readiness' in node && 'targetDate' in node) {
    return { ref: `release:${id}`, kind: 'release', label: name, target: { type: 'release', id } };
  }
  if (id && name && 'startsAt' in node && 'endsAt' in node) {
    return { ref: `event:${id}`, kind: 'event', label: name, target: { type: 'event', id } };
  }
  const projectId = str(node.projectId);
  if (id && title && projectId && 'severity' in node && ('ruleId' in node || 'rule' in node)) {
    return {
      ref: `finding:${id}`,
      kind: 'finding',
      label: title,
      target: { type: 'finding', id, projectId },
    };
  }
  if (id && title && str(node.kind) && 'excerpt' in node && 'fromAi' in node) {
    return { ref: `doc:${id}`, kind: 'doc', label: title, target: { type: 'doc', id } };
  }
  if (id && name && 'robloxUniverseId' in node) {
    return {
      ref: `experience:${id}`,
      kind: 'experience',
      label: name,
      target: { type: 'experience', id },
    };
  }
  return null;
}

/**
 * Every record a tool result contains that an answer may cite. The runner keeps these per run and
 * the service drops any citation the model makes that is not among them, so a citation always
 * points at something the run really read.
 */
export function citeStructured(data: unknown): CitedSource[] {
  const found: CitedSource[] = [];
  const walk = (node: unknown, depth: number) => {
    if (depth > MAX_DEPTH || found.length >= 300) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (!isRecord(node)) return;
    const source = recognise(node);
    if (source) found.push(source);
    for (const value of Object.values(node)) {
      if (typeof value === 'object' && value !== null) walk(value, depth + 1);
    }
  };
  walk(data, 0);
  return found;
}

/**
 * The citations an answer made, by position so the answer's [1], [2] markers still line up. A
 * citation the run never read becomes null and the app shows that marker as unverified.
 */
export function resolveCitations(
  refs: string[] | undefined,
  seen: Map<string, CitedSource>,
): (CitedSource | null)[] {
  return (refs ?? [])
    .slice(0, 20)
    .map((raw) => seen.get(raw.trim()) ?? seen.get(normaliseTaskRef(raw.trim())) ?? null);
}

/** "task:#42" and "#42" are common slips for "task:42". */
function normaliseTaskRef(ref: string): string {
  const match = /^(?:task:)?#?(\d+)$/.exec(ref);
  return match ? `task:${match[1]}` : ref;
}
