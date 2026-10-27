/**
 * How an event name in a query or funnel step matches stored event names:
 * - "Quest:*" matches every name under "Quest:" (children only);
 * - otherwise the name matches exactly, and in `hierarchical` mode also its children, so
 *   "Quest" matches "Quest" and "Quest:Complete:Q1".
 */
export type NameMatch =
  | { kind: 'exact'; name: string }
  | { kind: 'prefix'; prefix: string }
  | { kind: 'self_or_children'; name: string };

export function nameMatch(name: string, hierarchical = false): NameMatch {
  if (name.endsWith(':*')) return { kind: 'prefix', prefix: name.slice(0, -1) };
  return hierarchical ? { kind: 'self_or_children', name } : { kind: 'exact', name };
}

export function matchesName(match: NameMatch, candidate: string): boolean {
  switch (match.kind) {
    case 'exact':
      return candidate === match.name;
    case 'prefix':
      return candidate.startsWith(match.prefix);
    case 'self_or_children':
      return candidate === match.name || candidate.startsWith(`${match.name}:`);
  }
}

/** Escapes LIKE wildcards so a user's text only ever matches literally. Use with ESCAPE '\'. */
export function likeLiteral(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
