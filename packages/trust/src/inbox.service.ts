import { loadGameScope, optionalGameWhere } from '@luaflow/orgs';
import {
  CHANGELOG,
  discoveryText,
  discoveryUrl,
  type InboxItemDto,
  type InboxMarkRequest,
  type InboxResponse,
  type ProjectDiscoveryDto,
  type WhatsNewResponse,
} from '@luaflow/contracts';
import { uuidv7 } from '@luaflow/security';
import { withTenant, type DatabaseClient, type Project, type TransactionClient } from '@luaflow/db';

/** An unusual game number, already grouped and worded (built in @luaflow/analytics). */
export interface InboxAlert {
  projectId: string;
  day: string;
  bad: boolean;
  title: string;
  preview: string;
  body: string[];
  question: string;
  createdAt: Date;
}

/** Where alerts come from: one studio's games, limited to the ones the member can see. */
export interface InboxAlertSource {
  forStudio(orgId: string, games: ReadonlySet<string> | null): Promise<InboxAlert[]>;
}

/** Brain's newest Today / Tomorrow plan per game (built in @luaflow/agents). */
export interface InboxBrief {
  projectId: string;
  projectName: string;
  plan: {
    day: string;
    summary: string | null;
    today: { agentName: string; step: string }[];
    tomorrow: { agentName: string; step: string }[];
  };
  at: Date;
}

export interface InboxBriefSource {
  latestPlans(orgId: string, games: ReadonlySet<string> | null, since: Date): Promise<InboxBrief[]>;
}

export interface InboxOptions {
  clock?: () => Date;
  alerts?: InboxAlertSource;
  briefs?: InboxBriefSource;
}

/** Morning summaries stay in the inbox this long; each game's newest one is shown. */
const BRIEF_MS = 3 * 24 * 60 * 60 * 1000;

/** The person the inbox belongs to. */
export interface InboxUser {
  id: string;
  email: string;
  createdAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** New accounts still see what shipped in the two weeks before they joined. */
const BACKFILL_MS = 14 * DAY_MS;
/** Announcements and report updates older than this drop out of the inbox. */
const HISTORY_MS = 90 * DAY_MS;
/** Open tasks assigned to you that were touched this recently show in the inbox. */
const ASSIGNED_MS = 30 * DAY_MS;
const MAX_STUDIOS = 10;

type Draft = Omit<InboxItemDto, 'read' | 'archived' | 'ask'> & { ask?: InboxItemDto['ask'] };

const ROLE_WORD: Record<string, string> = {
  OWNER: 'an owner',
  ADMIN: 'an admin',
  PROJECT_MANAGER: 'a project manager',
  DEVELOPER: 'a developer',
  ANALYST: 'an analyst',
  VIEWER: 'a viewer',
};

const REPORT_STATUS_WORD: Record<string, string> = {
  NEW: 'received',
  TRIAGED: 'looked at',
  PLANNED: 'planned',
  FIXED: 'fixed',
  WONT_FIX: 'not planned for now',
  DUPLICATE: 'a duplicate of a known issue',
};

/**
 * A Linear-style inbox for one person. Items are assembled on read from what already exists
 * (a welcome note, announcements, updates on their reports, pending invitations, and messages
 * addressed to them). Release notes are not included; they are What's new. Only read and
 * archive state is stored for the assembled items.
 */
export class InboxService {
  private readonly clock: () => Date;
  private readonly alerts: InboxAlertSource | undefined;
  private readonly briefs: InboxBriefSource | undefined;

  constructor(
    private readonly db: DatabaseClient,
    options: InboxOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.alerts = options.alerts;
    this.briefs = options.briefs;
  }

