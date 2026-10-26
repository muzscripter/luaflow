import type { Token } from './lexer.js';

/**
 * Token-level helpers shared by rules. They understand block structure (function/if/do/repeat
 * ... end/until) and call shapes, which is enough for the patterns Guardian looks for.
 */

const OPENERS = new Set(['function', 'if', 'do', 'repeat']);
const CLOSERS = new Set(['end', 'until']);

export function isKeyword(token: Token | undefined, value: string): boolean {
  return token?.kind === 'keyword' && token.value === value;
}

export function isSymbol(token: Token | undefined, value: string): boolean {
  return token?.kind === 'symbol' && token.value === value;
}

export function isName(token: Token | undefined, value?: string): boolean {
  return token?.kind === 'name' && (value === undefined || token.value === value);
}

/** Index of the `end`/`until` that closes the block opened at `openIndex`, or the last token. */
export function findBlockEnd(tokens: readonly Token[], openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i++) {
    const token = tokens[i];
    if (token?.kind !== 'keyword') {
      continue;
    }
    if (OPENERS.has(token.value)) {
      depth++;
    } else if (CLOSERS.has(token.value)) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return tokens.length - 1;
}

/** Index of the `)` matching the `(` at `openIndex`, or the last token. */
export function findClosingParen(tokens: readonly Token[], openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i++) {
    const token = tokens[i];
    if (isSymbol(token, '(') || isSymbol(token, '{') || isSymbol(token, '[')) {
      depth++;
    } else if (isSymbol(token, ')') || isSymbol(token, '}') || isSymbol(token, ']')) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return tokens.length - 1;
}

export interface FunctionSpan {
  /** Index of the `function` keyword. */
  start: number;
  /** Index of the closing `end`. */
  end: number;
  params: string[];
}

/** Describes the function whose `function` keyword is at `index`. */
export function functionAt(tokens: readonly Token[], index: number): FunctionSpan | null {
  if (!isKeyword(tokens[index], 'function')) {
    return null;
  }
  let open = index + 1;
  while (open < tokens.length && !isSymbol(tokens[open], '(')) {
    open++;
  }
  const close = findClosingParen(tokens, open);
  const params: string[] = [];
  for (let i = open + 1; i < close; i++) {
    const token = tokens[i];
    // Skip type annotations: `name: Type`
    if (token?.kind === 'name' && !isSymbol(tokens[i - 1], ':')) {
      params.push(token.value);
    } else if (isSymbol(token, '...')) {
      params.push('...');
    }
  }
  return { start: index, end: findBlockEnd(tokens, index), params };
}

export interface CallSite {
  /** Index of the callee name token (the method name for `a:b()`). */
  index: number;
  /** Receiver chain text before the callee, e.g. "game:GetService" collapsed to its last name. */
  receiver: string | null;
  /** `:` method call, `.` field call, or a plain global/local call. */
  style: 'method' | 'field' | 'plain';
  openParen: number;
  closeParen: number;
}

/**
 * Finds calls of `name` in any style. Also matches string-call and table-call sugar
 * (`require"x"`, `f{...}`), in which case openParen === closeParen === the argument token.
 */
export function findCalls(tokens: readonly Token[], name: string): CallSite[] {
  const calls: CallSite[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token?.kind !== 'name' || token.value !== name) {
      continue;
    }
    const next = tokens[i + 1];
    const prev = tokens[i - 1];
    // `function name(` is a definition, not a call. `local function name(` likewise.
    if (isKeyword(prev, 'function')) {
      continue;
    }
    let style: CallSite['style'] = 'plain';
    let receiver: string | null = null;
    if (isSymbol(prev, ':') || isSymbol(prev, '.')) {
      style = isSymbol(prev, ':') ? 'method' : 'field';
      const owner = tokens[i - 2];
      receiver = owner?.kind === 'name' ? owner.value : owner ? owner.value : null;
      if (isSymbol(owner, ')')) {
        receiver = ')';
      }
    }
    if (isSymbol(next, '(')) {
      calls.push({
        index: i,
        receiver,
        style,
        openParen: i + 1,
        closeParen: findClosingParen(tokens, i + 1),
      });
    } else if (next && (next.kind === 'string' || isSymbol(next, '{'))) {
      const close = next.kind === 'string' ? i + 1 : findClosingParen(tokens, i + 1);
      calls.push({ index: i, receiver, style, openParen: i + 1, closeParen: close });
    }
  }
  return calls;
}

/** Tokens strictly between a call's parentheses. */
export function callArguments(tokens: readonly Token[], call: CallSite): Token[] {
  if (call.openParen === call.closeParen) {
    const only = tokens[call.openParen];
    return only ? [only] : [];
  }
  return tokens.slice(call.openParen + 1, call.closeParen);
}

/** True when the token at `index` sits inside a `pcall(...)`/`xpcall(...)` call or function body. */
export function isInsideProtectedCall(tokens: readonly Token[], index: number): boolean {
  for (const name of ['pcall', 'xpcall']) {
    for (const call of findCalls(tokens, name)) {
      if (call.style !== 'plain') {
        continue;
      }
      if (index > call.openParen && index < call.closeParen) {
        return true;
      }
      // pcall(fn) where fn is a local function defined elsewhere is not tracked (reported with
      // reduced confidence by the rules that use this helper).
    }
  }
  return false;
}

/** Innermost function span containing `index`, if any. */
export function enclosingFunction(tokens: readonly Token[], index: number): FunctionSpan | null {
  // Walking backwards, the first function whose body reaches past `index` is the innermost.
  for (let i = index; i >= 0; i--) {
    if (!isKeyword(tokens[i], 'function')) {
      continue;
    }
    const span = functionAt(tokens, i);
    if (span && span.end >= index) {
      return span;
    }
  }
  return null;
}

/** Collects every string literal in the script. */
export function stringLiterals(tokens: readonly Token[]): Token[] {
  return tokens.filter((token) => token.kind === 'string');
}

/** Matches a dotted path such as `Enum.ProductPurchaseDecision.PurchaseGranted` starting at `i`. */
export function matchesPath(tokens: readonly Token[], i: number, path: readonly string[]): boolean {
  for (let k = 0; k < path.length; k++) {
    const token = tokens[i + k * 2];
    if (token?.kind !== 'name' || token.value !== path[k]) {
      return false;
    }
    if (k < path.length - 1 && !isSymbol(tokens[i + k * 2 + 1], '.')) {
      return false;
    }
  }
  return true;
}

export function findPath(
  tokens: readonly Token[],
  path: readonly string[],
  from = 0,
  to = tokens.length,
): number[] {
  const hits: number[] = [];
  for (let i = from; i < to; i++) {
    if (matchesPath(tokens, i, path)) {
      hits.push(i);
    }
  }
  return hits;
}
