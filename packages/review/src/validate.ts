import type { AiReviewFindingDto } from '@luaflow/contracts';
import { checkById } from './checks.js';
import type { ReviewOutput } from './model.js';
import { MAX_MODEL_FINDINGS, promptPath } from './prompt.js';
import type { ReviewScript } from './select.js';

const EXCERPT_RADIUS = 2;
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

const clip = (text: string, max: number) => {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
};

/**
 * Model output is untrusted. A finding survives only if it names a check from the list, a
 * script that was sent, and a line that exists in what was sent; its excerpt is then copied
 * from that script by ShipLua, so the evidence shown is never written by the model.
 */
export function validateFindings(
  output: ReviewOutput,
  scripts: ReviewScript[],
): { findings: AiReviewFindingDto[]; dropped: number; summary: string } {
  const byPath = new Map(scripts.map((s) => [promptPath(s.path), s]));
  const seen = new Set<string>();
  const findings: AiReviewFindingDto[] = [];
  let dropped = 0;
  for (const item of output.findings) {
    const check = checkById(item.check);
    const script = byPath.get(item.scriptPath.trim());
    const key = `${item.check}|${item.scriptPath}|${item.line}`;
    if (
      !check ||
      !script ||
      !Number.isInteger(item.line) ||
      item.line < 1 ||
      item.line > script.lines.length ||
      seen.has(key) ||
      findings.length >= MAX_MODEL_FINDINGS
    ) {
      dropped++;
      continue;
    }
    seen.add(key);
    const startLine = Math.max(1, item.line - EXCERPT_RADIUS);
    const endLine = Math.min(script.lines.length, item.line + EXCERPT_RADIUS);
    findings.push({
      check: check.id,
      category: check.category,
      severity: item.severity,
      confidence: item.confidence,
      title: clip(item.title, 200) || check.title,
      scriptPath: script.path,
      line: item.line,
      explanation: clip(item.explanation, 1500),
      fix: clip(item.fix, 2500),
      excerpt: { startLine, lines: script.lines.slice(startLine - 1, endLine) },
    });
  }
  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return { findings, dropped, summary: clip(output.summary, 1000) };
}
