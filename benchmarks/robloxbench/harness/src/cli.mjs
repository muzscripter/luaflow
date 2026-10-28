#!/usr/bin/env node
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createProvider } from './providers/registry.mjs';
import { buildPrompt, loadLeaderboard, loadManifest, loadTasks, suiteRoot } from './load.mjs';
import { gradeTask } from './graders/index.mjs';
import { mergeLeaderboard, summarizeRun } from './score.mjs';

const SYSTEM = `You are being evaluated on RobloxBench, a benchmark of Roblox development skills (Luau, Open Cloud APIs, security, analytics).
Follow the task instructions exactly. Prefer short answers. For code tasks, return Luau only with no markdown fences unless necessary.`;

function usage() {
  console.log(`RobloxBench harness

Usage:
  node harness/src/cli.mjs run [--provider mock|anthropic|openai|openai-compatible] [--model NAME]
       [--category CAT] [--task ID] [--limit N] [--out DIR] [--write-leaderboard]
  node harness/src/cli.mjs validate
  node harness/src/cli.mjs score --results PATH
  node harness/src/cli.mjs list

Environment:
  ROBLOXBENCH_PROVIDER, ROBLOXBENCH_MODEL
  ANTHROPIC_API_KEY / OPENAI_API_KEY / ROBLOXBENCH_API_KEY
  OPENAI_BASE_URL / ROBLOXBENCH_BASE_URL

Keys are never read from the repo. Default provider is mock.`);
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) out[key] = true;
      else {
        out[key] = next;
        i += 1;
      }
    } else out._.push(a);
  }
  return out;
}

async function cmdValidate() {
  const manifest = loadManifest();
  const tasks = loadTasks();
  if (tasks.length !== manifest.taskCount) {
    throw new Error(`manifest taskCount ${manifest.taskCount} != ${tasks.length} files`);
  }
  const ids = new Set();
  for (const t of tasks) {
    if (ids.has(t.id)) throw new Error(`duplicate id ${t.id}`);
    ids.add(t.id);
    if (!t.grader?.type) throw new Error(`${t.id} missing grader`);
  }
  const board = loadLeaderboard();
  if (board.schemaVersion !== 1 || board.suite !== 'robloxbench') {
    throw new Error('leaderboard.json schema mismatch');
  }
  console.log(JSON.stringify({ ok: true, taskCount: tasks.length, runs: board.runs.length }, null, 2));
}

async function cmdList() {
  const tasks = loadTasks();
  for (const t of tasks) {
    console.log(`${t.id}\t${t.category}\t${t.difficulty}\t${t.title}`);
  }
}

async function cmdRun(args) {
  const provider = createProvider({ provider: args.provider, model: args.model });
  let tasks = loadTasks({
    category: args.category,
    ids: args.task ? [args.task] : undefined,
  });
  if (args.limit) tasks = tasks.slice(0, Number(args.limit));

  const startedAt = new Date().toISOString();
  const grades = [];
  const details = [];

  for (const task of tasks) {
    const messages = [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: buildPrompt(task) },
    ];
    let completion = '';
    let error;
    try {
      const result = await provider.complete(messages, { temperature: 0 });
      completion = result.text ?? '';
    } catch (err) {
      error = err.message;
    }
    const grade = error
      ? { status: 'failed', detail: error }
      : await gradeTask(task, completion);
    grades.push({ taskId: task.id, category: task.category, status: grade.status });
    details.push({
      taskId: task.id,
      category: task.category,
      status: grade.status,
      detail: grade.detail,
      completionPreview: completion.slice(0, 400),
    });
    const mark = grade.status === 'passed' ? 'PASS' : grade.status === 'skipped' ? 'SKIP' : 'FAIL';
    console.error(`${mark} ${task.id}`);
  }

  const finishedAt = new Date().toISOString();
  const run = summarizeRun(grades, {
    runId: randomUUID(),
    model: provider.model,
    provider: provider.id,
    startedAt,
    finishedAt,
  });

  const outDir = args.out
    ? join(process.cwd(), String(args.out))
    : join(suiteRoot(), 'results', 'runs', run.runId);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'summary.json'), JSON.stringify(run, null, 2) + '\n');
  writeFileSync(join(outDir, 'details.json'), JSON.stringify(details, null, 2) + '\n');

  if (args['write-leaderboard']) {
    const board = mergeLeaderboard(loadLeaderboard(), run);
    const payload = JSON.stringify(board, null, 2) + '\n';
    writeFileSync(join(suiteRoot(), 'results/leaderboard.json'), payload);
    // Site leaderboard mirror (apps/web imports this JSON; keep in sync when publishing runs).
    const siteMirror = join(suiteRoot(), '../../apps/web/lib/robloxbench/leaderboard.json');
    try {
      writeFileSync(siteMirror, payload);
    } catch {
      // Optional when the monorepo web app is not present.
    }
  }

  console.log(JSON.stringify(run, null, 2));
}

async function cmdScore(args) {
  if (!args.results) throw new Error('--results PATH required');
  const { readFileSync } = await import('node:fs');
  const summary = JSON.parse(readFileSync(String(args.results), 'utf8'));
  console.log(JSON.stringify(summary, null, 2));
}

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0] ?? 'help';

try {
  if (cmd === 'validate') await cmdValidate();
  else if (cmd === 'list') await cmdList();
  else if (cmd === 'run') await cmdRun(args);
  else if (cmd === 'score') await cmdScore(args);
  else usage();
} catch (err) {
  console.error(err.message || err);
  process.exitCode = 1;
}
