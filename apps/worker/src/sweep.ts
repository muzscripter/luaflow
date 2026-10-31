import { withTenant, type DatabaseClient } from '@luaflow/db';
import type { JobDefinitions, JobRunsService } from '@luaflow/jobs';

/** Erases scripts of AI reviews and fix suggestions that never ran (their eraseExpired). */
export interface ReviewSweeper {
  eraseExpired(orgId: string, now: Date): Promise<number>;
}

const DAY_MS = 86_400_000;

export interface SweepResult {
  sessions: number;
  userTokens: number;
  mfaChallenges: number;
  resentJobs: number;
  reviewSourcesErased: number;
}

/**
 * Periodic housekeeping: removes dead credentials-adjacent rows (expired sessions, used or
 * expired one-time tokens), erases scripts held for AI reviews that never ran, and re-sends
 * jobs whose first delivery was lost.
 */
export async function sweep<D extends JobDefinitions>(
  db: DatabaseClient,
  jobRuns: JobRunsService<D>,
  reviews: ReviewSweeper | null = null,
  now: Date = new Date(),
): Promise<SweepResult> {
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const sessions = await db.session.deleteMany({
    where: { OR: [{ expiresAt: { lt: weekAgo } }, { revokedAt: { lt: weekAgo } }] },
  });
  const userTokens = await db.userToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: weekAgo } }, { consumedAt: { lt: weekAgo } }] },
  });
  const mfaChallenges = await db.mfaChallenge.deleteMany({
    where: { expiresAt: { lt: new Date(now.getTime() - DAY_MS) } },
  });
  await db.passkeyChallenge.deleteMany({
    where: { expiresAt: { lt: new Date(now.getTime() - DAY_MS) } },
  });

  // job_runs is tenant-scoped (RLS), so stale runs are found one workspace at a time.
  const staleBefore = new Date(now.getTime() - 10 * 60_000);
  let resentJobs = 0;
  let reviewSourcesErased = 0;
  let cursor: string | undefined;
  for (;;) {
    const orgs = await db.organization.findMany({
      where: { deletedAt: null },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 500,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    for (const org of orgs) {
      resentJobs += await jobRuns.resendStale(org.id, staleBefore);
      // shiplua chat continuation tokens live 30 minutes; keep a day, then drop them.
      await withTenant(db, org.id, (tx) =>
        tx.cliChatContinuation.deleteMany({
          where: { expiresAt: { lt: new Date(now.getTime() - DAY_MS) } },
        }),
      );
      if (reviews) {
        reviewSourcesErased += await reviews.eraseExpired(org.id, now);
      }
    }
    if (orgs.length < 500) {
      break;
    }
    cursor = orgs.at(-1)?.id;
  }
  return {
    sessions: sessions.count,
    userTokens: userTokens.count,
    mfaChallenges: mfaChallenges.count,
    resentJobs,
    reviewSourcesErased,
  };
}
