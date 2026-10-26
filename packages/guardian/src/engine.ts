import {
  SEVERITY_ORDER,
  type AnalyzedScript,
  type Category,
  type Finding,
  type Rule,
  type RuleMeta,
  type Severity,
} from './findings.js';
import { buildInventory, type ProjectInventory } from './inventory.js';
import { lex } from './luau/lexer.js';
import type { ProjectSnapshot } from './model.js';
import { DATA_AND_NETWORK_RULES } from './rules/data-and-network.js';
import { MONETIZATION_RULES } from './rules/monetization.js';
import { RELIABILITY_RULES } from './rules/reliability.js';
import { SECURITY_RULES } from './rules/security.js';

/** Bumped whenever rule logic changes in a way that can change results. */
export const ENGINE_VERSION = '1.1.0';

export const RULES: readonly Rule[] = [
  ...MONETIZATION_RULES,
  ...SECURITY_RULES,
  ...RELIABILITY_RULES,
  ...DATA_AND_NETWORK_RULES,
];

export interface AuditSummary {
  bySeverity: Record<Severity, number>;
  byCategory: Record<Category, number>;
  total: number;
  /** Highest severity present, or null when there are no findings. */
  highestSeverity: Severity | null;
}

export interface RuleError {
  ruleId: string;
  message: string;
}

export interface AuditReport {
  engineVersion: string;
  format: ProjectSnapshot['format'];
  rules: RuleMeta[];
  summary: AuditSummary;
  inventory: ProjectInventory;
  findings: Finding[];
  warnings: string[];
  /** Rules that crashed. Their absence of findings is not evidence of absence of issues. */
  ruleErrors: RuleError[];
  durationMs: number;
}

const CATEGORIES: readonly Category[] = [
  'monetization',
  'security',
  'reliability',
  'performance',
  'quality',
];

function confidenceRank(confidence: Finding['confidence']): number {
  return confidence === 'high' ? 0 : confidence === 'medium' ? 1 : 2;
}

export function summarize(findings: readonly Finding[]): AuditSummary {
  const bySeverity = Object.fromEntries(SEVERITY_ORDER.map((s) => [s, 0])) as Record<
    Severity,
    number
  >;
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const finding of findings) {
    bySeverity[finding.severity]++;
    byCategory[finding.category]++;
  }
  return {
    bySeverity,
    byCategory,
    total: findings.length,
    highestSeverity: SEVERITY_ORDER.find((s) => bySeverity[s] > 0) ?? null,
  };
}

export function analyzeScripts(project: ProjectSnapshot): AnalyzedScript[] {
  return project.scripts.map((script) => {
    const { tokens, commentChars } = lex(script.source);
    return { script, tokens, commentChars, lines: script.source.split(/\r?\n/) };
  });
}

/** Runs every rule over the project. Pure apart from timing; never throws for rule failures. */
export function runAudit(project: ProjectSnapshot, rules: readonly Rule[] = RULES): AuditReport {
  const started = performance.now();
  const scripts = analyzeScripts(project);
  const findings: Finding[] = [];
  const ruleErrors: RuleError[] = [];
  const seen = new Set<string>();

  for (const rule of rules) {
    try {
      for (const finding of rule.run({ project, scripts })) {
        if (!seen.has(finding.fingerprint)) {
          seen.add(finding.fingerprint);
          findings.push(finding);
        }
      }
    } catch (error) {
      ruleErrors.push({
        ruleId: rule.id,
        message: error instanceof Error ? error.message.slice(0, 200) : 'Rule failed',
      });
    }
  }

  findings.sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      confidenceRank(a.confidence) - confidenceRank(b.confidence) ||
      (a.location?.scriptPath ?? '').localeCompare(b.location?.scriptPath ?? '') ||
      (a.location?.line ?? 0) - (b.location?.line ?? 0),
  );

  return {
    engineVersion: ENGINE_VERSION,
    format: project.format,
    rules: rules.map(({ id, version, category, title, description }) => ({
      id,
      version,
      category,
      title,
      description,
    })),
    summary: summarize(findings),
    inventory: buildInventory(project, scripts),
    findings,
    warnings: project.warnings,
    ruleErrors,
    durationMs: Math.round(performance.now() - started),
  };
}
