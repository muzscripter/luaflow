import type { AnalyticsAccessRowDto, AnalyticsAccessState } from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import { projectWhere, type MembershipContext } from '@luaflow/orgs';
import type { HealthAuthorizer } from './health.service.js';

const NEVER =
  'ShipLua never asks for a Roblox password, a .ROBLOSECURITY cookie or a bot account: only Roblox’s own sign-in or an API key you create.';

/** Scope the Analytics Query API requires. Verified in doc 06 and ADR-0007. */
export const ANALYTICS_READ_SCOPE = 'universe.analytics:read';

/**
 * What to say when a linked connection cannot read analytics. Names the scope and the next
 * action, so the screen is not a dead end.
 */
export function missingAnalyticsPermissionCopy(
  label: string | null,
  method: 'ROBLOX_OAUTH' | 'ROBLOX_API_KEY' | null,
): string {
  const linked = label ? `“${label}” is linked. ` : '';
  if (method === 'ROBLOX_API_KEY') {
    return `${linked}In Creator Hub, add “${ANALYTICS_READ_SCOPE}” for this experience on that API key, then choose Check again on Integrations.`;
  }
  return `${linked}Reconnect and, on Roblox’s permission screen, pick this experience and turn on Read analytics (${ANALYTICS_READ_SCOPE}).`;
}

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
        'Open the experience in ShipLua, go to Settings and paste its universe ID (Creator Hub shows it on the experience overview).',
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
            `In Creator Hub, open the API key used here and add “${ANALYTICS_READ_SCOPE}” for this experience.`,
            'Then choose Check again on Integrations.',
          ]
        : [
            `Choose Reconnect and sign in on Roblox as ${who}.`,
            `On the permission screen, pick this experience and turn on “Read analytics” (${ANALYTICS_READ_SCOPE}). Roblox only offers it for experiences that account can manage.`,
            NEVER,
          ];
    case 'not_checked':
      return [
        'On Integrations, choose Check again so ShipLua can see what the connection can read.',
      ];
    case 'error':
      return [
        'Choose Check again on Integrations. If it keeps failing, reconnect: the grant may have been revoked on Roblox.',
      ];
  }
}

/**
 * For every active experience: can ShipLua read its Roblox analytics, and if not, who has to do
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
        detail = 'ShipLua does not know which Roblox experience this is yet.';
      } else if (pick && pick.connection.status === 'EXPIRED') {
        state = 'error';
        detail = `“${pick.connection.label}” expired on Roblox and needs to be connected again.`;
      } else if (pick?.state === 'AVAILABLE') {
        state = 'connected';
        detail = `Analytics are read through “${pick.connection.label}”.`;
      } else if (pick?.state === 'MISSING_SCOPE' || pick?.state === 'UNSUPPORTED') {
        state = 'missing_permission';
        detail = missingAnalyticsPermissionCopy(pick.connection.label, pick.connection.method);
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
      };
    });
  });
}
