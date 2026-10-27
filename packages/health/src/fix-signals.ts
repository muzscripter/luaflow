import type { FixFocus, FixSignalDto } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import type { HealthService } from './health.service.js';
import { metricInfo } from './insights.js';
import type { InsightsService } from './insights.service.js';

const HEALTH_FOCUS: Record<string, FixFocus> = {
  'crash-rate-new-version': 'client_crash',
  'crash-rate-rising': 'client_crash',
  'server-memory-grows': 'server_memory',
  'oom-exits-rising': 'server_memory',
  'server-crashes': 'server_memory',
  'server-frame-rate-low': 'frame_rate',
};

function metricFocus(metric: string): FixFocus {
  if (metric === 'ClientCrashRate15m') return 'client_crash';
  return metricInfo(metric)?.group === 'monetization' ? 'monetization' : 'engagement';
}

/**
 * The crashes and metric drops one experience has right now, from stored data only: the latest
 * game health checks and metrics that got worse after a recent release. Ids are stable, so a
 * fix request names one and the server reads its text again instead of trusting the plugin.
 */
export async function listFixSignals(
  health: HealthService,
  insights: InsightsService,
  ctx: MembershipContext,
  projectId: string,
): Promise<FixSignalDto[]> {
  const out: FixSignalDto[] = [];
  const { report } = await health.overview(ctx, projectId);
  if (report?.status === 'SUCCEEDED') {
    for (const alert of report.alerts) {
      const focus = HEALTH_FOCUS[alert.check];
      if (!focus) continue;
      out.push({
        id: `health:${report.id}:${alert.check}`,
        source: 'health',
        focus,
        severity: alert.severity,
        title: alert.title,
        detail: `${alert.detail} ${alert.advice}`.trim(),
        isMock: report.isMock,
      });
    }
  }
  for (const signal of await insights.signals(ctx)) {
    if (signal.project.id !== projectId) continue;
    out.push({
      id: `release:${signal.release.id}:${signal.row.metric}`,
      source: 'release',
      focus: metricFocus(signal.row.metric),
      severity: signal.level === 'warning' ? 'high' : 'medium',
      title: `${signal.row.label} got worse after ${signal.release.name}`,
      detail: signal.row.statement,
      isMock: signal.isMock,
    });
  }
  return out;
}
