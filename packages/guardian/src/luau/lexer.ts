/**
 * A small Luau lexer. It is not a full parser: it exists so rules can match code without being
 * fooled by comments and string contents, and so findings can report accurate line numbers.
 * It never throws; malformed input (unterminated strings or comments) ends the current token.
 */

export type TokenKind = 'name' | 'keyword' | 'number' | 'string' | 'symbol';

export interface Token {
  kind: TokenKind;
  /** For strings: the decoded contents without quotes. Otherwise the source text. */
  value: string;
  line: number;
  column: number;
  /** Offset of the first character in the source. */
  start: number;
  end: number;
}

export interface LexResult {
  tokens: Token[];
  /** Number of comment characters skipped (used by obfuscation heuristics). */
  commentChars: number;
}

const KEYWORDS = new Set([
  'and',
  'break',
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
  'continue',
]);

const THREE_CHAR = new Set(['...', '//=', '..=']);
const TWO_CHAR = new Set([
  '==',
  '~=',
  '<=',
  '>=',
  '..',
  '::',
  '->',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '^=',
  '//',
]);

const MAX_TOKENS = 2_000_000;

function isNameStart(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isNameChar(code: number): boolean {
  return isNameStart(code) || (code >= 48 && code <= 57);
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

/** Returns the level of a long bracket (`[[` = 0, `[==[` = 2) starting at `i`, or -1. */
function longBracketLevel(source: string, i: number): number {
  if (source[i] !== '[') {
    return -1;
  }
  let j = i + 1;
  while (source[j] === '=') {
    j++;
  }
  return source[j] === '[' ? j - i - 1 : -1;
}

export function lex(source: string): LexResult {
  const tokens: Token[] = [];
  let commentChars = 0;
  let i = 0;
  let line = 1;
  let lineStart = 0;
  const length = source.length;

  const advanceNewlines = (from: number, to: number) => {
    for (let k = from; k < to; k++) {
      if (source.charCodeAt(k) === 10) {
        line++;
        lineStart = k + 1;
      }
    }
  };

  const push = (
    kind: TokenKind,
    value: string,
    start: number,
    end: number,
    tokLine: number,
    col: number,
  ) => {
    if (tokens.length < MAX_TOKENS) {
      tokens.push({ kind, value, line: tokLine, column: col, start, end });
    }
  };

  while (i < length) {
    const code = source.charCodeAt(i);

    if (code === 10) {
      line++;
      i++;
      lineStart = i;
      continue;
    }
    if (code === 32 || code === 9 || code === 13 || code === 12 || code === 11) {
      i++;
      continue;
    }

    const tokLine = line;
    const col = i - lineStart + 1;
    const start = i;

    // Comments
    if (code === 45 && source.charCodeAt(i + 1) === 45) {
      const level = longBracketLevel(source, i + 2);
      if (level >= 0) {
        const close = `]${'='.repeat(level)}]`;
        const endIdx = source.indexOf(close, i + 4 + level);
        const stop = endIdx === -1 ? length : endIdx + close.length;
        advanceNewlines(i, stop);
        commentChars += stop - i;
        i = stop;
      } else {
        const endIdx = source.indexOf('\n', i);
        const stop = endIdx === -1 ? length : endIdx;
        commentChars += stop - i;
        i = stop;
      }
      continue;
    }

    // Long strings
    if (code === 91) {
      const level = longBracketLevel(source, i);
      if (level >= 0) {
        const close = `]${'='.repeat(level)}]`;
        const contentStart = i + level + 2;
        const endIdx = source.indexOf(close, contentStart);
        const stop = endIdx === -1 ? length : endIdx + close.length;
        let content = source.slice(contentStart, endIdx === -1 ? length : endIdx);
        if (content.startsWith('\r\n')) {
          content = content.slice(2);
        } else if (content.startsWith('\n')) {
          content = content.slice(1);
        }
        push('string', content, start, stop, tokLine, col);
        advanceNewlines(i, stop);
        i = stop;
        continue;
      }
    }

    // Quoted and interpolated strings
    if (code === 34 || code === 39 || code === 96) {
      const quote = source[i];
      let j = i + 1;
      let value = '';
      while (j < length) {
        const ch = source[j];
        if (ch === quote) {
          j++;
          break;
        }
        if (ch === '\n' && quote !== '`') {
          break;
        }
        if (ch === '\\' && j + 1 < length) {
          const decoded = decodeEscape(source, j);
          value += decoded.text;
          j = decoded.next;
          continue;
        }
        value += ch;
        j++;
      }
      push('string', value, start, j, tokLine, col);
      advanceNewlines(i, j);
      i = j;
      continue;
    }

    if (isNameStart(code)) {
      let j = i + 1;
      while (j < length && isNameChar(source.charCodeAt(j))) {
        j++;
      }
      const word = source.slice(i, j);
      push(KEYWORDS.has(word) ? 'keyword' : 'name', word, start, j, tokLine, col);
      i = j;
      continue;
    }

    if (isDigit(code) || (code === 46 && isDigit(source.charCodeAt(i + 1)))) {
      let j = i + 1;
      while (j < length) {
        const c = source.charCodeAt(j);
        const prev = source.charCodeAt(j - 1);
        const exponentSign =
          (c === 43 || c === 45) && (prev === 101 || prev === 69 || prev === 112 || prev === 80);
        if (isNameChar(c) || c === 46 || exponentSign) {
          j++;
        } else {
          break;
        }
      }
      push('number', source.slice(i, j), start, j, tokLine, col);
      i = j;
      continue;
    }

    const three = source.slice(i, i + 3);
    if (THREE_CHAR.has(three)) {
      push('symbol', three, start, i + 3, tokLine, col);
      i += 3;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (TWO_CHAR.has(two)) {
      push('symbol', two, start, i + 2, tokLine, col);
      i += 2;
      continue;
    }
    push('symbol', source[i] ?? '', start, i + 1, tokLine, col);
    i++;
  }

  return { tokens, commentChars };
}

function decodeEscape(source: string, j: number): { text: string; next: number } {
  const next = source[j + 1] ?? '';
  const simple: Record<string, string> = {
    n: '\n',
    t: '\t',
    r: '\r',
    a: '\x07',
    b: '\b',
    f: '\f',
    v: '\v',
    '\\': '\\',
    '"': '"',
    "'": "'",
    '`': '`',
    '\n': '\n',
    '{': '{',
  };
  if (next in simple) {
    return { text: simple[next] ?? '', next: j + 2 };
  }
  if (isDigit(next.charCodeAt(0))) {
    let k = j + 1;
    let digits = '';
    while (k < source.length && digits.length < 3 && isDigit(source.charCodeAt(k))) {
      digits += source[k];
      k++;
    }
    return { text: String.fromCharCode(Number(digits) & 0xff), next: k };
  }
  if (next === 'x') {
    const hex = source.slice(j + 2, j + 4);
    return { text: String.fromCharCode(Number.parseInt(hex, 16) || 0), next: j + 4 };
  }
  if (next === 'z') {
    let k = j + 2;
    while (k < source.length && /\s/.test(source[k] ?? '')) {
      k++;
    }
    return { text: '', next: k };
  }
  if (next === 'u' && source[j + 2] === '{') {
    const close = source.indexOf('}', j + 3);
    if (close !== -1) {
      const cp = Number.parseInt(source.slice(j + 3, close), 16);
      return {
        text: Number.isFinite(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : '',
        next: close + 1,
      };
    }
  }
  return { text: next, next: j + 2 };
}
