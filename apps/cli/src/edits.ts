/**
 * Script edits from funnel setup, applied to text the same way the Studio plugin applies them:
 * an anchored insert only lands when its anchor is still in the script exactly once.
 */

export interface ScriptEdit {
  id: string;
  scriptPath: string;
  op: 'insert_after' | 'prepend' | 'create_script';
  anchor: string | null;
  text: string;
  className: 'Script' | 'ModuleScript' | null;
  parentPath: string | null;
  name: string | null;
  summary: string;
}

function occurrences(text: string, needle: string): number {
  if (needle === '') return 0;
  let count = 0;
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) {
    count += 1;
  }
  return count;
}

/** The new text, or null when the anchor moved, repeats or is gone (nothing is changed then). */
export function applyEdit(source: string, edit: ScriptEdit): string | null {
  if (edit.op === 'create_script') return edit.text;
  if (edit.op === 'prepend') return `${edit.text}\n${source}`;
  const anchor = edit.anchor ?? '';
  if (occurrences(source, anchor) !== 1) return null;
  const at = source.indexOf(anchor);
  const lineEnd = source.indexOf('\n', at + anchor.length);
  if (lineEnd < 0) return `${source}\n${edit.text}`;
  return `${source.slice(0, lineEnd + 1)}${edit.text}\n${source.slice(lineEnd + 1)}`;
}

/**
 * A short line diff: unchanged lines at the start and end are folded, the rest is shown as
 * removed (-) and added (+) with two lines of context.
 */
export function lineDiff(before: string, after: string, context = 2): string {
  const a = before === '' ? [] : before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }
  const out: string[] = [];
  const from = Math.max(0, start - context);
  if (from > 0) out.push(`@@ line ${from + 1} @@`);
  for (let i = from; i < start; i += 1) out.push(`  ${a[i]}`);
  for (let i = start; i <= endA; i += 1) out.push(`- ${a[i]}`);
  for (let i = start; i <= endB; i += 1) out.push(`+ ${b[i]}`);
  for (let i = endA + 1; i < Math.min(a.length, endA + 1 + context); i += 1) out.push(`  ${a[i]}`);
  return out.join('\n');
}

const ROBUX =
  /\b(?:PromptProductPurchase|PromptGamePassPurchase|PromptPurchase|PromptBundlePurchase|PromptPremiumPurchase|ProcessReceipt|MarketplaceService)\b/;

/**
 * Changes that touch what players pay for always wait for a person, whatever the approval mode:
 * the Studio plugin checks the same patterns before it applies anything.
 */
export function touchesRobux(...texts: (string | null | undefined)[]): boolean {
  return texts.some((text) => typeof text === 'string' && ROBUX.test(text));
}
