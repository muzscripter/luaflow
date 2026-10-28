import {
  AppError,
  type AdminKnownIssueDto,
  type AdminReportDto,
  type AdminReportUpdateParsed,
  type AdminReportsQuery,
  type AdminTrustOverview,
  type AnnouncementDto,
  type AnnouncementWriteParsed,
  type CreateReportRequest,
  type KnownIssueDto,
  type KnownIssueForUserDto,
  type KnownIssuesForUserResponse,
  type KnownIssueWriteParsed,
  type MyReportDto,
  type PublicStatusResponse,
} from '@luaflow/contracts';
import {
  Prisma,
  type Announcement,
  type DatabaseClient,
  type KnownIssue,
  type User,
} from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { summarizeBrowser } from './browser.js';

export interface TrustOptions {
  /** Lower-cased emails of the ShipLua team (PLATFORM_ADMIN_EMAILS). */
  admins: readonly string[];
  clock?: () => Date;
  /** Reports one person may send per rolling day. */
  dailyReportLimit?: number;
}

/** A signed-in person the service acts for. */
export type TrustUser = Pick<User, 'id' | 'email' | 'emailVerifiedAt' | 'status'>;

const RESOLVED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const OPEN_REPORT_STATUSES = ['NEW', 'TRIAGED', 'PLANNED'] as const;
const NOT_FOUND = 'Not found.';

type IssueWithCounts = KnownIssue & { _count: { affected: number; reports?: number } };

const issueSelectCounts = { _count: { select: { affected: true } } } as const;

/**
 * Bug reports and feedback from signed-in people, the public known-issues list, and team
 * announcements. Reporters only ever see their own reports; everything the team writes goes
 * through `assertAdmin` first.
 */
