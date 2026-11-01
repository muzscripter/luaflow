import { withTenant, type DatabaseClient } from '@luaflow/db';
import type { JobDefinitions, JobRunsService } from '@luaflow/jobs';

/** Erases scripts of AI reviews and fix suggestions that never ran (their eraseExpired). */
export interface ReviewSweeper {
  eraseExpired(orgId: string, now: Date): Promise<number>;
}

/** Fails agent runs that no worker will ever finish (AgentsService.failStuckRuns). */
export interface RunSweeper {
  failStuckRuns(orgId: string, now: Date): Promise<number>;
}

const DAY_MS = 86_400_000;

/**
 * A queued job nobody claimed after this long had its queue message lost (Redis restarted, the
 * send failed) and is sent again. Short, because a person is usually waiting on it.
 */
export const LOST_JOB_AFTER_MS = 2 * 60_000;
/** Jobs still queued this long after re-sends, or running this long, are given up on. */
const STUCK_QUEUED_MS = 20 * 60_000;
const STUCK_RUNNING_MS = 30 * 60_000;

export interface SweepResult {
  sessions: number;
  userTokens: number;
  mfaChallenges: number;
  resentJobs: number;
  stuckJobs: number;
  stuckRuns: number;
  reviewSourcesErased: number;
}

/** Visits every live workspace; job_runs is tenant-scoped (RLS), so work goes one at a time. */
async function forEachOrg(db: DatabaseClient, visit: (orgId: string) => Promise<void>) {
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
      await visit(org.id);
    }
    if (orgs.length < 500) {
      return;
    }
    cursor = orgs.at(-1)?.id;
  }
}

/** Re-sends jobs whose queue message was lost. Cheap enough to run every couple of minutes. */
export async function resendLostJobs<D extends JobDefinitions>(
  db: DatabaseClient,
  jobRuns: JobRunsService<D>,
  now: Date = new Date(),
): Promise<number> {
  const staleBefore = new Date(now.getTime() - LOST_JOB_AFTER_MS);
  let resent = 0;
  await forEachOrg(db, async (orgId) => {
    resent += await jobRuns.resendStale(orgId, staleBefore);
  });
  return resent;
}

/**
 * Periodic housekeeping: removes dead credentials-adjacent rows (expired sessions, used or
 * expired one-time tokens), erases scripts held for AI reviews that never ran, re-sends jobs
 * whose delivery was lost, and fails the ones nothing will finish so nobody waits on them.
 */
export async function sweep<D extends JobDefinitions>(
  db: DatabaseClient,
  jobRuns: JobRunsService<D>,
  reviews: ReviewSweeper | null = null,
  now: Date = new Date(),
  runs: RunSweeper | null = null,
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
  await db.trustedDevice.deleteMany({
    where: { OR: [{ expiresAt: { lt: weekAgo } }, { revokedAt: { lt: weekAgo } }] },
  });
  // Failed-login windows are minutes long; a day-old counter is dead.
  await db.loginAttemptCounter.deleteMany({
    where: { windowStart: { lt: new Date(now.getTime() - DAY_MS) } },
  });

  const staleBefore = new Date(now.getTime() - LOST_JOB_AFTER_MS);
  let resentJobs = 0;
  let stuckJobs = 0;
  let stuckRuns = 0;
  let reviewSourcesErased = 0;
  await forEachOrg(db, async (orgId) => {
    // Agent runs are closed first, then their transport rows, so a run given up on is neither
    // left answering nor sent once more. Other job types keep their own records open until their
    // service closes them, so their rows are only re-sent, never failed here.
    if (runs) {
      stuckRuns += await runs.failStuckRuns(orgId, now);
      stuckJobs += await jobRuns.failStuck(orgId, now, {
        queuedFor: STUCK_QUEUED_MS,
        runningFor: STUCK_RUNNING_MS,
        types: ['agent.run'],
      });
    }
    resentJobs += await jobRuns.resendStale(orgId, staleBefore);
    // shiplua chat continuation tokens live 30 minutes; keep a day, then drop them.
    await withTenant(db, orgId, (tx) =>
      tx.cliChatContinuation.deleteMany({
        where: { expiresAt: { lt: new Date(now.getTime() - DAY_MS) } },
      }),
    );
    if (reviews) {
      reviewSourcesErased += await reviews.eraseExpired(orgId, now);
    }
  });
  return {
    sessions: sessions.count,
    userTokens: userTokens.count,
    mfaChallenges: mfaChallenges.count,
    resentJobs,
    stuckJobs,
    stuckRuns,
    reviewSourcesErased,
  };
}
