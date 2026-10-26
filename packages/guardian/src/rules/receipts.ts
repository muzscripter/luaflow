import type { AnalyzedScript } from '../findings.js';
import {
  findCalls,
  findPath,
  functionAt,
  isKeyword,
  isName,
  isSymbol,
  type FunctionSpan,
} from '../luau/analysis.js';

/** A `MarketplaceService.ProcessReceipt = handler` assignment and its resolved handler. */
export interface ReceiptAssignment {
  script: AnalyzedScript;
  tokenIndex: number;
  handler: FunctionSpan | null;
  /** Name of the handler when it was assigned by reference. */
  handlerName: string | null;
}

export function findReceiptAssignments(script: AnalyzedScript): ReceiptAssignment[] {
  const { tokens } = script;
  const results: ReceiptAssignment[] = [];
  for (let i = 1; i < tokens.length; i++) {
    if (!isName(tokens[i], 'ProcessReceipt') || !isSymbol(tokens[i - 1], '.')) {
      continue;
    }
    if (!isSymbol(tokens[i + 1], '=')) {
      continue;
    }
    const rhs = i + 2;
    if (isKeyword(tokens[rhs], 'function')) {
      results.push({ script, tokenIndex: i, handler: functionAt(tokens, rhs), handlerName: null });
      continue;
    }
    const ref = tokens[rhs];
    if (ref?.kind === 'name') {
      results.push({
        script,
        tokenIndex: i,
        handler: resolveLocalFunction(script, ref.value),
        handlerName: ref.value,
      });
    }
  }
  return results;
}

/** Finds `local function name(`, `function name(` or `name = function(` in the same script. */
export function resolveLocalFunction(script: AnalyzedScript, name: string): FunctionSpan | null {
  const { tokens } = script;
  for (let i = 0; i < tokens.length; i++) {
    if (
      isKeyword(tokens[i], 'function') &&
      isName(tokens[i + 1], name) &&
      isSymbol(tokens[i + 2], '(')
    ) {
      return functionAt(tokens, i);
    }
    if (
      isName(tokens[i], name) &&
      isSymbol(tokens[i + 1], '=') &&
      isKeyword(tokens[i + 2], 'function') &&
      !isSymbol(tokens[i - 1], '.')
    ) {
      return functionAt(tokens, i + 2);
    }
  }
  return null;
}

export function handlerContains(
  script: AnalyzedScript,
  handler: FunctionSpan,
  path: readonly string[],
): boolean {
  return findPath(script.tokens, path, handler.start, handler.end).length > 0;
}

export function handlerMentions(
  script: AnalyzedScript,
  handler: FunctionSpan,
  name: string,
): boolean {
  for (let i = handler.start; i <= handler.end; i++) {
    if (isName(script.tokens[i], name)) {
      return true;
    }
  }
  return false;
}

/** Numeric literal arguments at `position` (0-based) of every call to `method`. */
export function literalIdArguments(
  script: AnalyzedScript,
  method: string,
  position: number,
): { id: string; tokenIndex: number }[] {
  const { tokens } = script;
  const results: { id: string; tokenIndex: number }[] = [];
  for (const call of findCalls(tokens, method)) {
    let argIndex = 0;
    let depth = 0;
    for (let i = call.openParen + 1; i < call.closeParen; i++) {
      const token = tokens[i];
      if (isSymbol(token, '(') || isSymbol(token, '{') || isSymbol(token, '[')) {
        depth++;
      } else if (isSymbol(token, ')') || isSymbol(token, '}') || isSymbol(token, ']')) {
        depth--;
      } else if (depth === 0 && isSymbol(token, ',')) {
        argIndex++;
      } else if (
        depth === 0 &&
        argIndex === position &&
        token?.kind === 'number' &&
        /^\d{3,20}$/.test(token.value) &&
        (isSymbol(tokens[i + 1], ',') || i + 1 === call.closeParen)
      ) {
        results.push({ id: token.value, tokenIndex: i });
      }
    }
  }
  return results;
}
