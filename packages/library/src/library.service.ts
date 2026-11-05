import {
  AppError,
  type AgentDto,
  type AiModelsDto,
  type LibraryDto,
  type LibraryItemDto,
  type MemberPreferencesDto,
  type ScheduledAgentDto,
  type ScheduledAgentsDto,
  type SearchResultDto,
  type UpdateMemberPreferencesRequest,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { assertGame, gameWhere, optionalGameWhere, type MembershipContext } from '@luaflow/orgs';
import { roleCan, type Action } from '@luaflow/policy';
import { nextRunAt } from './schedule.js';
import { searchStudio } from './search.js';

/** The parts of OrgsService this service needs. */
export interface LibraryAuthorizer {
  assertAllowed(ctx: MembershipContext, action: Action): Promise<void>;
}

/** The parts of AgentsService this service needs. */
export interface LibraryAgents {
  list(ctx: MembershipContext): Promise<AgentDto[]>;
  models(ctx: MembershipContext): Promise<AiModelsDto>;
}

export interface LibraryOptions {
  /** Whether this server can send email at all; preferences are saved either way. */
  emailDelivery: 'on' | 'off';
  /** How often the worker looks for due scheduled agents. */
  scheduleCheckMinutes: number;
  clock?: () => Date;
}

const PINNED_LIMIT = 50;
const RECENT_LIMIT = 20;
const PROJECT_NOT_FOUND = 'That experience was not found.';

/**
 * A member's own view of the studio: what they pinned, what they touched lately, search, the
 * agents that run on a schedule and their settings for this studio. Nothing here changes shared
 * data except the member's own marks.
 */
export class LibraryService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: LibraryAuthorizer,
    private readonly agents: LibraryAgents,
    private readonly options: LibraryOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async library(ctx: MembershipContext): Promise<LibraryDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const role = ctx.membership.role;
    return withTenant(this.db, orgId, async (tx) => {
      const [pinnedChats, recentChats] = roleCan(role, 'agent.read')
        ? await Promise.all([
            tx.conversation.findMany({
              where: { orgId, userId, pinned: true, agentId: null, ...optionalGameWhere(ctx) },
              orderBy: { lastMessageAt: 'desc' },
              take: PINNED_LIMIT,
            }),
            tx.conversation.findMany({
              // Chats with a named Agent live on the Agents page.
              where: { orgId, userId, pinned: false, agentId: null, ...optionalGameWhere(ctx) },
              orderBy: { lastMessageAt: 'desc' },
              take: RECENT_LIMIT,
            }),
          ])
        : [[], []];
      const states = roleCan(role, 'project.read')
        ? await tx.memberProjectState.findMany({
            where: {
              orgId,
              userId,
              OR: [{ pinned: true }, { lastOpenedAt: { not: null } }],
              project: { deletedAt: null, status: 'ACTIVE' },
              ...gameWhere(ctx),
            },
            include: { project: { select: { id: true, name: true } } },
            orderBy: { lastOpenedAt: { sort: 'desc', nulls: 'last' } },
            take: PINNED_LIMIT + RECENT_LIMIT,
          })
        : [];

      const chats = [...pinnedChats, ...recentChats];
      const projectNames = await this.projectNames(
        tx,
        orgId,
        chats.map((chat) => chat.projectId).filter((id): id is string => id !== null),
      );
      const busy = new Set(
        (
          await tx.agentRun.findMany({
            where: {
              orgId,
              conversationId: { in: chats.map((chat) => chat.id) },
              status: { in: ['QUEUED', 'RUNNING'] },
            },
            select: { conversationId: true },
          })
        ).map((run) => run.conversationId),
      );
      const firstWords = await this.firstWords(
        tx,
        orgId,
        chats.filter((chat) => !chat.title).map((chat) => chat.id),
      );
      const chatItem = (chat: (typeof chats)[number]): LibraryItemDto => ({
        kind: 'conversation',
        id: chat.id,
        title: chat.title ?? firstWords.get(chat.id) ?? 'Untitled conversation',
        project: chat.projectId
          ? { id: chat.projectId, name: projectNames.get(chat.projectId) ?? 'Experience' }
          : null,
        pinned: chat.pinned,
        at: chat.lastMessageAt.toISOString(),
        answering: busy.has(chat.id),
      });
      const projectItem = (state: (typeof states)[number]): LibraryItemDto => ({
        kind: 'experience',
        id: state.project.id,
        title: state.project.name,
        project: null,
        pinned: state.pinned,
        at: state.lastOpenedAt?.toISOString() ?? null,
        answering: false,
      });

      const byNewest = (a: LibraryItemDto, b: LibraryItemDto) =>
        (b.at ?? '').localeCompare(a.at ?? '');
      return {
        pinned: [
          ...states.filter((state) => state.pinned).map(projectItem),
          ...pinnedChats.map(chatItem),
        ].sort(byNewest),
        recent: [
          ...states.filter((state) => !state.pinned && state.lastOpenedAt).map(projectItem),
          ...recentChats.map(chatItem),
        ]
          .sort(byNewest)
          .slice(0, RECENT_LIMIT),
      };
    });
  }

  /** Remembers that the member opened an experience, for their recents. */
  async openProject(ctx: MembershipContext, projectId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    await this.markProject(ctx, projectId, { lastOpenedAt: this.clock() });
  }

  async setProjectPinned(
    ctx: MembershipContext,
    projectId: string,
    pinned: boolean,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    await this.markProject(ctx, projectId, { pinned });
  }

  async search(ctx: MembershipContext, q: string): Promise<SearchResultDto[]> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    return withTenant(this.db, ctx.org.id, (tx) => searchStudio(tx, ctx, q));
  }

  async scheduled(ctx: MembershipContext): Promise<ScheduledAgentsDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const now = this.clock();
    const items: ScheduledAgentDto[] = [];
    for (const agent of await this.agents.list(ctx)) {
      if (agent.schedule === 'NONE') continue;
      items.push({
        id: agent.id,
        name: agent.name,
        project: agent.project,
        schedule: agent.schedule,
        enabled: agent.enabled,
        lastRun: agent.lastRun,
        nextRunAt: agent.enabled
          ? nextRunAt(agent.schedule, agent.lastRun ? new Date(agent.lastRun.createdAt) : null, now)
          : null,
        pendingProposals: agent.pendingProposals,
      });
    }
    // Paused agents last; otherwise whatever runs soonest first.
    items.sort((a, b) =>
      a.nextRunAt === b.nextRunAt
        ? a.name.localeCompare(b.name)
        : a.nextRunAt === null
          ? 1
          : b.nextRunAt === null
            ? -1
            : a.nextRunAt.localeCompare(b.nextRunAt),
    );
    return { items, checkEveryMinutes: this.options.scheduleCheckMinutes };
  }

  async preferences(ctx: MembershipContext): Promise<MemberPreferencesDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.memberPreference.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
        include: { agentProject: { select: { id: true, name: true, deletedAt: true } } },
      }),
    );
    const project = row?.agentProject && !row.agentProject.deletedAt ? row.agentProject : null;
    return {
      defaultModel: row?.defaultModel ?? null,
      agent: {
        name: row?.agentName ?? null,
        instructions: row?.agentInstructions ?? null,
        tone: row?.agentTone ?? 'PROFESSIONAL',
        project: project ? { id: project.id, name: project.name } : null,
      },
      notifications: {
        approvals: row?.notifyApprovals ?? true,
        agentResults: row?.notifyAgentResults ?? true,
        gameAlerts: row?.notifyGameAlerts ?? true,
        weeklyDigest: row?.notifyWeeklyDigest ?? false,
        productNews: row?.notifyProductNews ?? false,
      },
      emailDelivery: this.options.emailDelivery,
    };
  }

  async updatePreferences(
    ctx: MembershipContext,
    input: UpdateMemberPreferencesRequest,
  ): Promise<MemberPreferencesDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    if (input.defaultModel) {
      const { models } = await this.agents.models(ctx);
      if (!models.some((model) => model.id === input.defaultModel)) {
        throw new AppError('validation_failed', 'That model is not available on this server.', [
          { path: 'defaultModel', message: 'Pick a model from the list' },
        ]);
      }
    }
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const n = input.notifications ?? {};
    const agent = input.agent ?? {};
    const data = {
      ...(agent.name !== undefined ? { agentName: agent.name } : {}),
      ...(agent.instructions !== undefined ? { agentInstructions: agent.instructions } : {}),
      ...(agent.tone !== undefined ? { agentTone: agent.tone } : {}),
      ...(agent.projectId !== undefined ? { agentProjectId: agent.projectId } : {}),
      ...(input.defaultModel !== undefined ? { defaultModel: input.defaultModel } : {}),
      ...(n.approvals !== undefined ? { notifyApprovals: n.approvals } : {}),
      ...(n.agentResults !== undefined ? { notifyAgentResults: n.agentResults } : {}),
      ...(n.gameAlerts !== undefined ? { notifyGameAlerts: n.gameAlerts } : {}),
      ...(n.weeklyDigest !== undefined ? { notifyWeeklyDigest: n.weeklyDigest } : {}),
      ...(n.productNews !== undefined ? { notifyProductNews: n.productNews } : {}),
    };
    await withTenant(this.db, orgId, async (tx) => {
      if (agent.projectId) {
        assertGame(ctx, agent.projectId);
        const project = await tx.project.findFirst({
          where: { orgId, id: agent.projectId, deletedAt: null },
          select: { id: true },
        });
        if (!project) throw new AppError('not_found', PROJECT_NOT_FOUND);
      }
      await tx.memberPreference.upsert({
        where: { orgId_userId: { orgId, userId } },
        create: { orgId, userId, ...data },
        update: data,
      });
    });
    return this.preferences(ctx);
  }

  private async markProject(
    ctx: MembershipContext,
    projectId: string,
    data: { pinned?: boolean; lastOpenedAt?: Date },
  ): Promise<void> {
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
        select: { id: true },
      });
      if (!project) {
        throw new AppError('not_found', PROJECT_NOT_FOUND);
      }
      await tx.memberProjectState.upsert({
        where: { orgId_userId_projectId: { orgId, userId, projectId } },
        create: { orgId, userId, projectId, ...data },
        update: data,
      });
    });
  }

  /** What an unnamed conversation is called: the first words the member wrote. */
  private async firstWords(
    tx: TransactionClient,
    orgId: string,
    conversationIds: string[],
  ): Promise<Map<string, string>> {
    if (conversationIds.length === 0) return new Map();
    const rows = await tx.conversationMessage.findMany({
      where: { orgId, conversationId: { in: conversationIds }, role: 'USER' },
      orderBy: { createdAt: 'asc' },
      distinct: ['conversationId'],
      select: { conversationId: true, text: true },
    });
    return new Map(
      rows.map((row) => [row.conversationId, row.text.trim().split(/\s+/).slice(0, 8).join(' ')]),
    );
  }

  private async projectNames(
    tx: TransactionClient,
    orgId: string,
    ids: string[],
  ): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await tx.project.findMany({
      where: { orgId, id: { in: [...new Set(ids)] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }
}
