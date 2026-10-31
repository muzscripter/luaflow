import { gameDisplayName, type SearchResultDto } from '@luaflow/contracts';
import type { TransactionClient } from '@luaflow/db';
import { optionalGameWhere, projectWhere, type MembershipContext } from '@luaflow/orgs';
import { roleCan } from '@luaflow/policy';

/** Results per kind; the palette shows a few of each rather than pages of one. */
const PER_KIND = 6;

const human = (status: string) =>
  status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');

/**
 * Searches what the member may read in one studio, by name or title. Conversations are only
 * the member's own. Kinds the member's role cannot read are left out, not refused.
 */
export async function searchStudio(
  tx: TransactionClient,
  ctx: MembershipContext,
  q: string,
): Promise<SearchResultDto[]> {
  const orgId = ctx.org.id;
  const role = ctx.membership.role;
  const text = { contains: q, mode: 'insensitive' as const };
  const taskNumber = /^#?\d{1,9}$/.test(q) ? Number(q.replace('#', '')) : null;

  const [conversations, projects, tasks, releases, events, agents, docs] = await Promise.all([
    roleCan(role, 'agent.read')
      ? tx.conversation.findMany({
          where: {
            orgId,
            userId: ctx.membership.userId,
            agentId: null,
            OR: [{ title: text }, { messages: { some: { text } } }],
            ...optionalGameWhere(ctx),
          },
          orderBy: { lastMessageAt: 'desc' },
          take: PER_KIND,
          select: { id: true, title: true, lastMessageAt: true, pinned: true },
        })
      : [],
    roleCan(role, 'project.read')
      ? tx.project.findMany({
          where: { orgId, deletedAt: null, status: 'ACTIVE', name: text, ...projectWhere(ctx) },
          orderBy: { name: 'asc' },
          take: PER_KIND,
          select: { id: true, name: true, robloxUniverseId: true },
        })
      : [],
    roleCan(role, 'task.read')
      ? tx.task.findMany({
          where: {
            orgId,
            OR: [{ title: text }, ...(taskNumber !== null ? [{ number: taskNumber }] : [])],
            ...optionalGameWhere(ctx),
          },
          orderBy: { updatedAt: 'desc' },
          take: PER_KIND,
          select: { id: true, number: true, title: true, status: true, updatedAt: true },
        })
      : [],
    roleCan(role, 'release.read')
      ? tx.release.findMany({
          where: { orgId, name: text, ...optionalGameWhere(ctx) },
          orderBy: { updatedAt: 'desc' },
          take: PER_KIND,
          select: { id: true, name: true, status: true, targetDate: true },
        })
      : [],
    roleCan(role, 'liveops.read')
      ? tx.liveOpsEvent.findMany({
          where: { orgId, name: text, ...optionalGameWhere(ctx) },
          orderBy: { startsAt: 'desc' },
          take: PER_KIND,
          select: { id: true, name: true, status: true, startsAt: true },
        })
      : [],
    roleCan(role, 'agent.read')
      ? tx.agent.findMany({
          where: { orgId, name: text, ...optionalGameWhere(ctx) },
          orderBy: { name: 'asc' },
          take: PER_KIND,
          select: { id: true, name: true, schedule: true, enabled: true, lastRunAt: true },
        })
      : [],
    roleCan(role, 'project.read')
      ? tx.doc.findMany({
          where: {
            orgId,
            archivedAt: null,
            OR: [{ title: text }, { body: text }],
            ...optionalGameWhere(ctx),
          },
          orderBy: { updatedAt: 'desc' },
          take: PER_KIND,
          select: { id: true, title: true, kind: true, updatedAt: true },
        })
      : [],
  ]);

  return [
    ...conversations.map((row): SearchResultDto => ({
      kind: 'conversation',
      id: row.id,
      title: row.title ?? 'Untitled conversation',
      detail: row.pinned ? 'Pinned' : null,
      at: row.lastMessageAt.toISOString(),
      number: null,
    })),
    ...projects.map((row): SearchResultDto => ({
      kind: 'experience',
      id: row.id,
      title: gameDisplayName({
        name: row.name,
        robloxUniverseId: row.robloxUniverseId?.toString() ?? null,
      }),
      detail: row.robloxUniverseId ? 'Roblox experience' : null,
      at: null,
      number: null,
    })),
    ...tasks.map((row): SearchResultDto => ({
      kind: 'task',
      id: row.id,
      title: row.title,
      detail: `#${row.number} · ${human(row.status)}`,
      at: row.updatedAt.toISOString(),
      number: row.number,
    })),
    ...releases.map((row): SearchResultDto => ({
      kind: 'release',
      id: row.id,
      title: row.name,
      detail: human(row.status),
      at: row.targetDate?.toISOString() ?? null,
      number: null,
    })),
    ...events.map((row): SearchResultDto => ({
      kind: 'event',
      id: row.id,
      title: row.name,
      detail: human(row.status),
      at: row.startsAt.toISOString(),
      number: null,
    })),
    ...agents.map((row): SearchResultDto => ({
      kind: 'agent',
      id: row.id,
      title: row.name,
      detail: !row.enabled
        ? 'Paused'
        : row.schedule === 'NONE'
          ? 'Runs when asked'
          : human(row.schedule),
      at: row.lastRunAt?.toISOString() ?? null,
      number: null,
    })),
    ...docs.map((row): SearchResultDto => ({
      kind: 'doc',
      id: row.id,
      title: row.title,
      detail: human(row.kind),
      at: row.updatedAt.toISOString(),
      number: null,
    })),
  ];
}
