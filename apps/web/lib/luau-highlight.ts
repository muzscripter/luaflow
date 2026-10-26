/**
 * Minimal Luau tokenizer for display. Line-based and deterministic, so server and client
 * render the same markup. Block comments and multi-line strings are not tracked across lines.
 */
export type TokenKind = 'keyword' | 'string' | 'comment' | 'number' | 'builtin' | 'text';

const KEYWORDS = new Set([
  'and',
  'break',
  'continue',
  'do',
  'else',
  'elseif',
  'end',
  'false',
  'for',
  'function',
  'if',
  'in',
  'local',
  'nil',
  'not',
  'or',
  'repeat',
  'return',
  'then',
  'true',
  'until',
  'while',
  'type',
  'export',
]);
const BUILTINS = new Set([
  'game',
  'workspace',
  'script',
  'task',
  'Enum',
  'pcall',
  'xpcall',
  'require',
  'print',
  'warn',
  'error',
  'typeof',
  'tostring',
  'tonumber',
  'math',
  'string',
  'table',
  'os',
]);

const PATTERN =
  /(--.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|\[\[.*?(?:\]\]|$))|(\b0x[0-9a-fA-F_]+\b|\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;

export function tokenizeLuau(line: string): { kind: TokenKind; text: string }[] {
  const out: { kind: TokenKind; text: string }[] = [];
  let last = 0;
  for (const match of line.matchAll(PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) {
      out.push({ kind: 'text', text: line.slice(last, index) });
    }
    const [text, comment, string, number, word] = match;
    const kind: TokenKind = comment
      ? 'comment'
      : string
        ? 'string'
        : number
          ? 'number'
          : word && KEYWORDS.has(word)
            ? 'keyword'
            : word && BUILTINS.has(word)
              ? 'builtin'
              : 'text';
    out.push({ kind, text });
    last = index + text.length;
  }
  if (last < line.length) {
    out.push({ kind: 'text', text: line.slice(last) });
  }
  return out;
}
