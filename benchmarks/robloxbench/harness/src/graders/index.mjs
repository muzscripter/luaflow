import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';

/**
 * @param {object} task
 * @param {string} completion
 * @returns {Promise<{ status: 'passed' | 'failed' | 'skipped', detail?: string }>}
 */
export async function gradeTask(task, completion) {
  const grader = task.grader;
  switch (grader.type) {
    case 'exact_answer':
      return gradeExact(grader, completion);
    case 'multi_choice':
      return gradeExact({ ...grader, answer: grader.correct, normalize: 'trim_lower' }, completion);
    case 'json_match':
      return gradeJson(grader, completion);
    case 'rubric_keywords':
      return gradeRubric(grader, completion);
    case 'luau_tests':
      return gradeLuau(task, completion);
    default:
      return { status: 'skipped', detail: `unknown grader ${grader.type}` };
  }
}

function normalize(text, mode = 'trim_lower') {
  const t = String(text ?? '');
  if (mode === 'none') return t;
  if (mode === 'trim') return t.trim();
  return t.trim().toLowerCase();
}

function extractAnswer(completion) {
  const trimmed = completion.trim();
  const fenced = trimmed.match(/```(?:json|luau|lua|text)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

function gradeExact(grader, completion) {
  const got = normalize(extractAnswer(completion), grader.normalize ?? 'trim_lower');
  const want = normalize(grader.answer ?? grader.correct, grader.normalize ?? 'trim_lower');
  if (got === want) return { status: 'passed' };
  // Also accept first line / last non-empty line matches for chatty models
  const lines = got
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.includes(want) || lines[0] === want || lines[lines.length - 1] === want) {
    return { status: 'passed' };
  }
  return { status: 'failed', detail: `expected ${want}` };
}

function gradeJson(grader, completion) {
  let parsed;
  try {
    const raw = extractAnswer(completion);
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    parsed = JSON.parse(start >= 0 ? raw.slice(start, end + 1) : raw);
  } catch (err) {
    return { status: 'failed', detail: `invalid json: ${err.message}` };
  }
  const expected = grader.expected;
  if (!grader.allowExtraKeys) {
    for (const key of Object.keys(parsed)) {
      if (!(key in expected)) {
        return { status: 'failed', detail: `extra key ${key}` };
      }
    }
  }
  for (const [key, value] of Object.entries(expected)) {
    if (parsed[key] !== value) {
      return { status: 'failed', detail: `mismatch ${key}` };
    }
  }
  return { status: 'passed' };
}

function gradeRubric(grader, completion) {
  const text = completion.toLowerCase();
  let hits = 0;
  for (const needle of grader.mustInclude) {
    if (text.includes(needle.toLowerCase())) hits += 1;
  }
  for (const banned of grader.mustNotInclude ?? []) {
    if (text.includes(banned.toLowerCase())) {
      return { status: 'failed', detail: `banned phrase: ${banned}` };
    }
  }
  const need = grader.minIncludeHits ?? grader.mustInclude.length;
  if (hits < need) {
    return { status: 'failed', detail: `keyword hits ${hits}/${need}` };
  }
  return { status: 'passed' };
}

async function gradeLuau(task, completion) {
  const runtime = task.grader.runtime ?? 'luau';
  const bin = runtime === 'lune' ? 'lune' : 'luau';
  if (!(await commandExists(bin))) {
    return {
      status: 'skipped',
      detail: `${bin} CLI not found on PATH; install Luau or Lune to grade scripting tasks`,
    };
  }

  const work = join(tmpdir(), `robloxbench-${task.id}-${randomUUID()}`);
  mkdirSync(work, { recursive: true });
  for (const [rel, body] of Object.entries(task.context?.files ?? {})) {
    writeFileSync(join(work, rel), body);
  }
  const solutionPath = task.grader.solutionPath ?? 'solution.luau';
  const code = stripToLuau(extractAnswer(completion));
  writeFileSync(join(work, solutionPath), code);

  const entry = join(work, task.grader.entrypoint);
  if (!existsSync(entry)) {
    return { status: 'failed', detail: `missing entrypoint ${task.grader.entrypoint}` };
  }

  const result = await runCommand(bin, runtime === 'lune' ? ['run', entry] : [entry], {
    cwd: work,
    timeoutMs: task.grader.timeoutMs ?? 5000,
  });
  if (result.code === 0) return { status: 'passed' };
  return {
    status: 'failed',
    detail: (result.stderr || result.stdout || `exit ${result.code}`).slice(0, 500),
  };
}

function stripToLuau(text) {
  // Prefer content that looks like a module return
  return text.replace(/^\uFEFF/, '').trim() + '\n';
}

function commandExists(bin) {
  return new Promise((resolve) => {
    const child = spawn('which', [bin], { stdio: 'ignore' });
    child.on('close', (code) => resolve(code === 0));
    child.on('error', () => resolve(false));
  });
}

function runCommand(bin, args, { cwd, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd, env: process.env });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ code: 124, stdout, stderr: stderr + '\ntimeout' });
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: 127, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}
