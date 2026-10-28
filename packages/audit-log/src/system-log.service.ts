import type {
  SystemLogCategory,
  SystemLogEntry,
  SystemLogLevel,
  SystemLogQuery,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';

/** Audit actions worth showing in Logs, with how to describe them. */
const AUDIT_EVENTS: Record<
  string,
  { level: SystemLogLevel; category: SystemLogCategory; title: string; fix: SystemLogEntry['fix'] }
> = {
  'connection.expired': {
    level: 'error',
    category: 'connections',
    title: 'Roblox connection stopped working',
    fix: 'reconnect_roblox',
  },
  'connection.oauth_failed': {
    level: 'warning',
    category: 'connections',
    title: 'Connecting Roblox failed',
    fix: 'open_integrations',
  },
  'connection.created': {
    level: 'success',
    category: 'connections',
    title: 'Roblox connected',
    fix: null,
  },
  'connection.updated': {
    level: 'success',
    category: 'connections',
    title: 'Roblox connection renewed',
    fix: null,
  },
  'connection.revoked': {
    level: 'info',
    category: 'connections',
    title: 'Roblox connection removed',
    fix: null,
  },
  'studio.pairing_approved': {
    level: 'success',
    category: 'studio',
    title: 'Roblox Studio signed in',
    fix: null,
  },
  'studio.token_revoked': {
    level: 'info',
    category: 'studio',
    title: 'Roblox Studio disconnected',
    fix: 'open_studio',
  },
};

/** Background job types in words. Unknown types fall back to their machine name. */
const JOB_TITLES: Record<string, string> = {
  'connections.discover': 'Checked Roblox access',
  'insights.refresh': 'Refreshed Roblox metrics',
  'health.refresh': 'Refreshed game health',
  'audit.run': 'Code review',
};

const JOB_LEVEL: Record<string, SystemLogLevel> = {
  FAILED: 'error',
  CANCELLED: 'warning',
  SUCCEEDED: 'success',
  RUNNING: 'info',
  QUEUED: 'info',
};

/** Error messages that mean the person has to reconnect Roblox. */
const RECONNECT_HINT = /reconnect/i;

/**
 * Reads background jobs and selected audit events for one studio, newest first, as plain
 * entries for the Logs page. Messages are the safe ones stored at the time (never secrets).
 */
export class SystemLogService {
  constructor(private readonly db: DatabaseClient) {}

  async list(orgId: string, query: SystemLogQuery): Promise<{ items: SystemLogEntry[] }> {
    const before = query.before ? new Date(query.before) : undefined;
    const take = query.limit;
    const wantJobs = query.category === undefined || query.category === 'jobs';
    const auditKinds = Object.entries(AUDIT_EVENTS)
      .filter(([, e]) => query.category === undefined || e.category === query.category)
      .filter(([, e]) => query.level === undefined || e.level === query.level)
      .map(([action]) => action);
    const jobStatuses = Object.entries(JOB_LEVEL)
      .filter(([, level]) => query.level === undefined || level === query.level)
      .map(([status]) => status) as ('FAILED' | 'CANCELLED' | 'SUCCEEDED' | 'RUNNING' | 'QUEUED')[];

    const [jobs, audits] = await withTenant(this.db, orgId, async (tx) =>
      Promise.all([
        wantJobs && jobStatuses.length > 0
          ? tx.jobRun.findMany({
              where: {
                orgId,
                status: { in: jobStatuses },
                ...(before ? { queuedAt: { lt: before } } : {}),
              },
              orderBy: { queuedAt: 'desc' },
              take,
            })
          : Promise.resolve([]),
        auditKinds.length > 0
          ? tx.auditLog.findMany({
              where: {
                orgId,
                action: { in: auditKinds },
                ...(before ? { createdAt: { lt: before } } : {}),
              },
              orderBy: { createdAt: 'desc' },
              take,
            })
          : Promise.resolve([]),
      ]),
    );

    const entries: SystemLogEntry[] = [
      ...jobs.map((run): SystemLogEntry => {
        const level = JOB_LEVEL[run.status] ?? 'info';
        const title = JOB_TITLES[run.type] ?? run.type;
        const failed = run.status === 'FAILED';
        return {
          id: `job:${run.id}`,
          at: (run.finishedAt ?? run.startedAt ?? run.queuedAt).toISOString(),
          level,
          category: 'jobs',
          kind: run.type,
          title: failed
            ? `${title}: failed`
            : run.status === 'SUCCEEDED'
              ? title
              : `${title}: ${run.status.toLowerCase()}`,
          detail: run.errorMessage,
          fix:
            failed && run.errorMessage && RECONNECT_HINT.test(run.errorMessage)
              ? 'reconnect_roblox'
              : null,
          projectId: run.projectId,
          attempts: run.attempts,
        };
      }),
      ...audits.map((row): SystemLogEntry => {
        const event = AUDIT_EVENTS[row.action]!;
        const metadata = (row.metadata as Record<string, unknown> | null) ?? {};
        const reason = typeof metadata['reason'] === 'string' ? metadata['reason'] : null;
        const label = typeof metadata['label'] === 'string' ? metadata['label'] : null;
        return {
          id: `audit:${row.id}`,
          at: row.createdAt.toISOString(),
          level: event.level,
          category: event.category,
          kind: row.action,
          title: label ? `${event.title}: ${label}` : event.title,
          detail: reason,
          fix: event.fix,
          projectId: null,
          attempts: null,
        };
      }),
    ];
    entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    return { items: entries.slice(0, take) };
  }
}
