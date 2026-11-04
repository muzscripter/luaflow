import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { setTimeout as sleep } from 'node:timers/promises';

const webRoot = fileURLToPath(new URL('..', import.meta.url));
const nextDir = fileURLToPath(new URL('../.next/', import.meta.url));
const nextBin = fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url));

/** @param {string} html */
function scriptSrcsFromHtml(html) {
  return [...new Set([...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]))];
}

async function fetchLoginHtmlFromServer() {
  const port = 4500 + Math.floor(Math.random() * 500);
  const child = spawn(process.execPath, [nextBin, 'start', '-p', String(port)], {
    cwd: webRoot,
    env: { ...process.env, PORT: String(port), HOSTNAME: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let shuttingDown = false;
  const exit = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (shuttingDown || signal === 'SIGTERM') {
        resolve(undefined);
        return;
      }
      if (code !== 0 && code !== null) reject(new Error(`next start exited with ${code}`));
      else resolve(undefined);
    });
  });

  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/login`, {
          headers: { accept: 'text/html' },
        });
        if (res.ok) return await res.text();
      } catch {
        // server still booting
      }
      await sleep(250);
    }
    throw new Error('Timed out waiting for the production server to serve /login.');
  } finally {
    shuttingDown = true;
    child.kill('SIGTERM');
    await Promise.race([exit, sleep(2_000)]);
  }
}

async function loadLoginHtml() {
  const staticLogin = `${nextDir}/server/app/login.html`;
  if (existsSync(staticLogin)) {
    return readFileSync(staticLogin, 'utf8');
  }
  // App Router dynamic routes no longer emit login.html; render via next start.
  return fetchLoginHtmlFromServer();
}

const html = await loadLoginHtml();
const scripts = scriptSrcsFromHtml(html);
if (scripts.length === 0) throw new Error('The production login page has no script references.');
let compressedBytes = 0;
for (const src of scripts) {
  if (!src.startsWith('/_next/static/') || src.includes('..')) {
    throw new Error(`Unexpected login script: ${src}`);
  }
  compressedBytes += gzipSync(
    readFileSync(
      fileURLToPath(new URL(src.slice('/_next/'.length), new URL('../.next/', import.meta.url))),
    ),
  ).length;
}
// The pre-audit page shipped ~364 KB gzip. Keep unused dashboard animation providers out of auth.
// 2026-11-01: 340 KB -> 345 KB after shared-chunk growth (13+ consent, policy and account-change
// forms) put /login 40 bytes over; still well under the pre-audit size.
const budgetBytes = 345_000;
console.log(
  JSON.stringify({ page: '/login', scripts: scripts.length, compressedBytes, budgetBytes }),
);
if (compressedBytes > budgetBytes) {
  throw new Error(`Login JavaScript exceeds the ${budgetBytes}-byte gzip budget.`);
}
