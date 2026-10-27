// Cheap source checks for the Luau modules (there is no Luau linter in CI): strict mode on,
// no globals, nothing that could carry a Roblox cookie or password.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ShipLua');
const rules = [
  [/^(?!--!strict\n)/, 'must start with --!strict'],
  [
    /\b_G\b|\bshared\b|\bgetfenv\b|\bsetfenv\b|\bloadstring\b/,
    'must not use globals or loadstring',
  ],
  [/ROBLOSECURITY|\["Cookie"\]|password\s*=/i, 'must never handle Roblox cookies or passwords'],
  [/(?<![.:\w])(wait|spawn|delay)\(/, 'use task.wait/task.spawn/task.delay'],
];

const problems = [];
for (const file of readdirSync(src).filter((name) => name.endsWith('.luau'))) {
  const text = readFileSync(join(src, file), 'utf8');
  const code = text.replace(/--[^\n]*/g, '');
  for (const [pattern, message] of rules) {
    const target = message.startsWith('must start') ? text : code;
    if (pattern.test(target)) problems.push(`${file}: ${message}`);
  }
}
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('roblox-sdk lint: ok');
