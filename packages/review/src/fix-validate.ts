import type { FixProposalDto } from '@luaflow/contracts';
import { MAX_FIND_CHARS, MAX_FIX_PROPOSALS, MAX_REPLACE_CHARS } from './fix-prompt.js';
import type { FixOutput } from './model.js';
import { promptPath } from './prompt.js';
import type { ReviewScript } from './select.js';

const MASK = '••••••';

const clip = (text: string, max: number) => {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
};

function occurrences(haystack: string, needle: string): number[] {
  const found: number[] = [];
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    found.push(at);
    if (found.length > 1) break;
  }
  return found;
}

/**
 * Model output is untrusted. An edit survives only if it names a script that was sent, its
 * `find` text occurs exactly once in that script, it does not touch masked secrets, and it
 * changes something. The line is recomputed from where `find` sits, so it is never the model's.
 * The plugin checks `find` again against the live script before a person can apply it.
 */
export function validateProposals(
  output: FixOutput,
  scripts: ReviewScript[],
): { proposals: FixProposalDto[]; dropped: number; summary: string } {
  const byPath = new Map(scripts.map((s) => [promptPath(s.path), s]));
  const seen = new Set<string>();
  const proposals: FixProposalDto[] = [];
  let dropped = 0;
  for (const item of output.proposals) {
    const script = byPath.get(item.scriptPath.trim());
    // Models sometimes copy CRLF or trailing spaces; the plugin sends LF-joined lines.
    const find = item.find.replaceAll('\r\n', '\n');
    const replace = item.replace.replaceAll('\r\n', '\n');
    const source = script?.lines.join('\n') ?? '';
    const at = script ? occurrences(source, find) : [];
    const key = `${item.scriptPath}|${find}`;
    if (
      !script ||
      find.trim().length === 0 ||
      find.length > MAX_FIND_CHARS ||
      replace.length > MAX_REPLACE_CHARS ||
      find === replace ||
      find.includes(MASK) ||
      replace.includes(MASK) ||
      at.length !== 1 ||
      seen.has(key) ||
      proposals.length >= MAX_FIX_PROPOSALS
    ) {
      dropped++;
      continue;
    }
    seen.add(key);
    const line = source.slice(0, at[0]).split('\n').length;
    proposals.push({
      index: proposals.length,
      title: clip(item.title, 200) || 'Suggested edit',
      why: clip(item.why, 1500),
      confidence: item.confidence,
      scriptPath: script.path,
      line,
      find,
      replace,
      decision: 'pending',
      decidedAt: null,
    });
  }
  return { proposals, dropped, summary: clip(output.summary, 1000) };
}
