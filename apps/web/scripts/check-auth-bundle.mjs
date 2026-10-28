import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const next = new URL('../.next/', import.meta.url);
const html = readFileSync(new URL('server/app/login.html', next), 'utf8');
const scripts = [...new Set([...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]))];
if (scripts.length === 0) throw new Error('The production login page has no script references.');
let compressedBytes = 0;
for (const src of scripts) {
  if (!src.startsWith('/_next/static/') || src.includes('..')) {
    throw new Error(`Unexpected login script: ${src}`);
  }
  compressedBytes += gzipSync(
    readFileSync(fileURLToPath(new URL(src.slice('/_next/'.length), next))),
  ).length;
}
// The pre-audit page shipped ~364 KB gzip. Keep unused dashboard animation providers out of auth.
const budgetBytes = 340_000;
console.log(
  JSON.stringify({ page: '/login', scripts: scripts.length, compressedBytes, budgetBytes }),
);
if (compressedBytes > budgetBytes) {
  throw new Error(`Login JavaScript exceeds the ${budgetBytes}-byte gzip budget.`);
}
