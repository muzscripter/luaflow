import 'server-only';
import { parseRobloxXml, RULES, runAudit, type Finding } from '@luaflow/guardian';
import { brokenShop, buildPlaceXml } from '@luaflow/guardian/testing';
import type { SeverityDto } from '@luaflow/contracts';

/**
 * The website's sample report is a real Guardian run over the reference "broken shop" place
 * shipped with the engine, computed on the server. Nothing here is hand-written output.
 */

export interface SampleFinding {
  id: string;
  ruleId: string;
  severity: SeverityDto;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  category: string;
  title: string;
  message: string;
  impact: string;
  scriptPath: string | null;
  line: number | null;
  snippet: { startLine: number; lines: string[] } | null;
  fix: string;
}

export interface SampleScript {
  path: string;
  className: string;
  findings: number;
  worst: SeverityDto | null;
}

export interface SampleReport {
  fileName: string;
  durationMs: number;
  scripts: SampleScript[];
  findings: SampleFinding[];
  ruleCount: number;
  bySeverity: Record<SeverityDto, number>;
}

const upper = (s: Finding['severity']) => s.toUpperCase() as SeverityDto;
const ORDER: SeverityDto[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];

let cached: SampleReport | null = null;

export function getSampleReport(): SampleReport {
  if (cached) {
    return cached;
  }
  const xml = buildPlaceXml(brokenShop, [
    { className: 'RemoteEvent', path: 'ReplicatedStorage.Remotes.AddCoins' },
  ]);
  const project = parseRobloxXml(Buffer.from(xml), 'rbxlx');
  const report = runAudit(project);
  const findings: SampleFinding[] = report.findings.map((f) => ({
    id: f.fingerprint,
    ruleId: f.ruleId,
    severity: upper(f.severity),
    confidence: f.confidence.toUpperCase() as SampleFinding['confidence'],
    category: f.category,
    title: f.title,
    message: f.message,
    impact: f.impact,
    scriptPath: f.location?.scriptPath ?? null,
    line: f.location?.line ?? null,
    snippet: f.snippet ?? null,
    fix: f.recommendation.summary,
  }));
  const scripts: SampleScript[] = project.scripts.map((s) => {
    const own = findings.filter((f) => f.scriptPath === s.path);
    return {
      path: s.path,
      className: s.className,
      findings: own.length,
      worst: ORDER.find((sev) => own.some((f) => f.severity === sev)) ?? null,
    };
  });
  const bySeverity = Object.fromEntries(
    ORDER.map((s) => [s, findings.filter((f) => f.severity === s).length]),
  ) as Record<SeverityDto, number>;
  cached = {
    fileName: 'sample-shop.rbxlx',
    durationMs: Math.max(1, report.durationMs),
    scripts,
    findings,
    ruleCount: RULES.length,
    bySeverity,
  };
  return cached;
}

export function getRuleCatalog() {
  return RULES.map(({ id, title, category, description, version }) => ({
    id,
    title,
    category,
    description,
    version,
  }));
}
