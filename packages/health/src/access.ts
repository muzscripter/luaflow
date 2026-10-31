import type { AnalyticsAccessRowDto, AnalyticsAccessState } from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import { projectWhere, type MembershipContext } from '@luaflow/orgs';
import type { HealthAuthorizer } from './health.service.js';

const NEVER =
  'shipLua never asks for a Roblox password, a .ROBLOSECURITY cookie or a bot account: only Roblox’s own sign-in or an API key you create.';

type Owner = AnalyticsAccessRowDto['owner'];

/** Who has to say yes on Roblox, in plain words. */
export function approverFor(owner: Owner): string {
  if (owner?.kind === 'group') {
    return `The experience belongs to Roblox group ${owner.id}, so the group owner, or a group member allowed to manage its experiences, has to approve.`;
  }
  if (owner?.kind === 'user') {
    return `The experience belongs to Roblox user ${owner.id}, so that account has to approve.`;
  }
  return 'Whoever owns the experience on Roblox has to approve: the owning account, or for a group game the group owner or an admin allowed to manage its experiences.';
}

/** The next steps for one state. Each step is something a person can do now. */
export function stepsFor(
  state: AnalyticsAccessState,
  owner: Owner,
  method: 'ROBLOX_OAUTH' | 'ROBLOX_API_KEY' | null,
): string[] {
  const who =
    owner?.kind === 'group' ? 'the group owner or an allowed group admin' : 'the owning account';
  switch (state) {
    case 'connected':
      return [];
    case 'needs_universe':
      return [
        'Open the experience in shipLua, go to Settings and paste its universe ID (Creator Hub shows it on the experience overview).',
        'Then connect Roblox on Integrations.',
      ];
    case 'not_connected':
      return [
        `On Integrations, choose Connect Roblox and sign in as ${who}.`,
        'On Roblox’s permission screen, pick this experience and leave “Read analytics” on.',
        'If that account cannot sign in here, it can create an API key in Creator Hub (Open Cloud) with “universe.analytics:read” for only this experience, and an owner or admin adds it on Integrations.',
        NEVER,
      ];
    case 'missing_permission':
      return method === 'ROBLOX_API_KEY'
        ? [
            'In Creator Hub, open the API key used here and add Read analytics for this experience. The scope is universe.analytics:read (some keys list it as universe-analytics:read).',
            'Then choose Check again on Integrations.',
          ]
        : [
            `Choose Reconnect Roblox, signed in as ${who}. That asks again for universe.analytics:read and opens Roblox’s permission screen.`,
            'On that screen, select this experience and leave Read analytics on. A connection that skips the experience cannot read its analytics, even when the account is linked.',
            'If Read analytics is not offered, this account cannot manage the experience. An owner can instead create an Open Cloud API key with universe.analytics:read for only this experience and add it on Integrations.',
            NEVER,
          ];
    case 'not_checked':
      return [
        'On Integrations, choose Check again so shipLua can see what the connection can read.',
      ];
    case 'error':
      return [
        'Choose Check again on Integrations. If it keeps failing, reconnect: the grant may have been revoked on Roblox.',
      ];
  }
}

/**
 * The one sentence for a linked connection that still cannot read analytics. Says whether the
 * experience was left off the consent screen or the analytics scope itself is missing, and names
 * the scope to grant.
 */
export function permissionDetail(input: {
  label: string;
  capabilityDetail: string | null;
  state: 'MISSING_SCOPE' | 'UNSUPPORTED';
  universeId: string | null;
}): string {
  const name = `“${input.label}”`;
  const universe = input.universeId ? ` (universe ${input.universeId})` : '';
  if (input.capabilityDetail?.includes('was not selected')) {
    return `${name} is linked, but this experience${universe} was not selected on Roblox’s permission screen. Reconnect, select this experience, and leave Read analytics on. That permission is the scope universe.analytics:read.`;
  }
  if (input.state === 'UNSUPPORTED') {
    return `${name} cannot read analytics for this experience with this kind of connection.`;
  }
  return `${name} is linked but was not given permission to read analytics for this experience${universe}. Reconnect and grant Read analytics (universe.analytics:read). On an Open Cloud API key the same permission may be listed as universe-analytics:read.`;
}

