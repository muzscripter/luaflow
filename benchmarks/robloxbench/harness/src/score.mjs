/**
 * Aggregate per-task grades into a leaderboard run row.
 * Skipped tasks are excluded from the score denominator (LiveCodeBench-style
 * availability filtering when a runtime is missing).
 *
 * @param {Array<{ taskId: string, category: string, status: string }>} grades
 * @param {{ runId: string, model: string, provider: string, startedAt: string, finishedAt: string, notes?: string }} meta
 */
export function summarizeRun(grades, meta) {
  const byCategory = {};
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  for (const g of grades) {
    const bucket = (byCategory[g.category] ??= { passed: 0, failed: 0, skipped: 0, score: null });
    if (g.status === 'passed') {
      passed += 1;
      bucket.passed += 1;
    } else if (g.status === 'skipped') {
      skipped += 1;
      bucket.skipped += 1;
    } else {
      failed += 1;
      bucket.failed += 1;
    }
  }

  for (const bucket of Object.values(byCategory)) {
    const denom = bucket.passed + bucket.failed;
    bucket.score = denom === 0 ? null : bucket.passed / denom;
  }

  const denom = passed + failed;
  return {
    runId: meta.runId,
    model: meta.model,
    provider: meta.provider,
    startedAt: meta.startedAt,
    finishedAt: meta.finishedAt,
    taskCount: grades.length,
    passed,
    failed,
    skipped,
    score: denom === 0 ? 0 : passed / denom,
    byCategory,
    ...(meta.notes ? { notes: meta.notes } : {}),
  };
}

/**
 * Merge a run into leaderboard.json structure (does not invent scores).
 */
export function mergeLeaderboard(board, run) {
  const runs = [...(board.runs ?? []), run];
  return {
    schemaVersion: 1,
    suite: 'robloxbench',
    suiteVersion: board.suiteVersion ?? '0.1.0',
    updatedAt: run.finishedAt,
    runs,
  };
}
