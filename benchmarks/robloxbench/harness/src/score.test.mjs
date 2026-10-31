import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeLeaderboard, summarizeRun } from './score.mjs';
import { gradeTask } from './graders/index.mjs';

test('summarizeRun excludes skipped from score denominator', () => {
  const run = summarizeRun(
    [
      { taskId: 'a', category: 'api_qa', status: 'passed' },
      { taskId: 'b', category: 'api_qa', status: 'failed' },
      { taskId: 'c', category: 'luau_scripting', status: 'skipped' },
    ],
    {
      runId: 'r1',
      model: 'm',
      provider: 'mock',
      startedAt: '2026-01-01T00:00:00.000Z',
      finishedAt: '2026-01-01T00:01:00.000Z',
    },
  );
  assert.equal(run.score, 0.5);
  assert.equal(run.skipped, 1);
  assert.equal(run.byCategory.luau_scripting.score, null);
});

test('mergeLeaderboard appends without inventing runs', () => {
  const board = mergeLeaderboard(
    { schemaVersion: 1, suite: 'robloxbench', suiteVersion: '0.1.0', updatedAt: null, runs: [] },
    {
      runId: 'r1',
      model: 'm',
      provider: 'mock',
      startedAt: 't0',
      finishedAt: 't1',
      taskCount: 1,
      passed: 1,
      failed: 0,
      skipped: 0,
      score: 1,
      byCategory: {},
    },
  );
  assert.equal(board.runs.length, 1);
  assert.equal(board.updatedAt, 't1');
});

test('exact_answer grader normalizes case', async () => {
  const result = await gradeTask(
    { grader: { type: 'exact_answer', answer: 'yes', normalize: 'trim_lower' } },
    'YES\n',
  );
  assert.equal(result.status, 'passed');
});

test('json_match rejects wrong shape', async () => {
  const result = await gradeTask(
    { grader: { type: 'json_match', expected: { a: 1 }, allowExtraKeys: false } },
    '{"a":2}',
  );
  assert.equal(result.status, 'failed');
});