/**
 * For every active experience: can shipLua read its Roblox analytics, and if not, who has to do
 * what. Built only from stored discovery results, so it never calls Roblox.
 */
export async function analyticsAccess(
  db: DatabaseClient,
  authorizer: HealthAuthorizer,
  ctx: MembershipContext,
): Promise<AnalyticsAccessRowDto[]> {
  await authorizer.assertAllowed(ctx, 'analytics.read');
  const orgId = ctx.org.id;
  return withTenant(db, orgId, async (tx) => {
    const projects = await tx.project.findMany({
      where: { orgId, deletedAt: null, status: 'ACTIVE', ...projectWhere(ctx) },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: {
        connectionLinks: {
          include: { connection: true },
        },
        capabilities: {
          where: { capability: 'ANALYTICS_READ' },
          include: { connection: true },
          orderBy: { checkedAt: 'desc' },
        },
      },
    });
    // Last successful metrics read per experience, so "connected" also says how fresh the data is.
    const syncs = await tx.jobRun.findMany({
      where: {
        orgId,
        type: 'health.refresh',
        status: 'SUCCEEDED',
        projectId: { in: projects.map((project) => project.id) },
      },
      orderBy: { finishedAt: 'desc' },
      distinct: ['projectId'],
      select: { projectId: true, finishedAt: true },
    });
    const lastSync = new Map(syncs.map((run) => [run.projectId, run.finishedAt]));
    return projects.map((project) => {
      const owner: Owner =
        project.robloxOwnerKind === 'user' || project.robloxOwnerKind === 'group'
          ? { kind: project.robloxOwnerKind, id: project.robloxOwnerId?.toString() ?? '' }
          : null;
      const live = project.capabilities.filter(
        (c) => c.connection.status !== 'REVOKED' && c.connection.revokedAt === null,
      );
      const linked = project.connectionLinks.filter(
        (l) => l.connection.status !== 'REVOKED' && l.connection.revokedAt === null,
      );
      const pick =
        live.find((c) => c.state === 'AVAILABLE') ??
        live.find((c) => c.state === 'MISSING_SCOPE' || c.state === 'UNSUPPORTED') ??
        live.find((c) => c.state === 'ERROR') ??
        live[0];
      let state: AnalyticsAccessState;
      let detail: string;
      if (project.robloxUniverseId === null) {
        state = 'needs_universe';
        detail = 'shipLua does not know which Roblox experience this is yet.';
      } else if (pick && pick.connection.status === 'EXPIRED') {
        state = 'error';
        detail = `“${pick.connection.label}” expired on Roblox and needs to be connected again.`;
      } else if (pick?.state === 'AVAILABLE') {
        state = 'connected';
        detail = `Analytics are read through “${pick.connection.label}”.`;
      } else if (pick?.state === 'MISSING_SCOPE' || pick?.state === 'UNSUPPORTED') {
        state = 'missing_permission';
        detail = permissionDetail({
          label: pick.connection.label,
          capabilityDetail: pick.detail,
          state: pick.state,
          universeId: project.robloxUniverseId?.toString() ?? null,
        });
      } else if (pick?.state === 'ERROR') {
        state = 'error';
        detail = pick.detail ?? 'The last check with Roblox failed.';
      } else if (linked.length > 0) {
        state = 'not_checked';
        detail = 'A Roblox connection is linked but has not been checked yet.';
      } else {
        state = 'not_connected';
        detail = 'No Roblox connection covers this experience.';
      }
      const connection = pick?.connection ?? linked[0]?.connection ?? null;
      return {
        project: {
          id: project.id,
          name: project.name,
          robloxUniverseId: project.robloxUniverseId?.toString() ?? null,
        },
        state,
        detail,
        owner,
        approver: approverFor(owner),
        steps: stepsFor(state, owner, connection?.method ?? null),
        connection: connection
          ? {
              id: connection.id,
              label: connection.label,
              method: connection.method,
              isMock: connection.isMock,
            }
          : null,
        checkedAt: pick?.checkedAt.toISOString() ?? null,
        lastSyncAt: lastSync.get(project.id)?.toISOString() ?? null,
      };
    });
  });
}