export class TrustService {
  private readonly clock: () => Date;
  private readonly dailyReportLimit: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly options: TrustOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.dailyReportLimit = options.dailyReportLimit ?? 20;
  }

  // ───────────── Team access ─────────────

  /** True when this person may use the team's tools. */
  isAdmin(user: TrustUser): boolean {
    return (
      user.status === 'ACTIVE' &&
      user.emailVerifiedAt !== null &&
      this.options.admins.includes(user.email.toLowerCase())
    );
  }

  /** Non-admins get 404 so the team tools are not discoverable. */
  assertAdmin(user: TrustUser): void {
    if (!this.isAdmin(user)) {
      throw new AppError('not_found', NOT_FOUND);
    }
  }

  /**
   * Same as assertAdmin, plus the current session must have passed two-step (S-02).
   * Missing MFA is 403 (same wording as /admin), not 404 — the allow-list already matched.
   */
  async assertAdminSession(user: TrustUser, sessionId: string): Promise<void> {
    this.assertAdmin(user);
    const session = await this.db.session.findUnique({ where: { id: sessionId } });
    if (!session?.mfaVerifiedAt) {
      throw new AppError('forbidden', 'Sign in with two-step verification to use admin tools.');
    }
  }

  // ───────────── Reports ─────────────

  async createReport(
    user: TrustUser,
    input: CreateReportRequest,
    userAgent: string | null,
  ): Promise<MyReportDto> {
    const since = new Date(this.clock().getTime() - 24 * 60 * 60 * 1000);
    const recent = await this.db.productReport.count({
      where: { userId: user.id, createdAt: { gte: since } },
    });
    if (recent >= this.dailyReportLimit) {
      throw new AppError(
        'rate_limited',
        'You have sent a lot of reports today. Try again tomorrow, or use the contact page.',
      );
    }
    // The studio is context only, and only kept when the person really is a member.
    let studioId: string | null = null;
    if (input.orgId) {
      const membership = await this.db.membership.findFirst({
        where: { orgId: input.orgId, userId: user.id },
        select: { orgId: true },
      });
      studioId = membership?.orgId ?? null;
    }
    const row = await this.db.productReport.create({
      data: {
        id: uuidv7(),
        userId: user.id,
        studioId,
        kind: input.kind,
        title: input.title,
        details: input.details,
        page: input.page ?? null,
        browser: summarizeBrowser(userAgent),
        allowContact: input.allowContact,
      },
      include: { knownIssue: true },
    });
    return toMyReport(row);
  }

  async myReports(userId: string): Promise<MyReportDto[]> {
    const rows = await this.db.productReport.findMany({
      where: { userId },
      include: { knownIssue: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map(toMyReport);
  }

  // ───────────── Known issues ─────────────

  async publicStatus(): Promise<PublicStatusResponse> {
    const [issues, announcements] = await Promise.all([
      this.visibleIssues(),
      this.activeAnnouncements('public'),
    ]);
    return {
      open: issues.filter((issue) => issue.status !== 'RESOLVED').map(toIssue),
      recentlyResolved: issues.filter((issue) => issue.status === 'RESOLVED').map(toIssue),
      announcements,
      updatedAt: this.clock().toISOString(),
    };
  }

  async knownIssuesForUser(userId: string): Promise<KnownIssuesForUserResponse> {
    const issues = await this.visibleIssues();
    const mine = new Set(
      (
        await this.db.knownIssueAffected.findMany({
          where: { userId, issueId: { in: issues.map((issue) => issue.id) } },
          select: { issueId: true },
        })
      ).map((row) => row.issueId),
    );
    const withMine = (issue: IssueWithCounts): KnownIssueForUserDto => ({
      ...toIssue(issue),
      affectedByMe: mine.has(issue.id),
    });
    return {
      open: issues.filter((issue) => issue.status !== 'RESOLVED').map(withMine),
      recentlyResolved: issues.filter((issue) => issue.status === 'RESOLVED').map(withMine),
    };
  }

  /** "I'm affected too". Only on published issues that are still open. */
  async setAffected(userId: string, issueId: string, affected: boolean): Promise<KnownIssueDto> {
    const issue = await this.db.knownIssue.findFirst({
      where: { id: issueId, published: true },
    });
    if (!issue) {
      throw new AppError('not_found', NOT_FOUND);
    }
    if (issue.status === 'RESOLVED' && affected) {
      throw new AppError(
        'conflict',
        'This issue is marked fixed. If you still see it, send a bug report.',
      );
    }
    if (affected) {
      await this.db.knownIssueAffected.upsert({
        where: { issueId_userId: { issueId, userId } },
        create: { issueId, userId },
        update: {},
      });
    } else {
      await this.db.knownIssueAffected.deleteMany({ where: { issueId, userId } });
    }
    const fresh = await this.db.knownIssue.findUniqueOrThrow({
      where: { id: issueId },
      include: issueSelectCounts,
    });
    return toIssue(fresh);
  }

  private visibleIssues(): Promise<IssueWithCounts[]> {
    const resolvedSince = new Date(this.clock().getTime() - RESOLVED_WINDOW_MS);
    return this.db.knownIssue.findMany({
      where: {
        published: true,
        OR: [{ status: { not: 'RESOLVED' } }, { resolvedAt: { gte: resolvedSince } }],
      },
      include: issueSelectCounts,
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
  }

  // ───────────── Announcements ─────────────

  /** Announcements live right now. Public pages get PUBLIC only; the dashboard gets both. */
  async activeAnnouncements(audience: 'public' | 'signed-in'): Promise<AnnouncementDto[]> {
    const now = this.clock();
    const rows = await this.db.announcement.findMany({
      where: {
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
        ...(audience === 'public' ? { audience: 'PUBLIC' as const } : {}),
      },
      orderBy: { startsAt: 'desc' },
      take: 5,
    });
    return rows.map(toAnnouncement);
  }

  // ───────────── Team triage ─────────────

  async adminOverview(
    user: TrustUser,
    sessionId: string,
    query: AdminReportsQuery,
  ): Promise<AdminTrustOverview> {
    await this.assertAdminSession(user, sessionId);
    const statusFilter: Prisma.ProductReportWhereInput = query.status
      ? { status: query.status }
      : query.view === 'open'
        ? { status: { in: [...OPEN_REPORT_STATUSES] } }
        : query.view === 'closed'
          ? { status: { notIn: [...OPEN_REPORT_STATUSES] } }
          : {};
    const [reports, newCount, openCount, total, issues, announcements] = await Promise.all([
      this.db.productReport.findMany({
        where: { ...statusFilter, ...(query.kind ? { kind: query.kind } : {}) },
        include: {
          user: { select: { id: true, displayName: true, email: true } },
          studio: { select: { id: true, name: true, slug: true } },
          knownIssue: true,
        },
        orderBy: { createdAt: 'desc' },
        take: query.limit,
      }),
      this.db.productReport.count({ where: { status: 'NEW' } }),
      this.db.productReport.count({ where: { status: { in: [...OPEN_REPORT_STATUSES] } } }),
      this.db.productReport.count(),
      this.db.knownIssue.findMany({
        include: { _count: { select: { affected: true, reports: true } } },
        orderBy: [{ resolvedAt: { sort: 'desc', nulls: 'first' } }, { updatedAt: 'desc' }],
        take: 100,
      }),
      this.db.announcement.findMany({ orderBy: { startsAt: 'desc' }, take: 50 }),
    ]);
    const now = this.clock();
    return {
      reports: reports.map(toAdminReport),
      counts: { new: newCount, open: openCount, total },
      knownIssues: issues.map(toAdminIssue),
      announcements: announcements.map((row) => ({
        ...toAnnouncement(row),
        active: row.startsAt <= now && (row.endsAt === null || row.endsAt > now),
      })),
    };
  }

  async updateReport(
    user: TrustUser,
    sessionId: string,
    reportId: string,
    input: AdminReportUpdateParsed,
  ): Promise<AdminReportDto> {
    await this.assertAdminSession(user, sessionId);
    const existing = await this.db.productReport.findUnique({ where: { id: reportId } });
    if (!existing) {
      throw new AppError('not_found', NOT_FOUND);
    }
    if (input.knownIssueId) {
      const issue = await this.db.knownIssue.findUnique({ where: { id: input.knownIssueId } });
      if (!issue) {
        throw new AppError('validation_failed', 'That known issue does not exist.', [
          { path: 'knownIssueId', message: 'Pick an existing issue' },
        ]);
      }
    }
    const row = await this.db.$transaction(async (tx) => {
      const updated = await tx.productReport.update({
        where: { id: reportId },
        data: {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.reply !== undefined ? { reply: input.reply } : {}),
          ...(input.teamNote !== undefined ? { teamNote: input.teamNote } : {}),
          ...(input.knownIssueId !== undefined ? { knownIssueId: input.knownIssueId } : {}),
        },
        include: {
          user: { select: { id: true, displayName: true, email: true } },
          studio: { select: { id: true, name: true, slug: true } },
          knownIssue: true,
        },
      });
      // Linking a report counts its reporter as affected, so the public count stays honest.
      if (input.knownIssueId) {
        await tx.knownIssueAffected.upsert({
          where: { issueId_userId: { issueId: input.knownIssueId, userId: existing.userId } },
          create: { issueId: input.knownIssueId, userId: existing.userId },
          update: {},
        });
      }
      return updated;
    });
    return toAdminReport(row);
  }

  async createIssue(
    user: TrustUser,
    sessionId: string,
    input: KnownIssueWriteParsed,
  ): Promise<AdminKnownIssueDto> {
    await this.assertAdminSession(user, sessionId);
    const now = this.clock();
    const row = await this.db.knownIssue.create({
      data: {
        id: uuidv7(),
        title: input.title,
        summary: input.summary,
        workaround: input.workaround ?? null,
        status: input.status,
        area: input.area,
        published: input.published,
        resolvedAt: input.status === 'RESOLVED' ? now : null,
      },
      include: { _count: { select: { affected: true, reports: true } } },
    });
    return toAdminIssue(row);
  }

  async updateIssue(
    user: TrustUser,
    sessionId: string,
    issueId: string,
    input: KnownIssueWriteParsed,
  ): Promise<AdminKnownIssueDto> {
    await this.assertAdminSession(user, sessionId);
    const existing = await this.db.knownIssue.findUnique({ where: { id: issueId } });
    if (!existing) {
      throw new AppError('not_found', NOT_FOUND);
    }
    const resolvedAt = input.status === 'RESOLVED' ? (existing.resolvedAt ?? this.clock()) : null;
    const row = await this.db.knownIssue.update({
      where: { id: issueId },
      data: {
        title: input.title,
        summary: input.summary,
        workaround: input.workaround ?? null,
        status: input.status,
        area: input.area,
        published: input.published,
        resolvedAt,
      },
      include: { _count: { select: { affected: true, reports: true } } },
    });
    return toAdminIssue(row);
  }

  async createAnnouncement(
    user: TrustUser & { id: string },
    sessionId: string,
    input: AnnouncementWriteParsed,
  ): Promise<AnnouncementDto> {
    await this.assertAdminSession(user, sessionId);
    const startsAt = input.startsAt ? new Date(input.startsAt) : this.clock();
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    assertWindow(startsAt, endsAt);
    const row = await this.db.announcement.create({
      data: {
        id: uuidv7(),
        title: input.title,
        body: input.body,
        level: input.level,
        audience: input.audience,
        linkUrl: input.linkUrl ?? null,
        linkLabel: input.linkLabel ?? null,
        startsAt,
        endsAt,
        createdById: user.id,
      },
    });
    return toAnnouncement(row);
  }

  async updateAnnouncement(
    user: TrustUser,
    sessionId: string,
    id: string,
    input: AnnouncementWriteParsed,
  ): Promise<AnnouncementDto> {
    await this.assertAdminSession(user, sessionId);
    const existing = await this.db.announcement.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('not_found', NOT_FOUND);
    }
    const startsAt = input.startsAt ? new Date(input.startsAt) : existing.startsAt;
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    assertWindow(startsAt, endsAt);
    const row = await this.db.announcement.update({
      where: { id },
      data: {
        title: input.title,
        body: input.body,
        level: input.level,
        audience: input.audience,
        linkUrl: input.linkUrl ?? null,
        linkLabel: input.linkLabel ?? null,
        startsAt,
        endsAt,
      },
    });
    return toAnnouncement(row);
  }

  /** Takes an announcement down now. It stays in the team's list as ended. */
  async endAnnouncement(user: TrustUser, sessionId: string, id: string): Promise<AnnouncementDto> {
    await this.assertAdminSession(user, sessionId);
    const existing = await this.db.announcement.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('not_found', NOT_FOUND);
    }
    const now = this.clock();
    if (existing.endsAt && existing.endsAt <= now) {
      return toAnnouncement(existing);
    }
    // An announcement scheduled for later is ended by pulling its start back to now.
    const startsAt = existing.startsAt > now ? new Date(now.getTime() - 1) : existing.startsAt;
    const row = await this.db.announcement.update({
      where: { id },
      data: { startsAt, endsAt: now },
    });
    return toAnnouncement(row);
  }
}

function assertWindow(startsAt: Date, endsAt: Date | null): void {
  if (endsAt && endsAt <= startsAt) {
    throw new AppError('validation_failed', 'End time must be after the start time.', [
      { path: 'endsAt', message: 'End time must be after the start time' },
    ]);
  }
}

// ───────────── Mapping ─────────────

function toIssue(row: IssueWithCounts): KnownIssueDto {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    workaround: row.workaround,
    status: row.status,
    area: row.area,
    affectedCount: row._count.affected,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

function toAdminIssue(
  row: KnownIssue & { _count: { affected: number; reports: number } },
): AdminKnownIssueDto {
  return { ...toIssue(row), published: row.published, reportCount: row._count.reports };
}

function issueRef(issue: KnownIssue | null) {
  return issue ? { id: issue.id, title: issue.title, status: issue.status } : null;
}

function toMyReport(
  row: Prisma.ProductReportGetPayload<{ include: { knownIssue: true } }>,
): MyReportDto {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    status: row.status,
    reply: row.reply,
    // A hidden issue is the team's business; the reporter just sees the report status.
    knownIssue: row.knownIssue?.published ? issueRef(row.knownIssue) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdminReport(
  row: Prisma.ProductReportGetPayload<{
    include: {
      user: { select: { id: true; displayName: true; email: true } };
      studio: { select: { id: true; name: true; slug: true } };
      knownIssue: true;
    };
  }>,
): AdminReportDto {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    details: row.details,
    page: row.page,
    status: row.status,
    reply: row.reply,
    teamNote: row.teamNote,
    browser: row.browser,
    reporter: {
      userId: row.user.id,
      displayName: row.user.displayName,
      email: row.allowContact ? row.user.email : null,
    },
    studio: row.studio,
    knownIssue: issueRef(row.knownIssue),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAnnouncement(row: Announcement): AnnouncementDto {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    level: row.level,
    audience: row.audience,
    linkUrl: row.linkUrl,
    linkLabel: row.linkLabel,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt?.toISOString() ?? null,
  };
}
