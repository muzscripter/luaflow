import type { AuditRunDto, FindingDto, ProjectDto, SeverityCounts } from '@luaflow/contracts';
import type { AuditRun, Finding, FindingEvidence, Project, SourceSnapshot } from '@luaflow/db';

export const emptySeverityCounts = (): SeverityCounts => ({
  CRITICAL: 0,
  HIGH: 0,
  MEDIUM: 0,
  LOW: 0,
  INFO: 0,
});

export function toProjectDto(
  project: Project,
  openFindings: SeverityCounts,
  lastAudit: AuditRun | null,
): ProjectDto {
  return {
    id: project.id,
    name: project.name,
    robloxUniverseId: project.robloxUniverseId?.toString() ?? null,
    status: project.status,
    notes: project.notes,
    createdAt: project.createdAt.toISOString(),
    openFindings,
    lastAudit: lastAudit
      ? {
          id: lastAudit.id,
          status: lastAudit.status,
          finishedAt: lastAudit.finishedAt?.toISOString() ?? null,
          findingsTotal: lastAudit.findingsTotal,
        }
      : null,
    discovery:
      project.discoveredVia && project.discoveredAt
        ? {
            via: project.discoveredVia.toLowerCase() as 'studio' | 'mcp' | 'connection',
            label: project.discoveredLabel,
            at: project.discoveredAt.toISOString(),
          }
        : null,
  };
}

export function toAuditRunDto(
  run: AuditRun & { sourceSnapshot: SourceSnapshot | null },
  requestedBy: { id: string; displayName: string } | null,
): AuditRunDto {
  const source = run.sourceSnapshot;
  return {
    id: run.id,
    projectId: run.projectId,
    status: run.status,
    trigger: run.trigger,
    ruleSetVersion: run.ruleSetVersion,
    findingsTotal: run.findingsTotal,
    findingsOpened: run.findingsOpened,
    findingsResolved: run.findingsResolved,
    durationMs: run.durationMs,
    errorCode: run.errorCode,
    errorMessage: run.errorMessage,
    createdAt: run.createdAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    source: source
      ? {
          kind: source.kind,
          fileName: source.fileName,
          sha256: source.sha256,
          sizeBytes: Number(source.sizeBytes),
          scriptCount: source.scriptCount,
        }
      : null,
    requestedBy,
  };
}

export function toFindingDto(finding: Finding, evidence: FindingEvidence | null): FindingDto {
  const recommendation = finding.recommendation as FindingDto['recommendation'];
  return {
    id: finding.id,
    ruleId: finding.ruleId,
    ruleVersion: finding.ruleVersion,
    category: finding.category,
    severity: finding.severity,
    confidence: finding.confidence,
    title: finding.title,
    description: finding.description,
    impact: finding.impact,
    recommendation: {
      summary: recommendation.summary,
      steps: recommendation.steps,
      ...(recommendation.example ? { example: recommendation.example } : {}),
    },
    scriptPath: finding.scriptPath,
    line: finding.line,
    status: finding.status,
    firstSeenAt: finding.firstSeenAt.toISOString(),
    lastSeenAt: finding.lastSeenAt.toISOString(),
    resolvedAt: finding.resolvedAt?.toISOString() ?? null,
    evidence: evidence
      ? { subject: evidence.subject, lineStart: evidence.lineStart, excerpt: evidence.excerpt }
      : null,
  };
}
