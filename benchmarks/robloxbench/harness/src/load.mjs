import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

export function suiteRoot() {
  return ROOT;
}

export function loadManifest() {
  return JSON.parse(readFileSync(join(ROOT, 'tasks/manifest.json'), 'utf8'));
}

export function loadTasks({ category, ids } = {}) {
  const dir = join(ROOT, 'tasks');
  const files = readdirSync(dir).filter((f) => f.startsWith('rb-') && f.endsWith('.json'));
  let tasks = files.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  tasks.sort((a, b) => a.id.localeCompare(b.id));
  if (category) tasks = tasks.filter((t) => t.category === category);
  if (ids?.length) {
    const set = new Set(ids);
    tasks = tasks.filter((t) => set.has(t.id));
  }
  return tasks;
}

export function loadLeaderboard() {
  return JSON.parse(readFileSync(join(ROOT, 'results/leaderboard.json'), 'utf8'));
}

export function buildPrompt(task) {
  const parts = [
    `RobloxBench task ${task.id} (${task.category}, ${task.difficulty})`,
    task.title,
    '',
    task.prompt.trim(),
  ];
  const files = task.context?.files;
  if (files && Object.keys(files).length > 0) {
    parts.push('', 'Context files:');
    for (const [path, body] of Object.entries(files)) {
      // For bug_fix, show buggy solution; for luau tests, omit the hidden tests file contents? 
      // SWE-bench hides hidden tests; HumanEval shows tests in docstring often.
      // We show non-test context files; still show solution.luau for bugfix.
      if (path === 'tests.luau' && task.category !== 'bug_fix') {
        parts.push(`\n[${path}]: (hidden unit tests — your solution must pass them)`);
        continue;
      }
      if (path === 'tests.luau' && task.category === 'bug_fix') {
        // Show tests so the model knows the fail-to-pass contract (LiveCodeBench/SWE style visibility tradeoff)
        parts.push(`\n--- ${path} ---\n${body}`);
        continue;
      }
      parts.push(`\n--- ${path} ---\n${body}`);
    }
  }
  if (task.context?.notes) {
    parts.push('', `Notes: ${task.context.notes}`);
  }
  parts.push('', 'Respond with the answer only (code or short answer as requested).');
  return parts.join('\n');
}