  async list(user: InboxUser): Promise<InboxResponse> {
    const drafts = await this.drafts(user);
    const states = await this.db.inboxState.findMany({
      where: { userId: user.id, itemKey: { in: drafts.map((item) => item.key) } },
    });
    const byKey = new Map(states.map((state) => [state.itemKey, state]));
    const items = drafts
      .map((item) => {
        const state = byKey.get(item.key);
        return {
          ...item,
          ask: item.ask ?? null,
          read: Boolean(state?.readAt),
          archived: Boolean(state?.archivedAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { items, unread: items.filter((item) => !item.read && !item.archived).length };
  }

  async unreadCount(user: InboxUser): Promise<number> {
    return (await this.list(user)).unread;
  }

  async mark(userId: string, input: InboxMarkRequest): Promise<void> {
    const now = this.clock();
    const fields = {
      ...(input.read !== undefined ? { readAt: input.read ? now : null } : {}),
      // Archiving also reads it, like Linear.
      ...(input.archived !== undefined
        ? { archivedAt: input.archived ? now : null, ...(input.archived ? { readAt: now } : {}) }
        : {}),
    };
    await this.db.$transaction(
      [...new Set(input.keys)].map((itemKey) =>
        this.db.inboxState.upsert({
          where: { userId_itemKey: { userId, itemKey } },
          create: { userId, itemKey, ...fields },
          update: fields,
        }),
      ),
    );
  }

  /** Product release notes, with their own read state so they do not count as inbox unread. */
  async whatsNew(user: InboxUser): Promise<WhatsNewResponse> {
    const now = this.clock();
    const freshSince = new Date(user.createdAt.getTime() - BACKFILL_MS);
    const keys = CHANGELOG.map((entry) => `whatsnew:${entry.id}`);
    const states = await this.db.inboxState.findMany({
      where: { userId: user.id, itemKey: { in: keys } },
    });
    const readKeys = new Set(states.filter((state) => state.readAt).map((state) => state.itemKey));
    const items = CHANGELOG.map((entry) => {
      const createdAt = new Date(
        Math.min(new Date(`${entry.date}T12:00:00Z`).getTime(), now.getTime()),
      );
      const fresh = createdAt >= freshSince;
      const read = readKeys.has(`whatsnew:${entry.id}`) || !fresh;
      return {
        id: entry.id,
        date: entry.date,
        title: entry.title,
        summary: entry.summary,
        changes: entry.changes.map((change) => ({ tag: change.tag, text: change.text })),
        createdAt: createdAt.toISOString(),
        read,
      };
    });
    return { items, unread: items.filter((item) => !item.read).length };
  }

  async markAllRead(user: InboxUser): Promise<void> {
    const { items } = await this.list(user);
    const keys = items.filter((item) => !item.read).map((item) => item.key);
    for (let i = 0; i < keys.length; i += 100) {
      await this.mark(user.id, { keys: keys.slice(i, i + 100), read: true });
    }
  }

  /**
   * Per studio you belong to: open tasks someone else assigned to you, and alerts about game
   * numbers that moved far from usual in the games you can see.
   */
  private async studioItems(user: InboxUser, now: Date): Promise<Draft[]> {
    const memberships = await this.db.membership.findMany({
      where: { userId: user.id, org: { deletedAt: null } },
      include: { org: { select: { id: true, name: true, slug: true } } },
      orderBy: { createdAt: 'asc' },
      take: MAX_STUDIOS,
    });
    const since = new Date(now.getTime() - ASSIGNED_MS);
    const drafts: Draft[] = [];
    // One studio at a time: each read runs in its own tenant transaction.
    for (const { org, role } of memberships) {
      const games = await loadGameScope(this.db, org.id, user.id, role);
      const tasks = await withTenant(this.db, org.id, async (tx) =>
        tx.task.findMany({
          where: {
            orgId: org.id,
            ...optionalGameWhere({ games }),
            assigneeId: user.id,
            createdById: { not: user.id },
            status: { notIn: ['DONE', 'CANCELED'] },
            updatedAt: { gte: since },
          },
          orderBy: { updatedAt: 'desc' },
          take: 20,
          select: { id: true, number: true, title: true, description: true, createdAt: true },
        }),
      );
      drafts.push(
        ...tasks.map((task): Draft => ({
          key: `task:${task.id}`,
          kind: 'ASSIGNED',
          title: task.title,
          preview: `Assigned to you in ${org.name}`,
          body: [task.description?.slice(0, 600) || 'No description yet.'],
          bullets: [],
          actions: [],
          link: null,
          level: null,
          from: org.name,
          path: `/app/${org.slug}/tasks?task=${task.number}`,
          createdAt: task.createdAt.toISOString(),
        })),
      );
      const found = await withTenant(this.db, org.id, (tx) =>
        tx.project.findMany({
          where: {
            orgId: org.id,
            deletedAt: null,
            ...(games === null ? {} : { id: { in: [...games] } }),
            discoveredAt: { gte: since },
          },
          orderBy: { discoveredAt: 'desc' },
          take: 20,
        }),
      );
      drafts.push(...found.flatMap((project) => discoveredDraft(project, org)));
      const alerts = this.alerts ? await this.alerts.forStudio(org.id, games) : [];
      drafts.push(
        ...alerts.map((alert): Draft => ({
          key: `alert:${alert.projectId}:${alert.day}`,
          kind: 'ALERT',
          title: alert.title,
          preview: alert.preview,
          body: alert.body,
          bullets: [],
          actions: [],
          link: null,
          level: null,
          from: org.name,
          path: `/app/${org.slug}/experiences/${alert.projectId}/anomalies`,
          ask: { orgId: org.id, projectId: alert.projectId, question: alert.question },
          createdAt: alert.createdAt.toISOString(),
        })),
      );
      const briefs = this.briefs
        ? await this.briefs.latestPlans(org.id, games, new Date(now.getTime() - BRIEF_MS))
        : [];
      drafts.push(...briefs.map((brief) => briefDraft(brief, org)));
    }
    return drafts;
  }

  private async drafts(user: InboxUser): Promise<Draft[]> {
    const now = this.clock();
    const historySince = new Date(now.getTime() - HISTORY_MS);
    const [announcements, reports, invitations] = await Promise.all([
      this.db.announcement.findMany({
        where: {
          startsAt: { lte: now, gte: new Date(user.createdAt.getTime() - BACKFILL_MS) },
          AND: { startsAt: { gte: historySince } },
        },
        orderBy: { startsAt: 'desc' },
        take: 30,
      }),
      this.db.productReport.findMany({
        where: {
          userId: user.id,
          updatedAt: { gte: historySince },
          OR: [{ reply: { not: null } }, { status: { not: 'NEW' } }],
        },
        include: { knownIssue: true },
        orderBy: { updatedAt: 'desc' },
        take: 30,
      }),
      this.db.invitation.findMany({
        where: {
          email: user.email.toLowerCase(),
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        include: { org: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const welcome: Draft = {
      key: 'welcome',
      kind: 'WELCOME',
      title: 'Welcome to shipLua',
      preview: 'Four steps to get your studio set up.',
      body: [
        'shipLua keeps your Roblox studio’s work in one place: tasks and releases, game numbers from Roblox, security checks from the Studio plugin, and an AI that can read all of it.',
        'These steps take a few minutes each. Replies, invitations and messages from the shipLua team land in this inbox. Product updates are under What’s new.',
      ],
      bullets: [],
      actions: [
        {
          label: 'Connect Roblox',
          description: 'Read your experiences, game passes and daily numbers.',
          target: 'integrations',
        },
        {
          label: 'Install the Studio plugin',
          description: 'Check your place for bugs and connect your game from inside Roblox Studio.',
          target: 'settings',
        },
        {
          label: 'Invite your team',
          description: 'Send an invite or share a link, and pick each person’s role.',
          target: 'team',
        },
        {
          label: 'Ask the AI',
          description: 'Ask what to fix first, or plan your next update.',
          target: 'ai',
        },
      ],
      link: null,
      level: null,
      from: 'shipLua',
      path: null,
      createdAt: user.createdAt.toISOString(),
    };

    const messages = await this.db.inboxMessage.findMany({
      where: { userId: user.id, createdAt: { gte: historySince } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return [
      welcome,
      ...(await this.studioItems(user, now)),
      ...messages.map((row): Draft => ({
        key: `message:${row.id}`,
        kind: row.kind,
        title: row.title,
        preview: row.body.replace(/\s+/g, ' ').slice(0, 180),
        body: row.body.split(/\n\n+/).filter((paragraph) => paragraph.length > 0),
        bullets: [],
        actions: [],
        link: null,
        level: null,
        from: row.fromName,
        path: row.path,
        createdAt: row.createdAt.toISOString(),
      })),
      ...announcements.map((row): Draft => ({
        key: `announcement:${row.id}`,
        kind: 'ANNOUNCEMENT',
        title: row.title,
        preview: row.body,
        body: [row.body],
        bullets: [],
        actions:
          row.level === 'INCIDENT' || row.level === 'MAINTENANCE'
            ? [
                {
                  label: 'Status page',
                  description: 'Known issues and workarounds.',
                  target: 'status',
                },
              ]
            : [],
        link: row.linkUrl && row.linkLabel ? { url: row.linkUrl, label: row.linkLabel } : null,
        level: row.level,
        from: 'shipLua team',
        path: null,
        createdAt: row.startsAt.toISOString(),
      })),
      ...reports.map((row): Draft => {
        const status = REPORT_STATUS_WORD[row.status] ?? 'updated';
        const body = [`Your report “${row.title}” is ${status}.`];
        if (row.reply) body.push(row.reply);
        if (row.knownIssue?.published) {
          body.push(`It is tracked as the known issue “${row.knownIssue.title}”.`);
        }
        return {
          // The update time is part of the key, so a new reply or status shows as unread again.
          key: `report:${row.id}:${row.updatedAt.getTime()}`,
          kind: 'REPORT',
          title: `Update on “${row.title}”`,
          preview: row.reply ?? `Marked ${status}.`,
          body,
          bullets: [],
          actions: [
            {
              label: 'Your reports',
              description: 'All your reports and their status.',
              target: 'help',
            },
          ],
          link: null,
          level: null,
          from: 'shipLua team',
          path: null,
          createdAt: row.updatedAt.toISOString(),
        };
      }),
      ...invitations.map((row): Draft => ({
        key: `invitation:${row.id}`,
        kind: 'INVITATION',
        title: `You are invited to ${row.org.name}`,
        preview: `Join as ${ROLE_WORD[row.role] ?? 'a member'}.`,
        body: [
          `You were invited to join ${row.org.name} as ${ROLE_WORD[row.role] ?? 'a member'}.`,
          `To accept, open the invitation email we sent to ${user.email}. The link there confirms it is really you. It expires on ${row.expiresAt.toISOString().slice(0, 10)}.`,
        ],
        bullets: [],
        actions: [],
        link: null,
        level: null,
        from: row.org.name,
        path: null,
        createdAt: row.createdAt.toISOString(),
      })),
    ];
  }
}

export interface InboxNotice {
  kind: 'GIFT' | 'ADMIN';
  title: string;
  body: string;
  fromName?: string;
}

/**
 * Writes a message to a studio's owners and admins, or to specific people. Pass the transaction
 * the grant was made in so the message commits with it.
 */
export async function postInboxNotice(
  tx: TransactionClient,
  target: { orgId: string } | { userIds: readonly string[] },
  notice: InboxNotice,
): Promise<void> {
  let userIds: string[];
  let path: string | null = null;
  if ('orgId' in target) {
    const org = await tx.organization.findUnique({
      where: { id: target.orgId },
      select: {
        slug: true,
        memberships: {
          where: {
            role: { in: ['OWNER', 'ADMIN'] },
            user: { deletedAt: null, status: 'ACTIVE' },
          },
          select: { userId: true },
        },
      },
    });
    if (!org) return;
    userIds = org.memberships.map((membership) => membership.userId);
    path = `/app/${org.slug}/billing`;
  } else {
    const people = await tx.user.findMany({
      where: { id: { in: [...target.userIds] }, deletedAt: null },
      select: { id: true },
    });
    userIds = people.map((person) => person.id);
  }
  const title = notice.title.slice(0, 140);
  const body = notice.body.slice(0, 4000);
  const fromName = (notice.fromName ?? 'shipLua').slice(0, 80);
  for (const userId of userIds) {
    await tx.inboxMessage.create({
      data: {
        id: uuidv7(),
        userId,
        kind: notice.kind,
        title,
        body,
        fromName,
        path,
      },
    });
  }
}

/** "Found via Codex: Harbor Tycoon", with when, and links to the game and its Creator Hub page. */
function discoveredDraft(project: Project, org: { name: string; slug: string }): Draft[] {
  if (!project.discoveredVia || !project.discoveredAt) return [];
  const discovery = {
    via: project.discoveredVia.toLowerCase() as ProjectDiscoveryDto['via'],
    label: project.discoveredLabel,
    at: project.discoveredAt.toISOString(),
  };
  const universeId = project.robloxUniverseId?.toString() ?? null;
  const url = discoveryUrl(universeId);
  return [
    {
      key: `game:${project.id}`,
      kind: 'GAME',
      title: `${discoveryText(discovery)}: ${project.name}`,
      preview: `Added to ${org.name}`,
      body: [
        `${project.name} was added to ${org.name} after shipLua found it${
          discovery.via === 'connection' && discovery.label ? ` through ${discovery.label}` : ''
        }.`,
      ],
      bullets: [],
      actions: [],
      link: url ? { url, label: 'Open on Creator Hub' } : null,
      level: null,
      from: org.name,
      path: `/app/${org.slug}/experiences/${project.id}`,
      createdAt: discovery.at,
    },
  ];
}

const planLines = (steps: { agentName: string; step: string }[]) =>
  steps.length > 0 ? steps.map((step) => `${step.agentName}: ${step.step}`) : ['Nothing planned.'];

/** One morning summary: what changed, then today and tomorrow, one line per Agent. */
export function briefDraft(brief: InboxBrief, org: { name: string; slug: string }): Draft {
  const summary = brief.plan.summary ?? 'Brain planned the day.';
  return {
    key: `brief:${brief.projectId}:${brief.plan.day}`,
    kind: 'BRIEF',
    title: `${brief.projectName}: day summary`,
    preview: summary,
    body: [
      summary,
      'Found today',
      ...planLines(brief.plan.today),
      'What needs to change next',
      ...planLines(brief.plan.tomorrow),
      'Code changes, launches and anything with money stay drafts until a person approves them.',
    ],
    bullets: [],
    actions: [],
    link: null,
    level: null,
    from: org.name,
    path: `/app/${org.slug}/agents?board=${brief.projectId}`,
    ask: null,
    createdAt: brief.at.toISOString(),
  };
}
