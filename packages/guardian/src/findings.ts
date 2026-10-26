import { createHash } from 'node:crypto';
import type { Token } from './luau/lexer.js';
import type { ProjectSnapshot, SourceScript } from './model.js';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Confidence = 'high' | 'medium' | 'low';
export type Category = 'monetization' | 'security' | 'reliability' | 'performance' | 'quality';

export const SEVERITY_ORDER: readonly Severity[] = ['critical', 'high', 'medium', 'low', 'info'];

export interface SourceLocation {
  scriptPath: string;
  scriptClass: SourceScript['className'];
  line: number;
  column: number;
}

export interface Recommendation {
  summary: string;
  steps: string[];
  /** Suggested Luau, shown as a proposal. Guardian never edits the project itself. */
  example?: string;
}

export interface Finding {
  ruleId: string;
  ruleVersion: number;
  category: Category;
  severity: Severity;
  confidence: Confidence;
  title: string;
  /** What was observed, specific to this occurrence. */
  message: string;
  /** Why it matters, written for a Roblox developer. */
  impact: string;
  location?: SourceLocation;
  /** Numbered source lines around the location, with secrets masked. */
  snippet?: { startLine: number; lines: string[] };
  recommendation: Recommendation;
  /** Stable across runs while the issue stays the same, used for dedupe and history. */
  fingerprint: string;
}

export interface AnalyzedScript {
  script: SourceScript;
  tokens: Token[];
  lines: string[];
  commentChars: number;
}

export interface RuleContext {
  project: ProjectSnapshot;
  scripts: AnalyzedScript[];
}

export interface RuleMeta {
  id: string;
  version: number;
  category: Category;
  title: string;
  description: string;
}

export interface Rule extends RuleMeta {
  run(context: RuleContext): Finding[];
}

const SECRET_PATTERNS: RegExp[] = [
  // Discord webhook tokens
  /(discord(?:app)?\.com\/api\/webhooks\/\d+\/)[A-Za-z0-9_-]+/gi,
  // Bearer tokens and common key prefixes
  /(bearer\s+)[A-Za-z0-9._~+/-]{12,}=*/gi,
  /\b(sk-[A-Za-z0-9_-]{4})[A-Za-z0-9_-]{12,}/g,
  /\b(gh[pousr]_[A-Za-z0-9]{4})[A-Za-z0-9]{20,}/g,
  /(_\|WARNING:-DO-NOT-SHARE-THIS\.--)[^"'\s]+/g,
];

export function maskSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((value, pattern) => value.replace(pattern, '$1••••••'), text);
}

const SNIPPET_RADIUS = 2;
const MAX_SNIPPET_LINE = 240;

export function snippetFor(script: AnalyzedScript, line: number): Finding['snippet'] {
  const startLine = Math.max(1, line - SNIPPET_RADIUS);
  const endLine = Math.min(script.lines.length, line + SNIPPET_RADIUS);
  const lines: string[] = [];
  for (let n = startLine; n <= endLine; n++) {
    const raw = script.lines[n - 1] ?? '';
    const clipped = raw.length > MAX_SNIPPET_LINE ? `${raw.slice(0, MAX_SNIPPET_LINE)} …` : raw;
    lines.push(maskSecrets(clipped));
  }
  return { startLine, lines };
}

export function locationOf(script: AnalyzedScript, token: Token | undefined): SourceLocation {
  return {
    scriptPath: script.script.path,
    scriptClass: script.script.className,
    line: token?.line ?? 1,
    column: token?.column ?? 1,
  };
}

/**
 * Fingerprints ignore line numbers so a finding survives unrelated edits above it.
 * `key` is the rule's notion of identity (for example the called API and its argument).
 */
export function fingerprint(ruleId: string, scriptPath: string | null, key: string): string {
  return createHash('sha256')
    .update(`${ruleId}\u0000${scriptPath ?? ''}\u0000${key}`)
    .digest('hex')
    .slice(0, 32);
}

export interface FindingInput extends Omit<
  Finding,
  'fingerprint' | 'location' | 'snippet' | 'ruleId' | 'ruleVersion' | 'category'
> {
  key: string;
  at?: { script: AnalyzedScript; token: Token | undefined };
}

export function makeFinding(rule: RuleMeta, input: FindingInput): Finding {
  const { key, at, ...rest } = input;
  return {
    ruleId: rule.id,
    ruleVersion: rule.version,
    category: rule.category,
    ...rest,
    ...(at
      ? {
          location: locationOf(at.script, at.token),
          snippet: snippetFor(at.script, at.token?.line ?? 1),
        }
      : {}),
    fingerprint: fingerprint(rule.id, at?.script.script.path ?? null, key),
  };
}
